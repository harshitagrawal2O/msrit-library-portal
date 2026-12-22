import "server-only";

/** Read-only view of the mail setup. Never returns the password. */
export function smtpStatus() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_FROM, SMTP_PASS } = process.env;
  return {
    configured: !!SMTP_HOST,
    host: SMTP_HOST ?? null,
    port: SMTP_HOST ? Number(SMTP_PORT ?? 587) : null,
    user: SMTP_USER ?? null,
    from: SMTP_FROM ?? null,
    hasPassword: !!SMTP_PASS,
    devOutbox: !SMTP_HOST && process.env.NODE_ENV !== "production",
  };
}
