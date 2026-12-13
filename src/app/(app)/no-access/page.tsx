import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ACCESS_PAGES, canOpen } from "@/features/users/plans";
import { accessOf, requireUser } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Not in your plan" };

/** Where a page outside the user's plan sends them: the pages they can open, and how to get more. */
export default async function NoAccessPage({ searchParams }: PageProps<"/no-access">) {
  const user = await requireUser();
  const access = await accessOf(user.id);
  const sp = await searchParams;
  const page = typeof sp.page === "string" ? sp.page : "";
  const open = ACCESS_PAGES.filter((p) => canOpen(access, p.href));
  // The usual landing page is not in their plan: take them to the first page that is.
  if (page === "/quick-pay" && open[0]) redirect(open[0].href);
  const asked = ACCESS_PAGES.find((p) => page === p.href || page.startsWith(`${p.href}/`));

  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-2xl border bg-card p-5 text-center sm:p-6">
      <Lock className="mx-auto size-9 text-muted-foreground" />
      <h1 className="text-lg font-semibold">{asked ? `${asked.title} isn't in your plan` : "This page isn't in your plan"}</h1>
      <p className="text-sm text-muted-foreground">Ask the admin to add it, or request a plan with more pages from your User page.</p>
      <Link href="/user" className={cn(buttonVariants())}>
        See my plan
      </Link>
      {open.length > 0 ? (
        <div className="text-left">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Pages you can open</p>
          <ul className="flex flex-wrap gap-1.5">
            {open.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className="inline-block rounded-full border px-2.5 py-1 text-sm hover:bg-muted">
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
