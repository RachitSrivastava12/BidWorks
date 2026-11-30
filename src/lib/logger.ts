import pino from "pino";

/** Structured JSON logger with secret redaction. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.BIDWORKS_PROCESS ?? "web" },
  redact: {
    paths: [
      "password",
      "*.password",
      "passwordHash",
      "*.passwordHash",
      "apiKey",
      "*.apiKey",
      "api_key",
      "*.api_key",
      "token",
      "*.token",
      "accessToken",
      "*.accessToken",
      "refreshToken",
      "*.refreshToken",
      "secret",
      "*.secret",
      "authorization",
      "*.authorization",
      "headers.authorization",
      "headers.cookie",
      "encryptedCredentials",
      "*.encryptedCredentials",
    ],
    censor: "[REDACTED]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Strip api_key / token query params from URLs before logging or storing. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const k of ["api_key", "apikey", "token", "access_token", "key", "code", "client_secret"]) {
      if (u.searchParams.has(k)) u.searchParams.set(k, "REDACTED");
    }
    return u.toString();
  } catch {
    return url.replace(/(api_key|token|access_token|code)=[^&\s]+/gi, "$1=REDACTED");
  }
}
