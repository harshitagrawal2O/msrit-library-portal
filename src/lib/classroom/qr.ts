import "server-only";
import QRCode from "qrcode";
import { appUrl } from "@/lib/mailer";

/** The short link students open: APP_URL + /s/<code>. */
export const studentLink = (code: string) => `${appUrl()}/s/${code}`;

/** QR code of the student link as a PNG data URL, generated on the server. */
export const qrDataUrl = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 320, errorCorrectionLevel: "M", color: { dark: "#201e3e", light: "#ffffff" } });
