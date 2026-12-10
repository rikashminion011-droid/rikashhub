import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { logout } from "@/features/auth/actions";
import { getCurrentUser, isSuspended } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Account suspended" };

/** Where a suspended account lands. Nothing of the app is shown; the only thing to do is sign out. */
export default async function SuspendedPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!(await isSuspended(user.id))) redirect("/quick-pay");
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-sm space-y-4 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold">Your account is suspended</h1>
        <p className="text-sm text-muted-foreground">
          The account {user.email} can&apos;t be used right now. Contact the admin of this app to have it opened again.
        </p>
        <form action={logout}>
          <Button type="submit" className="w-full">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}
