"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getTulsiDb, isTulsiConfigured } from "@/lib/tulsi/db";
import { getTulsiUser, tulsiLogin, tulsiLogout } from "@/lib/tulsi/auth";

export type FormState = { error?: string; ok?: boolean };

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!isTulsiConfigured()) return { error: "Tulsi Earnings is not configured yet." };
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const error = await tulsiLogin(email, password);
  if (error) return { error };
  redirect("/tulsi");
}

export async function logoutAction(): Promise<void> {
  await tulsiLogout();
  redirect("/tulsi/login");
}

const settingsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Name is too long"),
  mobile: z
    .string()
    .trim()
    .max(20)
    .regex(/^(\+?[0-9][0-9 ()-]{6,18})?$/, "Enter a valid mobile number"),
});

export async function saveSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getTulsiUser();
  if (!user) redirect("/tulsi/login");
  // Email is read-only in the demo: it is never read from the form.
  const parsed = settingsSchema.safeParse({ name: formData.get("name") ?? "", mobile: formData.get("mobile") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const on = (k: string) => formData.get(k) === "on";
  await getTulsiDb().tulsiUser.update({
    where: { id: user.id },
    data: {
      name: parsed.data.name,
      mobile: parsed.data.mobile,
      alertSignup: on("alertSignup"),
      alertRoyaltySummary: on("alertRoyaltySummary"),
      alertPayout: on("alertPayout"),
      alertRenewal: on("alertRenewal"),
      alertStoreClosed: on("alertStoreClosed"),
    },
  });
  return { ok: true };
}
