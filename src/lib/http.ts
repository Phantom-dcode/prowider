import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";
import { logger } from "./logger";

// Success envelope: { ok: true, data }. Error envelope: { ok: false, error: { code, message, details? } }.
export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json({ ok: false, error: { code, message, ...(details ? { details } : {}) } }, { status });
}

// Converts any thrown error into a safe HTTP response. Never leaks stack traces to clients.
export function handleError(err: unknown, route: string) {
  if (err instanceof AppError) return fail(err.status, err.code, err.message, err.details);
  if (err instanceof ZodError) {
    return fail(400, "VALIDATION_ERROR", "Request validation failed", err.flatten().fieldErrors);
  }
  if (err instanceof SyntaxError) return fail(400, "INVALID_JSON", "Request body must be valid JSON");
  logger.error("unhandled_error", { route, message: (err as Error)?.message });
  return fail(500, "INTERNAL_ERROR", "An unexpected error occurred. Please try again.");
}

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Wraps a Route Handler so every thrown error becomes a consistent JSON response. */
export function withErrors(route: string, handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      return handleError(err, route);
    }
  };
}

export function intParam(url: URL, name: string, fallback: number, min: number, max: number): number {
  const raw = url.searchParams.get(name);
  const n = raw === null ? fallback : Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
