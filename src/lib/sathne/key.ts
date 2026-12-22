import "server-only";
import { open, seal } from "@/lib/secret-box";
import { getSetting, setSetting } from "@/lib/settings";

/**
 * The Groq API key for Sathne. The chief librarian pastes it on the rotation page; it is stored AES-256-GCM encrypted in the
 * settings table (key derived from SESSION_SECRET). Resolution order for a chat: stored key, then GROQ_API_KEY.
 * Nothing here ever returns, logs or renders the key except `getGroqKey`, which only the model client calls.
 */
const INFO = "sathne-groq-key";
const DAY = 24 * 3600_000;

export type RotationState = "none" | "ok" | "due" | "overdue";
export type KeyStatus = {
  state: RotationState;
  /** "stored" = a key saved through the portal, "env" = only GROQ_API_KEY from the server environment, "none" = no key. */
  source: "stored" | "env" | "none";
  last4: string | null;
  setAt: string | null;
  daysSince: number | null;
  rotationDays: number;
  dueOn: string | null;
};

/** Looks like a Groq key (gsk_ followed by letters and digits). Anything else is refused before it is saved. */
export const looksLikeGroqKey = (k: string) => /^gsk_[A-Za-z0-9]{20,200}$/.test(k);

export function stateFor(daysSince: number | null, rotationDays: number): RotationState {
  if (daysSince === null) return "none";
  if (daysSince > rotationDays + 3) return "overdue"; // "overdue" = more than 3 days past the 7-day mark, i.e. > 10 days
  if (daysSince >= rotationDays) return "due";
  return "ok";
}

export async function getKeyStatus(now = Date.now()): Promise<KeyStatus> {
  const [enc, setAt, last4, rotationDays] = await Promise.all([
    getSetting("sathne.groq_key_enc"),
    getSetting("sathne.groq_key_set_at"),
    getSetting("sathne.groq_key_last4"),
    getSetting("sathne.rotation_days"),
  ]);
  const days = Math.max(1, Math.min(90, Number(rotationDays) || 7));
  const stored = !!enc && !!setAt;
  const daysSince = stored ? Math.floor((now - new Date(setAt!).getTime()) / DAY) : null;
  return {
    state: stateFor(daysSince, days),
    source: stored ? "stored" : process.env.GROQ_API_KEY ? "env" : "none",
    last4: stored ? last4 : null,
    setAt: stored ? setAt : null,
    daysSince,
    rotationDays: days,
    dueOn: stored ? new Date(new Date(setAt!).getTime() + days * DAY).toISOString() : null,
  };
}

export async function saveGroqKey(key: string): Promise<void> {
  if (!looksLikeGroqKey(key)) throw new Error("That does not look like a Groq key.");
  await setSetting("sathne.groq_key_enc", seal(INFO, key));
  await setSetting("sathne.groq_key_last4", key.slice(-4));
  await setSetting("sathne.groq_key_set_at", new Date().toISOString());
  await setSetting("sathne.rotation_reminded_at", ""); // "" not null: the value column is NOT NULL
}

/** The key to call Groq with, or null. A stored key that cannot be decrypted (secret changed) is ignored, not fatal. */
export async function getGroqKey(): Promise<string | null> {
  const enc = await getSetting("sathne.groq_key_enc");
  if (enc) {
    const k = open(INFO, enc);
    if (k) return k;
    console.error("Sathne: the stored Groq key could not be decrypted (SESSION_SECRET changed?). Paste the key again.");
  }
  return process.env.GROQ_API_KEY || null;
}
