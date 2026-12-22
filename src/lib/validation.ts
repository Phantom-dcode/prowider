import { z } from "zod";
import { SERVICE_CODES } from "./rules";

// Accepts 10-digit Indian mobile numbers, optionally written as +91 / 91 / 0 prefix
// with spaces, dashes or brackets. Returns the 10-digit form, or null if invalid.
export function normalizeMobile(raw: string): string | null {
  let digits = raw.replace(/[\s\-()]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export const createLeadSchema = z.object({
  customerName: z
    .string({ required_error: "Customer name is required" })
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters")
    .regex(/^[A-Za-z][A-Za-z .'-]*$/, "Name may contain letters, spaces, dots, apostrophes and hyphens only"),
  mobile: z
    .string({ required_error: "Mobile number is required" })
    .transform((v, ctx) => {
      const n = normalizeMobile(v);
      if (!n) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid 10-digit mobile number" });
        return z.NEVER;
      }
      return n;
    }),
  city: z.string({ required_error: "City is required" }).trim().min(2, "City must be at least 2 characters").max(60),
  serviceCode: z.enum(SERVICE_CODES, { errorMap: () => ({ message: "Choose Service 1, Service 2 or Service 3" }) }),
  description: z
    .string({ required_error: "Requirement description is required" })
    .trim()
    .min(10, "Please describe the requirement in at least 10 characters")
    .max(1000, "Description must be at most 1000 characters"),
});
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required").max(200),
});

export const subscribeSchema = z.object({
  providerCode: z.string().trim().regex(/^P[1-8]$/, "providerCode must be P1 to P8"),
});

export const paymentEventSchema = z.object({
  eventId: z.string().trim().min(8).max(100),
  type: z.enum(["payment.succeeded", "payment.failed"]),
  paymentReference: z.string().trim().min(3).max(100),
  occurredAt: z.string().datetime().optional(),
});
export type PaymentEventInput = z.infer<typeof paymentEventSchema>;
