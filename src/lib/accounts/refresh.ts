import "server-only";
import { revalidatePath } from "next/cache";

/** Re-render the dashboard after a change so lists and counts are current. */
export const refresh = () => revalidatePath("/dashboard", "layout");
