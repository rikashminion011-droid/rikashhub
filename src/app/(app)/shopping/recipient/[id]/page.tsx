import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { formatClock, formatLongDate } from "@/features/quick-pay/date-format";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { listShoppingForRecipient } from "@/features/shopping/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Shopping Records · Recipient" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Everything bought for one person: each purchase with this person's items and their part of the amount. */
export default async function ShoppingRecipientPage({ params, searchParams }: PageProps<"/shopping/recipient/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const { from } = await searchParams;
  if (!UUID.test(id)) notFound();

  let person: { name: string } | null;
  let purchases: Awaited<ReturnType<typeof listShoppingForRecipient>>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [person, purchases] = await Promise.all([db.expenseParty.findFirst({ where: { id, userId: user.id }, select: { name: true } }), listShoppingForRecipient(db, user.id, id)]);
  } catch (error) {
    console.error("[shopping] recipient could not load", error);
    return (
      <>
        <PageHeader title="Shopping Records" />
        <DatabaseUnavailable />
      </>
    );
  }
  if (!person) notFound();

  const total = purchases.reduce((s, p) => s + p.paise, 0);
  const items = purchases.reduce((s, p) => s + p.items.length, 0);
  // Opened from a purchase: Back returns to it.
  const back = typeof from === "string" && UUID.test(from) ? `/shopping/${from}` : "/shopping";

  return (
    <>
      <PageHeader
        title={person.name}
        description="Everything bought for this person. An item shared with others shows this person's part."
        actions={
          <Link href={back} className={cn(buttonVariants({ variant: "outline" }))}>
            <ChevronLeft /> Back
          </Link>
        }
      />
      <div className="space-y-5">
        <dl className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Total</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatINR(total)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Purchases</dt>
            <dd className="text-lg font-semibold tabular-nums">{purchases.length}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Items</dt>
            <dd className="text-lg font-semibold tabular-nums">{items}</dd>
          </div>
        </dl>
        {purchases.length === 0 ? <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">Nothing bought for this person yet.</p> : null}
        {purchases.map((p) => {
          const at = new Date(p.occurredAt);
          return (
            <section key={p.id} className="rounded-xl border bg-card" aria-label={`${p.platformName} ${p.number}`}>
              <header className="flex items-start justify-between gap-3 border-b px-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/shopping/${p.id}`} className="font-semibold underline-offset-4 hover:underline">
                    {p.platformName} {p.number}
                  </Link>
                  <p className="text-xs break-words text-muted-foreground">
                    {formatLongDate(istDateOf(at))}, {formatClock(istTimeOf(at))} · {p.reason}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums">{formatINR(p.paise)}</p>
              </header>
              <ul className="divide-y">
                {p.items.map((i, n) => (
                  <li key={n} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="break-words">{i.name}</p>
                      {i.quantity !== null && i.ratePaise !== null ? (
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {i.quantity} × {formatINR(i.ratePaise)}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-medium tabular-nums">{formatINR(i.paise)}</p>
                      {i.sharedWith > 1 ? (
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {formatINR(i.fullPaise)} ÷ {i.sharedWith}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
