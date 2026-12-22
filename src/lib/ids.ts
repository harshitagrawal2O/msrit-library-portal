import "server-only";
import { randomInt } from "node:crypto";

// no 0/O/1/I/L so codes can be read aloud and typed from a notice board
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** Link code for a submission request: 8 characters (PRD: at least 6, not guessable). */
export const requestCode = () => randomCode(8);
/** Receipt code a student can screenshot as proof (STU-7). */
export const receiptCode = () => `${randomCode(4)}-${randomCode(4)}`;
