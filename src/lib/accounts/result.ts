/** Shape returned by every accounts server action; `link` is a one-time setup or reset link to show to the person who sent it. */
export type ActionResult = { error?: string; ok?: string; link?: string; linkLabel?: string } | undefined;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);
