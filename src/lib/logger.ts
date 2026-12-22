// Minimal structured logger (one JSON line per event). Swap for pino/Logtail in production.
type Level = "info" | "warn" | "error";

function write(level: Level, event: string, meta: Record<string, unknown> = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...meta });
  if (level === "error") console.error(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => write("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => write("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => write("error", event, meta),
};
