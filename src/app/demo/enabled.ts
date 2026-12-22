/** Temporary demo shortcut: on outside production, or when DEMO_LOGINS=1. */
export const demoEnabled = () => process.env.NODE_ENV !== "production" || process.env.DEMO_LOGINS === "1";
