import "server-only";
import { randomBytes } from "node:crypto";

/** 8 hex characters for generated stored-file names. */
export const newShortId = () => randomBytes(4).toString("hex");
