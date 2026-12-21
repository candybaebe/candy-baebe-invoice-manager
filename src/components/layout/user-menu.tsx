import { signOut } from "@/app/auth/actions";
import { requireUser } from "@/lib/auth";
import { icons } from "./icons";

export async function UserMenu() {
  const { user } = await requireUser();
  return (
    <div className="flex items-center justify-between gap-2 px-2">
      <div className="min-w-0">
        <p className="truncate text-sm text-ink">{user.email ?? "Signed in"}</p>
        <p className="text-xs capitalize text-muted">{user.role}</p>
      </div>
      <form action={signOut}>
        <button type="submit" className="rounded-lg p-2 text-muted hover:bg-surface hover:text-ink" aria-label="Sign out" title="Sign out">
          <icons.logout />
        </button>
      </form>
    </div>
  );
}
