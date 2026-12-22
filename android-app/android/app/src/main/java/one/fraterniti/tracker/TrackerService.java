package one.fraterniti.tracker;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationAvailability;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Foreground service that owns the whole job (location + upload), so it keeps working after the app is swiped from recents:
 * the web page / JavaScript is never involved. START_STICKY: if Android kills the process the system restarts it,
 * and it resumes from the saved settings while "enabled" is true.
 */
public class TrackerService extends Service {
    private static final String CHANNEL_ID = "tracking";
    private static final int NOTIFICATION_ID = 4711;

    private FusedLocationProviderClient client;
    private LocationCallback callback;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Location lastSent;
    private long lastSentAt = 0;
    /** Checks once a minute whether the phone has been silent long enough to report "alive, but no GPS fix" to the server. */
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            io.execute(() -> flush(true));
            handler.postDelayed(this, 60_000L);
        }
    };
    private boolean tickScheduled = false;
    private String versionName = null;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences p = TrackerStore.prefs(this);
        if (!p.getBoolean("enabled", false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            enterForeground();
        } catch (Exception e) {
            // Android 12+ can refuse a foreground start from the background after a system restart.
            TrackerStore.setError(this, "startForeground: " + e.getClass().getSimpleName() + ": " + e.getMessage());
            stopSelf();
            return START_NOT_STICKY;
        }
        startUpdates();
        if (!tickScheduled) {
            tickScheduled = true;
            handler.postDelayed(tick, 60_000L);
        }
        return START_STICKY;
    }

    private void enterForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL_ID, "Live tracking", NotificationManager.IMPORTANCE_LOW));
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent open = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL_ID)
                .setContentTitle("Fraterniti Attendance")
                .setContentText("Live tracking is ON until you Check Out.")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setOngoing(true)
                .setContentIntent(open)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        } else {
            startForeground(NOTIFICATION_ID, n);
        }
    }

    @SuppressLint("MissingPermission")
    private void startUpdates() {
        if (callback != null) return;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            TrackerStore.setError(this, "location permission missing");
            return;
        }
        SharedPreferences p = TrackerStore.prefs(this);
        long intervalMs = p.getInt("intervalSec", 60) * 1000L;
        client = LocationServices.getFusedLocationProviderClient(this);
        LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalMs)
                .setMinUpdateIntervalMillis(intervalMs / 2)
                .setWaitForAccurateLocation(false)
                .build();
        callback = new LocationCallback() {
            @Override
            public void onLocationResult(LocationResult result) {
                for (Location loc : result.getLocations()) handle(loc);
                TrackerStore.prefs(TrackerService.this).edit().putString("gpsNote", "").apply();
                io.execute(() -> flush(false));
            }

            @Override
            public void onLocationAvailability(LocationAvailability availability) {
                // The phone has location switched off or cannot find a position: remembered so the Admin can see why points stop.
                if (!availability.isLocationAvailable()) TrackerStore.prefs(TrackerService.this).edit().putString("gpsNote", "GPS signal not available").apply();
            }
        };
        try {
            client.requestLocationUpdates(req, callback, Looper.getMainLooper());
        } catch (Exception e) {
            callback = null;
            TrackerStore.setError(this, "requestLocationUpdates: " + e.getMessage());
        }
    }

    /** Decides whether this fix is worth sending: moved far enough, or the heartbeat is due. */
    private void handle(Location loc) {
        long now = System.currentTimeMillis();
        SharedPreferences p = TrackerStore.prefs(this);
        p.edit().putLong("lastFixAt", now).apply();
        float distanceM = p.getInt("distanceM", 50);
        long heartbeatMs = p.getInt("heartbeatSec", 300) * 1000L;
        boolean moved = lastSent == null || lastSent.distanceTo(loc) >= distanceM;
        boolean due = now - lastSentAt >= heartbeatMs;
        if (!moved && !due) return;
        try {
            JSONObject o = new JSONObject();
            o.put("lat", loc.getLatitude());
            o.put("lng", loc.getLongitude());
            o.put("acc", loc.hasAccuracy() ? loc.getAccuracy() : JSONObject.NULL);
            o.put("t", loc.getTime());
            o.put("sim", Build.VERSION.SDK_INT >= 31 ? loc.isMock() : loc.isFromMockProvider());
            o.put("kind", moved ? "move" : "heartbeat");
            TrackerStore.append(this, o.toString());
            lastSent = loc;
            lastSentAt = now;
        } catch (Exception e) {
            TrackerStore.setError(this, "build point: " + e.getMessage());
        }
    }

    private String appVersion() {
        if (versionName == null) {
            try {
                versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                versionName = "";
            }
        }
        return versionName == null ? "" : versionName;
    }

    /** What this phone knows about itself, sent with every upload so the Admin can see WHY there are no points. */
    private JSONObject diag(SharedPreferences p) throws Exception {
        String err = p.getString("lastError", "");
        if (err.isEmpty()) err = p.getString("gpsNote", "");
        return new JSONObject().put("fixAt", p.getLong("lastFixAt", 0)).put("err", err).put("v", appVersion());
    }

    /**
     * Uploads queued points, oldest first. A point leaves the queue only after the server answered 2xx.
     * With nothing queued, a timer call (diagTick) sends a points-free report once per heartbeat, so a phone that is alive but has
     * no GPS fix still shows up on the Admin screen with a reason instead of silence.
     */
    private void flush(boolean diagTick) {
        SharedPreferences p = TrackerStore.prefs(this);
        String url = p.getString("url", "");
        String token = p.getString("token", "");
        String path = p.getString("path", "/api/attendance/ping");
        if (url.isEmpty() || !p.getBoolean("enabled", false)) return;
        for (int round = 0; round < 5; round++) {
            List<String> batch = TrackerStore.peek(this, 50);
            boolean diagOnly = batch.isEmpty();
            if (diagOnly) {
                long heartbeatMs = p.getInt("heartbeatSec", 300) * 1000L;
                long last = Math.max(p.getLong("lastSendAt", 0), p.getLong("lastDiagAt", 0));
                if (!diagTick || System.currentTimeMillis() - last < heartbeatMs) return;
            }
            HttpURLConnection c = null;
            try {
                JSONArray arr = new JSONArray();
                for (String line : batch) arr.put(new JSONObject(line));
                byte[] body = new JSONObject().put("points", arr).put("diag", diag(p)).toString().getBytes(StandardCharsets.UTF_8);
                c = (HttpURLConnection) new URL(url + path).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(15_000);
                c.setReadTimeout(15_000);
                c.setDoOutput(true);
                c.setRequestProperty("content-type", "application/json");
                c.setRequestProperty("authorization", "Bearer " + token);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body);
                }
                int code = c.getResponseCode();
                if (code >= 200 && code < 300) {
                    long now = System.currentTimeMillis();
                    if (diagOnly) {
                        p.edit().putLong("lastDiagAt", now).apply();
                        return;
                    }
                    TrackerStore.drop(this, batch.size());
                    TrackerStore.addCount(this, "sent", batch.size());
                    p.edit().putLong("lastSendAt", now).putLong("lastDiagAt", now).putString("lastError", "").apply();
                } else if (code == 401 || code == 403 || code == 410) {
                    // The server ended tracking (checked out, day closed, tracking switched off): stop for good and forget the queue.
                    TrackerStore.drop(this, Integer.MAX_VALUE);
                    TrackerStore.setError(this, "stopped by server (http " + code + ")");
                    p.edit().putBoolean("enabled", false).apply();
                    stopSelf();
                    return;
                } else {
                    TrackerStore.addCount(this, "failed", 1);
                    TrackerStore.setError(this, "http " + code);
                    return;
                }
            } catch (Exception e) {
                TrackerStore.addCount(this, "failed", 1);
                TrackerStore.setError(this, e.getClass().getSimpleName() + ": " + e.getMessage());
                return;
            } finally {
                if (c != null) c.disconnect();
            }
        }
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        tickScheduled = false;
        if (client != null && callback != null) client.removeLocationUpdates(callback);
        callback = null;
        super.onDestroy();
    }
}
