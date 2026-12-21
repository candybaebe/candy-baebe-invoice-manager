import "server-only";
import { revalidatePath } from "next/cache";

/** After any mutation: drop cached RSC payloads so every page shows fresh data. */
export function refreshAll() {
  revalidatePath("/", "layout");
}
