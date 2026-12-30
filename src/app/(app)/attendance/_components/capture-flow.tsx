"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Check, MapPin } from "lucide-react";
import { acceptAttendanceConsent } from "../actions";
import { compressToJpeg, drawableFromFile, drawableFromVideo, getDeviceId, readGps, THUMB_OPTS, type GpsFix } from "@/lib/attendance/client-capture";
import { formatElapsed, istClock, istDateKey } from "@/lib/attendance/rules";
import { startTracking, stopTracking } from "@/lib/attendance/native-tracker";
import type { AttGroup } from "@/lib/attendance/groups";

type Phase = "consent" | "confirm" | "camera" | "fallback" | "working" | "done" | "error";
type Props = {
  type: "CHECK_IN" | "PRESENCE" | "CHECK_OUT";
  siteId: string;
  siteName: string;
  selfieRequired: boolean;
  /** ISO time of today's check in; only used for the Check Out confirm screen. */
  checkInAtIso: string | null;
  /** Live tracking is ON for this supervisor: the first-use text must not say "never in the background". */
  tracked?: boolean;
  /** COMPANY: the employee screen, in English only. */
  group?: AttGroup;
  onClose: (done: boolean) => void;
};

const CONSENT_KEY: Record<AttGroup, string> = { SITE: "fo_att_consent", COMPANY: "fo_att_consent_company" };
const LABEL = { CHECK_IN: ["चेक इन", "Check In"], PRESENCE: ["प्रेज़ेंस चेक", "Presence Check"], CHECK_OUT: ["चेक आउट", "Check Out"] } as const;

