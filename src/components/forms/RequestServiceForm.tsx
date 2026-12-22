"use client";
import { useState, FormEvent } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { Card, Button, Field, Input, Select, Alert } from "@/components/ui";
import { apiFetch } from "@/lib/client-api";
import { createLeadSchema } from "@/lib/validation";

type FieldErrors = Partial<Record<"customerName" | "mobile" | "city" | "serviceCode" | "description", string>>;
type SuccessInfo = { status: "ASSIGNED" | "PENDING_ALLOCATION"; leadId: string };

const EMPTY = { customerName: "", mobile: "", city: "", serviceCode: "", description: "" };

export function RequestServiceForm() {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ tone: "error"; text: string } | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);

  function update(name: keyof typeof EMPTY, value: string) {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  }

  // Client-side checks give quick feedback. The server validates everything again and is authoritative.
  function validateLocally(): FieldErrors {
    const parsed = createLeadSchema.safeParse(values);
    if (parsed.success) return {};
    const flat = parsed.error.flatten().fieldErrors;
    const out: FieldErrors = {};
    for (const key of Object.keys(flat) as (keyof FieldErrors)[]) out[key] = flat[key]?.[0];
    return out;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const localErrors = validateLocally();
    setErrors(localErrors);
    if (Object.keys(localErrors).length > 0) return;

    setSubmitting(true);
    const res = await apiFetch<{ leadId: string; allocation: { status: SuccessInfo["status"] } }>("/api/leads", {
      method: "POST",
      body: JSON.stringify(values),
    });
    setSubmitting(false);

    if (res.ok) {
      setSuccess({ status: res.data.allocation.status, leadId: res.data.leadId });
      setValues(EMPTY);
      return;
    }
    if (res.code === "VALIDATION_ERROR" && res.details && typeof res.details === "object") {
      const d = res.details as Record<string, string[]>;
      const mapped: FieldErrors = {};
      for (const key of Object.keys(d)) mapped[key as keyof FieldErrors] = d[key]?.[0];
      setErrors(mapped);
      setBanner({ tone: "error", text: "Please correct the highlighted fields." });
      return;
    }
    if (res.code === "DUPLICATE_ENQUIRY") {
      setBanner({ tone: "error", text: res.message + ". Choose a different service or contact us if you need a follow-up." });
      return;
    }
    setBanner({ tone: "error", text: res.message });
  }

  if (success) {
    return (
      <Card>
        <div className="flex flex-col items-start gap-3">
          <CheckCircle2 className="text-success" size={28} aria-hidden />
          <h2 className="text-lg font-semibold">Thank you. Your enquiry has been received.</h2>
          <p className="text-sm text-muted">
            {success.status === "ASSIGNED"
              ? "It has been shared with our service providers, who will contact you shortly."
              : "It is saved and queued. Our team is matching it with providers and will contact you as soon as possible."}
          </p>
          <p className="text-xs text-muted">Reference: {success.leadId}</p>
          <Button variant="secondary" onClick={() => setSuccess(null)}>Submit another enquiry</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {banner && (
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden />
            <Alert tone={banner.tone}>{banner.text}</Alert>
          </div>
        )}
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Customer name" htmlFor="customerName" error={errors.customerName}>
            <Input id="customerName" autoComplete="name" value={values.customerName} onChange={(e) => update("customerName", e.target.value)} placeholder="Full name" aria-invalid={!!errors.customerName} />
          </Field>
          <Field label="Mobile number" htmlFor="mobile" error={errors.mobile} hint="10-digit Indian mobile, +91 optional">
            <Input id="mobile" inputMode="tel" autoComplete="tel" value={values.mobile} onChange={(e) => update("mobile", e.target.value)} placeholder="9876543210" aria-invalid={!!errors.mobile} />
          </Field>
          <Field label="City" htmlFor="city" error={errors.city}>
            <Input id="city" autoComplete="address-level2" value={values.city} onChange={(e) => update("city", e.target.value)} placeholder="Your city" aria-invalid={!!errors.city} />
          </Field>
          <Field label="Service type" htmlFor="serviceCode" error={errors.serviceCode}>
            <Select id="serviceCode" value={values.serviceCode} onChange={(e) => update("serviceCode", e.target.value)} aria-invalid={!!errors.serviceCode}>
              <option value="">Select a service</option>
              <option value="SERVICE_1">Service 1</option>
              <option value="SERVICE_2">Service 2</option>
              <option value="SERVICE_3">Service 3</option>
            </Select>
          </Field>
        </div>
        <Field label="Description of requirement" htmlFor="description" error={errors.description} hint="Tell us what you need (10 to 1000 characters)">
          <textarea
            id="description"
            rows={5}
            value={values.description}
            onChange={(e) => update("description", e.target.value)}
            aria-invalid={!!errors.description}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-text placeholder:text-muted focus:border-primary"
            placeholder="Describe the service you are looking for"
          />
        </Field>
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">One enquiry per mobile number for each service.</p>
          <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
            {submitting ? "Submitting…" : "Submit enquiry"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
