import { z } from "zod";

/**
 * Field rules for the dispatch / receiving forms, shared by the logged-in
 * entry (site-boq/tracking/actions.ts) and the no-login link (track/[token]).
 * Mirrors the sheet's Google Forms: dispatch = date, full/partial, truck
 * number + capacity, transport charges, remarks; receiving = date,
 * full/partial/with damage, supervisor name, damage details, remarks.
 */
const moneyOrNull = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z.coerce.number().min(0, "Transport charges can't be negative.").max(100_000_000).nullable()
);
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const DispatchInputSchema = z.object({
  dispatchDate: z.string().trim().min(1, "Dispatch date is required.").refine((v) => !Number.isNaN(new Date(`${v}T00:00:00.000Z`).getTime()), "Enter a valid date."),
  type: z.enum(["FULL", "PARTIAL"], { message: "Choose full or partial dispatch." }),
  truckNumber: text(40),
  truckCapacity: text(40),
  transportCharges: moneyOrNull,
  remarks: text(500),
});

export const ReceivingInputSchema = z
  .object({
    receivingDate: z.string().trim().min(1, "Receiving date is required.").refine((v) => !Number.isNaN(new Date(`${v}T00:00:00.000Z`).getTime()), "Enter a valid date."),
    type: z.enum(["FULL", "PARTIAL", "WITH_DAMAGE"], { message: "Choose how the material was received." }),
    supervisorName: text(80),
    damageDetails: text(500),
    remarks: text(500),
  })
  .refine((v) => v.type !== "WITH_DAMAGE" || v.damageDetails !== null, { message: "Describe the damage.", path: ["damageDetails"] });