/** Full-screen capture: camera -> one big round button -> GPS + upload -> green tick. Nothing is lost on a bad network: Retry reuses the photo and GPS in memory. */
export function CaptureFlow({ type, siteId, siteName, selfieRequired, checkInAtIso, tracked = false, group = "SITE", onClose }: Props) {
  const company = group === "COMPANY";
  /** Supervisors: Hindi with small English below. Employees: English only. */
  const say = (hi: ReactNode, en: ReactNode, small = "text-sm font-normal") => (company ? en : <>{hi}<span className={`block ${small}`}>{en}</span></>);
  const [phase, setPhase] = useState<Phase>("consent");
  // Shown on the Check Out confirm screen only. Read once when the screen opens (display, not a rule).
  const [since] = useState(() => {
    if (type !== "CHECK_OUT" || !checkInAtIso) return null;
    const at = new Date(checkInAtIso);
    const now = new Date();
    return { clock: istClock(at), date: istDateKey(at) === istDateKey(now) ? null : istDateKey(at), elapsed: formatElapsed(now.getTime() - at.getTime()) };
  });
  const [message, setMessage] = useState<[string, string] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [doneTime, setDoneTime] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const gpsRef = useRef<Promise<GpsFix> | null>(null);
  const captureRef = useRef<{ blob: Blob | null; thumb: Blob | null; fix: GpsFix | null; key: string; lastModified: number | null } | null>(null);
  const label = LABEL[type];

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const fail = useCallback((hi: string, en: string) => {
    setMessage(company ? [en, ""] : [hi, en]);
    setPhase("error");
  }, [company]);

  const getFix = useCallback(async (): Promise<GpsFix | null> => {
    try {
      return await (gpsRef.current ?? readGps());
    } catch (e) {
      gpsRef.current = null;
      if (e === "DENIED") fail("Location band hai. Phone settings mein Location ON karo, phir Retry dabao.", "Location is off. Turn Location ON in phone settings, then press Retry.");
      else fail("Location nahi mili. Khuli jagah jaakar Retry dabao.", "Could not get location. Go to an open area and press Retry.");
      return null;
    }
  }, [fail]);

  const send = useCallback(async () => {
    const cap = captureRef.current;
    if (!cap) return;
    setPhase("working");
    setProgress(null);
    if (!cap.fix) {
      gpsRef.current ??= readGps();
      cap.fix = await getFix();
      if (!cap.fix) return;
    }
    const fd = new FormData();
    fd.set("type", type);
    fd.set("siteId", siteId);
    fd.set("idempotencyKey", cap.key);
    fd.set("deviceId", getDeviceId());
    fd.set("lat", String(cap.fix.lat));
    fd.set("lng", String(cap.fix.lng));
    fd.set("accuracy", String(cap.fix.accuracyM));
    if (cap.blob) fd.set("photo", cap.blob, "selfie.jpg");
    if (cap.thumb) fd.set("thumb", cap.thumb, "thumb.jpg");
    if (cap.lastModified !== null) fd.set("photoLastModified", String(cap.lastModified));

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/attendance/event${company ? "?group=COMPANY" : ""}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = xhr.ontimeout = () => fail("Internet nahi chal raha. Retry dabao. Aapki photo save hai.", "No internet. Press Retry. Your photo is kept.");
    xhr.timeout = 60000;
    xhr.onload = () => {
      let body: { ok?: boolean; message?: string; time?: string; trackingToken?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status === 200 && body.ok) {
        // Live tracking (Android app only; both calls do nothing in a browser): start after Check In, stop at Check Out.
        if (type === "CHECK_IN" && body.trackingToken) void startTracking(body.trackingToken);
        if (type === "CHECK_OUT") void stopTracking();
        setDoneTime(body.time ?? "");
        setPhase("done");
      } else if (xhr.status >= 500 || xhr.status === 0) {
        fail("Server abhi busy hai. Retry dabao.", "Server is busy. Press Retry.");
      } else {
        // 4xx: a plain message from the server; retrying the same capture will not help for most of them.
        setMessage([body.message ?? (company ? "Something went wrong." : "Kuch gadbad hui."), ""]);
        captureRef.current = null;
        setPhase("error");
      }
    };
    xhr.send(fd);
  }, [type, siteId, getFix, fail, company]);

  const startCamera = useCallback(async () => {
    gpsRef.current = readGps();
    gpsRef.current.catch(() => undefined); // surfaced later by getFix()
    if (!selfieRequired) {
      captureRef.current = { blob: null, thumb: null, fix: null, key: crypto.randomUUID(), lastModified: null };
      return void send();
    }
    if (!navigator.mediaDevices?.getUserMedia) return setPhase("fallback");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      streamRef.current = stream;
      setPhase("camera");
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      });
    } catch {
      setPhase("fallback"); // permission denied or no camera: plain file-input fallback
    }
  }, [selfieRequired, send]);

  // Check Out asks "are you sure?" first (a wrong tap cannot be undone by the supervisor); the others go straight in.
  // GPS and camera start only after the answer, so a "No" never touches them.
  const begin = useCallback(() => {
    if (type === "CHECK_OUT") setPhase("confirm");
    else void startCamera();
  }, [type, startCamera]);

  // Consent once per phone, then the confirm screen (Check Out) or straight into the camera.
  useEffect(() => {
    let accepted = false;
    try {
      accepted = localStorage.getItem(CONSENT_KEY[group]) === "1";
    } catch {
      /* ignore */
    }
    // Mount-only kickoff of the camera + GPS (external browser APIs); runs once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (accepted) begin();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function acceptConsent() {
    try {
      localStorage.setItem(CONSENT_KEY[group], "1");
    } catch {
      /* ignore */
    }
    void acceptAttendanceConsent();
    begin();
  }

  async function takePhoto() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    try {
      const frame = drawableFromVideo(v);
      const [blob, thumb] = await Promise.all([compressToJpeg(frame), compressToJpeg(frame, THUMB_OPTS).catch(() => null)]);
      stopCamera();
      captureRef.current = { blob, thumb, fix: null, key: crypto.randomUUID(), lastModified: null };
      void send();
    } catch {
      fail("Photo nahi ban payi. Dobara try karo.", "Could not take the photo. Try again.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const frame = await drawableFromFile(file);
      const [blob, thumb] = await Promise.all([compressToJpeg(frame), compressToJpeg(frame, THUMB_OPTS).catch(() => null)]);
      captureRef.current = { blob, thumb, fix: null, key: crypto.randomUUID(), lastModified: file.lastModified };
      void send();
    } catch {
      fail("Photo nahi khul payi. Dobara khicho.", "Could not read the photo. Take it again.");
    }
  }

  function retry() {
    if (captureRef.current) return void send();
    setMessage(null);
    void startCamera();
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={label[1]}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <div className="text-lg font-semibold">{label[company ? 1 : 0]}</div>
          <div className="text-xs text-muted-foreground">{company ? "" : `${label[1]} · `}{siteName}</div>
        </div>
        {phase !== "working" && phase !== "done" && (
          <button type="button" onClick={() => { stopCamera(); onClose(false); }} className="min-h-14 px-4 text-base font-medium text-muted-foreground">
            {say("बंद करो", "Close", "text-xs font-normal")}
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 p-5 text-center">
        {phase === "consent" && (
          <>
            <Camera className="size-14 text-primary" />
            <p className="text-xl font-semibold">
              {company
                ? "Camera and location are used only for attendance"
                : tracked ? "कैमरा सिर्फ़ अटेंडेंस के लिए, लोकेशन चेक इन से चेक आउट तक" : "कैमरा और लोकेशन सिर्फ़ अटेंडेंस के लिए"}
            </p>
            <p className="text-sm text-muted-foreground">
              {tracked
                ? "The camera is used only when you tap Check In or Check Out. Your location is recorded from Check In until Check Out (even with the app closed) and is visible to Admin" + (company ? " and Management." : ".")
                : "Camera and location are used only when you tap Check In or Check Out. Never in the background."}
            </p>
            <button type="button" onClick={acceptConsent} className="min-h-16 w-full rounded-2xl bg-primary px-6 text-xl font-semibold text-primary-foreground">
              {say("ठीक है", "OK, continue")}
            </button>
          </>
        )}

        {phase === "confirm" && (
          <>
            <p className="text-2xl font-semibold">{say("पक्का चेक आउट करना है?", "Sure you want to Check Out?", "text-sm font-normal text-muted-foreground")}</p>
            {since && (
              <p className="text-base">
                {say(
                  <>चेक इन {since.date ? `${since.date} ` : ""}{since.clock} · अब तक {since.elapsed[0]}</>,
                  <>Checked in {since.date ? `${since.date} ` : ""}{since.clock} · so far {since.elapsed[1]}</>,
                  "text-xs text-muted-foreground",
                )}
              </p>
            )}
            <button type="button" onClick={() => void startCamera()} className="min-h-16 w-full rounded-2xl bg-amber-600 px-6 text-xl font-semibold text-white">
              {say("हाँ, चेक आउट", "Yes, Check Out")}
            </button>
            <button type="button" onClick={() => onClose(false)} className="min-h-16 w-full rounded-2xl border px-6 text-xl font-semibold">
              {say("नहीं, वापस", "No, go back", "text-sm font-normal text-muted-foreground")}
            </button>
          </>
        )}

        {phase === "camera" && (
          <>
            <video ref={videoRef} playsInline muted autoPlay className="max-h-[60vh] w-full max-w-sm -scale-x-100 rounded-2xl bg-black object-cover" />
            <button type="button" onClick={takePhoto} aria-label={company ? "Take photo" : "Photo khicho"} className="flex size-24 items-center justify-center rounded-full border-4 border-primary bg-primary/10 active:scale-95">
              <span className="size-16 rounded-full bg-primary" />
            </button>
            <p className="text-base">{say("अपनी सेल्फ़ी लो", "Take your selfie", "text-xs text-muted-foreground")}</p>
          </>
        )}

        {phase === "fallback" && (
          <>
            <Camera className="size-14 text-primary" />
            <p className="text-xl font-semibold">{say("फ़ोटो खींचो", "Take a photo", "text-sm font-normal text-muted-foreground")}</p>
            <label className="flex min-h-16 w-full cursor-pointer items-center justify-center rounded-2xl bg-primary px-6 text-xl font-semibold text-primary-foreground">
              {company ? "Open camera" : "कैमरा खोलो"}
              <input type="file" accept="image/*" capture="user" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>
          </>
        )}

        {phase === "working" && (
          <>
            <MapPin className="size-14 animate-pulse text-primary" />
            <p className="text-xl font-semibold">{say("लोकेशन ले रहे हैं... भेज रहे हैं", "Getting location and sending...", "text-sm font-normal text-muted-foreground")}</p>
            {progress !== null && (
              <div className="h-3 w-full max-w-xs overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
            )}
          </>
        )}

        {phase === "done" && (
          <>
            <div className="flex size-28 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="size-16" strokeWidth={3} /></div>
            <p className="text-2xl font-semibold">{say("हो गया!", "Done", "text-sm font-normal text-muted-foreground")}</p>
            <p className="text-4xl font-bold tabular-nums">{doneTime}</p>
            <button type="button" onClick={() => onClose(true)} className="min-h-16 w-full rounded-2xl bg-primary px-6 text-xl font-semibold text-primary-foreground">{say("ठीक है", "OK")}</button>
          </>
        )}

        {phase === "error" && (
          <>
            <p className="text-xl font-semibold text-destructive" role="alert">{message?.[0]}</p>
            {message?.[1] && <p className="text-sm text-muted-foreground">{message[1]}</p>}
            <button type="button" onClick={retry} className="min-h-16 w-full rounded-2xl bg-primary px-6 text-xl font-semibold text-primary-foreground">{say("दोबारा कोशिश करो", "Retry")}</button>
          </>
        )}
      </div>
    </div>
  );
}
