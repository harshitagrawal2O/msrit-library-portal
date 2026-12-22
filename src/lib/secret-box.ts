import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";

/**
 * AES-256-GCM sealing with a key derived (HKDF-SHA256) from SESSION_SECRET and a purpose string ("info"), so the Groq key
 * and the VTU session cookie use unrelated keys. Production refuses to run without SESSION_SECRET; development falls back
 * to a fixed value and warns once (same rule as the student cookies).
 */
const g = globalThis as unknown as { __boxSecretWarned?: boolean };

function baseSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (at least 16 characters).");
  if (!g.__boxSecretWarned) {
    g.__boxSecretWarned = true;
    console.warn("[secret-box] SESSION_SECRET is not set: using an insecure development secret.");
  }
  return "dev-only-secret-box-secret-do-not-use";
}

function keyFor(info: string): Buffer {
  return Buffer.from(hkdfSync("sha256", baseSecret(), "msrit-library-portal/v1", info, 32));
}

export function seal(info: string, plaintext: string, compress = false): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFor(info), iv);
  const raw = Buffer.from(plaintext, "utf8");
  const ct = Buffer.concat([c.update(compress ? deflateSync(raw) : raw), c.final()]);
  return [compress ? "z1" : "v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** The plaintext, or null when the value is malformed, was sealed for another purpose, or was tampered with. */
export function open(info: string, sealed: string): string | null {
  try {
    const [ver, iv, tag, ct] = sealed.split(".");
    if ((ver !== "v1" && ver !== "z1") || !iv || !tag || !ct) return null;
    const d = createDecipheriv("aes-256-gcm", keyFor(info), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    const raw = Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]);
    return (ver === "z1" ? inflateSync(raw) : raw).toString("utf8");
  } catch {
    return null;
  }
}
