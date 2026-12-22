/**
 * Detects text that looks like a credential (password, API key, card number). Used in the browser (the message is not sent)
 * and on the server (the message never reaches the model or the logs). Pure, no imports.
 */
const PATTERNS: RegExp[] = [
  /\b(password|passwd|pwd|passcode|otp|pin)\b\s*(is|was|=|:|-)\s*\S+/i,
  /\bgsk_[A-Za-z0-9]{10,}/,
  /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}/,
  /\b(?:\d[ -]?){13,19}\b/,
  /@\S+\.\S+[\s\S]*\b(password|passwd|pwd)\b|\b(password|passwd|pwd)\b[\s\S]*@\S+\.\S+/i,
  /^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s+\S{4,}\s*$/,
];

export function looksLikeCredential(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

export const CREDENTIAL_REPLY =
  "Please do not type passwords, keys or card numbers here, and I will not use them. Open the Remote access panel to sign in to the VTU e-resources; it sends your password straight to VTU.";
