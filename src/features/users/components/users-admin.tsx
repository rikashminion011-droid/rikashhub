"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Ban, CheckCircle2, Eye, KeyRound, Loader2, MoreVertical, Pencil, Plus, Receipt, Repeat, Search, Trash2, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DatePicker, MonthPicker, MonthStepper } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PasswordInput } from "@/components/shared/password-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { AdminData } from "../actions";
import { ACCESS_PAGES, PLAN_INFO, PLANS, type Plan } from "../plans";
import type { ManagedUser, PaymentSummary, PaymentRow, Status, Tier } from "../server/admin";
import type { UserActionResult } from "../types";
import { CopyButton } from "./copy-button";
import { PLAN_ICON, PLAN_TONE, PageAccessGrid, PasswordRules, UserForm, passwordOk, toPayload, valuesFromUser } from "./user-form";

type Result = UserActionResult<{ data: AdminData }>;
export interface AdminActions {
  manage: (raw: { userId: string; role?: Plan; status?: Status }) => Promise<Result>;
  update: (raw: unknown) => Promise<Result>;
  resetPassword: (raw: { userId: string; password: string }) => Promise<Result>;
  remove: (raw: { userId: string }) => Promise<Result>;
  recordPayment: (raw: unknown) => Promise<Result>;
  deletePayment: (raw: { paymentId: string }) => Promise<Result>;
  saveTier: (raw: { id: string | null; name: string; pricePaise: number; pages: string[] }) => Promise<Result>;
  deleteTier: (raw: { id: string }) => Promise<Result>;
  decideUpgrade: (raw: { requestId: string; approve: boolean }) => Promise<Result>;
  paymentMonth: (raw: { month: string }) => Promise<UserActionResult<{ summary: PaymentSummary; payments: PaymentRow[] }>>;
}

const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const dateOf = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const pageTitle = (href: string) => ACCESS_PAGES.find((p) => p.href === href)?.title ?? href;

export function PlanBadge({ plan, className }: { plan: Plan; className?: string }) {
  const Icon = PLAN_ICON[plan];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", PLAN_TONE[plan], className)}>
      <Icon className="size-3" />
      {PLAN_INFO[plan].label}
    </span>
  );
}

function PaymentBadge({ u }: { u: ManagedUser }) {
  if (u.payment === "FREE") return <span className="text-xs text-muted-foreground">No charges</span>;
  const amount = u.paymentType === "MONTHLY" ? `${inr(u.monthlyPaise)}/month` : u.paymentType === "ONE_TIME" ? `${inr(u.oneTimePaise)} once` : "Not set";
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="text-sm whitespace-nowrap">{amount}</span>
      {u.payment === "NONE" ? null : (
        <span className={cn("rounded-full px-1.5 text-[11px] font-medium", u.payment === "PAID" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200")}>
          {u.payment === "PAID" ? "Paid" : "Pending"}
        </span>
      )}
    </span>
  );
}

function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", status === "ACTIVE" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200")}>
      {status === "ACTIVE" ? "Active" : "Suspended"}
    </span>
  );
}

const pagesLabel = (u: ManagedUser) => (u.allPages ? "All pages" : `${u.pages.length} page${u.pages.length === 1 ? "" : "s"}`);

type Dlg =
  | { kind: "edit" | "access" | "plan" | "payment" | "password" | "suspend" | "delete"; user: ManagedUser }
  | { kind: "tier"; tier: Tier | null }
  | { kind: "deleteTier"; tier: Tier }
  | { kind: "deletePayment"; payment: PaymentRow }
  | null;

/**
 * Users management for the admin, laid out like the reference: plan cards, the list of users with a menu of actions on
 * each, and beside it the month's payments, upgrade requests and the plan tiers. Each user's own records stay private.
 */
export function UsersAdmin({ meId, initial, actions }: { meId: string; initial: AdminData; actions: AdminActions }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [plan, setPlan] = useState<Plan | "ALL">("ALL");
  const [status, setStatus] = useState<Status | "ALL">("ALL");
  const [q, setQ] = useState("");
  const [dlg, setDlg] = useState<Dlg>(null);
  const [month, setMonth] = useState(initial.summary.month);
  const [monthView, setMonthView] = useState<{ summary: PaymentSummary; payments: PaymentRow[] } | null>(null);

  async function run(p: Promise<Result>, done: string): Promise<string | null> {
    const r = await p;
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setData(r.data);
    setMonthView(null);
    setMonth(r.data.summary.month);
    toast.success(done);
    router.refresh();
    return null;
  }

  async function changeMonth(m: string) {
    setMonth(m);
    if (m === data.summary.month) return setMonthView(null);
    const r = await actions.paymentMonth({ month: m });
    if (!r.ok) return toast.error(r.error);
    setMonthView({ summary: r.summary, payments: r.payments });
  }

  const needle = q.trim().toLowerCase();
  const shown = data.users.filter(
    (u) =>
      (plan === "ALL" || u.role === plan) &&
      (status === "ALL" || u.status === status) &&
      (!needle || [u.name, u.email, u.loginId, u.phone, u.id].some((x) => x?.toLowerCase().includes(needle))),
  );
  const summary = monthView?.summary ?? data.summary;
  const payments = monthView?.payments ?? data.payments;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">User management</h2>
          <p className="text-sm text-muted-foreground">Plans, page access and payments for everyone who uses the app.</p>
        </div>
        <Link href="/user/add" className={buttonVariants()}>
          <UserPlus /> Add user
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {PLANS.map((p) => {
          const Icon = PLAN_ICON[p];
          const count = data.users.filter((u) => u.role === p).length;
          return (
            <button key={p} type="button" onClick={() => setPlan(plan === p ? "ALL" : p)} aria-pressed={plan === p} className={cn("flex items-center gap-2.5 rounded-xl border bg-card p-3 text-left transition-colors", plan === p ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/50")}>
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", PLAN_TONE[p])}>
                <Icon className="size-4.5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{PLAN_INFO[p].label}</span>
                <span className="block truncate text-xs text-muted-foreground">{PLAN_INFO[p].price}</span>
                <span className="block text-xs">
                  {count} user{count === 1 ? "" : "s"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <h3 className="mr-auto font-semibold">
              All users <span className="font-normal text-muted-foreground">({shown.length})</span>
            </h3>
            <SearchSelect aria-label="Plan" className="h-9 rounded-md border bg-background px-2 text-sm" value={plan} onChange={(e) => setPlan(e.target.value as Plan | "ALL")}>
              <option value="ALL">All plans</option>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {PLAN_INFO[p].label}
                </option>
              ))}
            </SearchSelect>
            <SearchSelect aria-label="Status" className="h-9 rounded-md border bg-background px-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value as Status | "ALL")}>
              <option value="ALL">Any status</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </SearchSelect>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or ID" className="pl-8" aria-label="Search users" />
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">No users match.</p>
          ) : (
            <>
              {/* Phones: one card per user. */}
              <ul className="divide-y md:hidden">
                {shown.map((u, i) => (
                  <li key={u.id} className="flex gap-3 p-3">
                    <span className="w-5 shrink-0 pt-0.5 text-xs text-muted-foreground">{i + 1}</span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">
                            {u.name || "No name"} {u.id === meId ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{[u.loginId && `@${u.loginId}`, u.phone && `+91 ${u.phone}`, u.hasEmail ? u.email : null].filter(Boolean).join(" · ") || u.email}</p>
                        </div>
                        <RowMenu u={u} open={setDlg} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PlanBadge plan={u.role} />
                        <StatusBadge status={u.status} />
                        <button type="button" className="rounded-full bg-muted px-2 py-0.5 text-xs" onClick={() => setDlg({ kind: "access", user: u })}>
                          {pagesLabel(u)}
                        </button>
                      </div>
                      <PaymentBadge u={u} />
                    </div>
                  </li>
                ))}
              </ul>
              {/* Wider screens: a table. */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2 font-medium">User ID</th>
                      <th className="px-3 py-2 font-medium">Plan</th>
                      <th className="px-3 py-2 font-medium">Pages</th>
                      <th className="px-3 py-2 font-medium">Payment</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="sticky right-0 z-20 border-l bg-muted px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((u, i) => (
                      <tr key={u.id} className="align-middle">
                        <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                        <td className="max-w-52 px-3 py-2">
                          <p className="truncate font-medium">
                            {u.name || "No name"} {u.id === meId ? <span className="text-xs font-normal text-muted-foreground">(you)</span> : null}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{u.phone ? `+91 ${u.phone}` : u.hasEmail ? u.email : ""}</p>
                        </td>
                        <td className="px-3 py-2">
                          {u.loginId ? (
                            <span className="inline-flex items-center gap-1 font-mono text-xs">
                              {u.loginId}
                              <CopyButton value={u.loginId} label="Copy User ID" />
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Email sign-in</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <PlanBadge plan={u.role} />
                          {u.tierName ? <p className="mt-0.5 text-xs text-muted-foreground">{u.tierName}</p> : null}
                        </td>
                        <td className="px-3 py-2">
                          <button type="button" className="rounded-full bg-muted px-2 py-0.5 text-xs whitespace-nowrap hover:bg-muted/70" onClick={() => setDlg({ kind: "access", user: u })}>
                            {pagesLabel(u)}
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <PaymentBadge u={u} />
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge status={u.status} />
                        </td>
                        <td className="sticky right-0 z-[1] border-l bg-card px-3 py-2 text-right">
                          <RowMenu u={u} open={setDlg} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <div className="space-y-4">
          <Panel title="Monthly payment summary" action={<MonthStepper value={month} onChange={(m) => void changeMonth(m)} max={data.summary.month} fallback={data.summary.month} ariaLabel="Summary month" />}>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Tile label="Total users" value={summary.totalUsers} />
              <Tile label="No charges" value={summary.freeUsers} />
              <Tile label="Paying users" value={summary.payingUsers} />
              <Tile label="Pending" value={summary.pendingUsers} tone={summary.pendingUsers ? "warn" : undefined} />
              <Tile label="Expected / month" value={inr(summary.expectedPaise)} />
              <Tile label={`Collected in ${monthName(summary.month).split(" ")[0]}`} value={inr(summary.collectedPaise)} tone="good" />
            </div>
          </Panel>

          <Panel title={monthView ? `Payments for ${monthName(month)}` : "Recent payments"}>
            {payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payments recorded{monthView ? " for this month" : " yet"}. Use “Add payment” on a user.</p>
            ) : (
              <ul className="divide-y">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.userName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {dateOf(p.paidOn)}
                        {p.forMonth ? ` · for ${monthName(p.forMonth)}` : ""}
                        {p.method ? ` · ${p.method}` : ""}
                      </p>
                    </div>
                    <span className="text-sm font-semibold whitespace-nowrap">{inr(p.amountPaise)}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove the payment from ${p.userName}`} onClick={() => setDlg({ kind: "deletePayment", payment: p })}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={`Upgrade requests${data.requests.length ? ` (${data.requests.length})` : ""}`}>
            {data.requests.length === 0 ? (
              <p className="text-sm text-muted-foreground">None waiting. Users ask for a higher plan from their User page.</p>
            ) : (
              <ul className="space-y-2">
                {data.requests.map((r) => (
                  <li key={r.id} className="rounded-lg border p-2.5 text-sm">
                    <p className="font-medium">{r.userName}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.currentTier ?? PLAN_INFO[r.currentPlan].label} → <span className="font-medium text-foreground">{r.tierName}</span> ({inr(r.tierPricePaise)}/month)
                    </p>
                    {r.note ? <p className="mt-1 text-xs italic">“{r.note}”</p> : null}
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" onClick={() => void run(actions.decideUpgrade({ requestId: r.id, approve: true }), `${r.userName} moved to ${r.tierName}`)}>
                        <CheckCircle2 /> Approve
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void run(actions.decideUpgrade({ requestId: r.id, approve: false }), "Request declined")}>
                        Decline
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Plan tiers"
            action={
              <Button size="sm" variant="outline" onClick={() => setDlg({ kind: "tier", tier: null })}>
                <Plus /> Add tier
              </Button>
            }
          >
            <p className="mb-2 text-xs text-muted-foreground">Monthly packages of pages, e.g. ₹200 for a few pages and ₹250 for more. Users see them as upgrades.</p>
            {data.tiers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tiers yet.</p>
            ) : (
              <ul className="space-y-2">
                {data.tiers.map((t) => (
                  <li key={t.id} className="flex items-start gap-2 rounded-lg border p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        {t.name} <span className="font-normal text-muted-foreground">· {inr(t.pricePaise)}/month</span>
                      </p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {t.pages.length} pages: {t.pages.map(pageTitle).join(", ")}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${t.name}`} onClick={() => setDlg({ kind: "tier", tier: t })}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${t.name}`} onClick={() => setDlg({ kind: "deleteTier", tier: t })}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {/* Pop-ups */}
      <Dialog open={dlg?.kind === "edit"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-5xl">
          {dlg?.kind === "edit" ? (
            <>
              <DialogHeader>
                <DialogTitle>Edit {dlg.user.name || "user"}</DialogTitle>
                <DialogDescription>{dlg.user.loginId ? `User ID ${dlg.user.loginId}` : dlg.user.email}</DialogDescription>
              </DialogHeader>
              <UserForm
                mode="edit"
                initial={valuesFromUser(dlg.user)}
                tiers={data.tiers}
                submitLabel="Save changes"
                onCancel={() => setDlg(null)}
                onSubmit={async (v) => {
                  const err = await run(actions.update({ userId: dlg.user.id, ...toPayload(v) }), "User saved");
                  if (!err) setDlg(null);
                  return err;
                }}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dlg?.kind === "access"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-lg">
          {dlg?.kind === "access" ? (
            <>
              <DialogHeader>
                <DialogTitle>Page access</DialogTitle>
                <DialogDescription>
                  {dlg.user.name || dlg.user.email}: {pagesLabel(dlg.user)}
                  {dlg.user.tierName ? ` (${dlg.user.tierName})` : ""}
                </DialogDescription>
              </DialogHeader>
              {dlg.user.allPages ? (
                <p className="text-sm">Opens every page.</p>
              ) : (
                <ul className="grid grid-cols-1 gap-1 min-[400px]:grid-cols-2">
                  {dlg.user.pages.map((p) => (
                    <li key={p} className="flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" /> {pageTitle(p)}
                    </li>
                  ))}
                </ul>
              )}
              <Button variant="outline" onClick={() => setDlg({ kind: "edit", user: dlg.user })}>
                <Pencil /> Change pages
              </Button>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dlg?.kind === "plan"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-lg">
          {dlg?.kind === "plan" ? (
            <>
              <DialogHeader>
                <DialogTitle>Change plan</DialogTitle>
                <DialogDescription>{dlg.user.name || dlg.user.email}. Admin and VIP open every page with no charges.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2">
                {PLANS.map((p) => {
                  const Icon = PLAN_ICON[p];
                  return (
                    <button
                      key={p}
                      type="button"
                      disabled={p === dlg.user.role}
                      onClick={async () => {
                        const err = await run(actions.manage({ userId: dlg.user.id, role: p }), `${dlg.user.name || "User"} is now ${PLAN_INFO[p].label}`);
                        if (!err) setDlg(PLAN_INFO[p].free ? null : { kind: "edit", user: { ...dlg.user, role: p } });
                      }}
                      className={cn("flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left", p === dlg.user.role ? "border-primary bg-primary/5" : "hover:bg-muted/60")}
                    >
                      <span className={cn("inline-flex size-7 items-center justify-center rounded-lg", PLAN_TONE[p])}>
                        <Icon className="size-4" />
                      </span>
                      <span className="text-sm font-semibold">{PLAN_INFO[p].label}</span>
                      <span className="text-xs text-muted-foreground">{p === dlg.user.role ? "Current plan" : PLAN_INFO[p].price}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">Moving to Special Guest or User opens the edit form to set their pages and price.</p>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dlg?.kind === "payment"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-lg">{dlg?.kind === "payment" ? <PaymentForm user={dlg.user} onDone={() => setDlg(null)} save={(raw) => run(actions.recordPayment(raw), "Payment recorded")} /> : null}</DialogContent>
      </Dialog>

      <Dialog open={dlg?.kind === "password"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-lg">{dlg?.kind === "password" ? <ResetPassword user={dlg.user} onDone={() => setDlg(null)} save={(password) => run(actions.resetPassword({ userId: dlg.user.id, password }), "Password changed")} /> : null}</DialogContent>
      </Dialog>

      <Dialog open={dlg?.kind === "tier"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="sm:max-w-3xl">{dlg?.kind === "tier" ? <TierForm tier={dlg.tier} onDone={() => setDlg(null)} save={(raw) => run(actions.saveTier(raw), dlg.tier ? "Tier saved" : "Tier added")} /> : null}</DialogContent>
      </Dialog>

      <ConfirmDialog
        open={dlg?.kind === "suspend"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={dlg?.kind === "suspend" ? (dlg.user.status === "ACTIVE" ? `Suspend ${dlg.user.name || dlg.user.email}?` : `Open ${dlg.user.name || dlg.user.email} again?`) : ""}
        description={dlg?.kind === "suspend" && dlg.user.status === "ACTIVE" ? "They can't use the app until you open the account again. Nothing of theirs is deleted." : "They can sign in and use the app again."}
        confirmLabel={dlg?.kind === "suspend" && dlg.user.status === "ACTIVE" ? "Suspend" : "Open account"}
        onConfirm={() => (dlg?.kind === "suspend" ? run(actions.manage({ userId: dlg.user.id, status: dlg.user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }), dlg.user.status === "ACTIVE" ? "User suspended" : "Account opened") : Promise.resolve(null))}
      />
      <ConfirmDialog
        open={dlg?.kind === "delete"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={dlg?.kind === "delete" ? `Delete ${dlg.user.name || dlg.user.email}?` : ""}
        description="Their sign-in is removed for good and they disappear from this list. This can't be undone. To only block them for now, use Suspend."
        confirmLabel="Delete user"
        onConfirm={() => (dlg?.kind === "delete" ? run(actions.remove({ userId: dlg.user.id }), "User deleted") : Promise.resolve(null))}
      />
      <ConfirmDialog
        open={dlg?.kind === "deleteTier"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={dlg?.kind === "deleteTier" ? `Remove the ${dlg.tier.name} tier?` : ""}
        description="Users on it keep their pages and price; they just aren't linked to a tier any more."
        onConfirm={() => (dlg?.kind === "deleteTier" ? run(actions.deleteTier({ id: dlg.tier.id }), "Tier removed") : Promise.resolve(null))}
      />
      <ConfirmDialog
        open={dlg?.kind === "deletePayment"}
        onOpenChange={(o) => !o && setDlg(null)}
        title="Remove this payment?"
        description={dlg?.kind === "deletePayment" ? `${inr(dlg.payment.amountPaise)} from ${dlg.payment.userName} on ${dateOf(dlg.payment.paidOn)}.` : ""}
        onConfirm={() => (dlg?.kind === "deletePayment" ? run(actions.deletePayment({ paymentId: dlg.payment.id }), "Payment removed") : Promise.resolve(null))}
      />
    </div>
  );
}

/** Every action works on every user, the admin's own row included. The server stops only changes that would leave no admin. */
function RowMenu({ u, open }: { u: ManagedUser; open: (d: Dlg) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name || u.email}`} className="shrink-0" />}>
        <MoreVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => open({ kind: "edit", user: u })}>
          <Pencil /> Edit user
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => open({ kind: "access", user: u })}>
          <Eye /> View page access
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => open({ kind: "plan", user: u })}>
          <Repeat /> Change plan
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => open({ kind: "payment", user: u })}>
          <Receipt /> Add payment
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => open({ kind: "password", user: u })}>
          <KeyRound /> Reset password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => open({ kind: "suspend", user: u })}>
          {u.status === "ACTIVE" ? <Ban /> : <CheckCircle2 />} {u.status === "ACTIVE" ? "Suspend user" : "Open account"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => open({ kind: "delete", user: u })}>
          <Trash2 /> Delete user
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "warn" }) {
  return (
    <div className={cn("rounded-lg bg-muted/50 px-2.5 py-2", tone === "good" && "bg-emerald-50 dark:bg-emerald-950/40", tone === "warn" && "bg-amber-50 dark:bg-amber-950/40")}>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="truncate text-base font-semibold">{value}</p>
    </div>
  );
}

function PaymentForm({ user, save, onDone }: { user: ManagedUser; save: (raw: unknown) => Promise<string | null>; onDone: () => void }) {
  const today = todayIst();
  const due = user.paymentType === "MONTHLY" ? Math.max(0, user.monthlyPaise - user.paidThisMonthPaise) : user.paymentType === "ONE_TIME" ? Math.max(0, user.oneTimePaise - user.paidTotalPaise) : 0;
  const [amount, setAmount] = useState(due ? String(due / 100) : "");
  const [paidOn, setPaidOn] = useState(today);
  const [forMonth, setForMonth] = useState(user.paymentType === "MONTHLY" ? today.slice(0, 7) : "");
  const [method, setMethod] = useState("UPI");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const paise = Math.round((Number.parseFloat(amount.replace(/[,₹\s]/g, "")) || 0) * 100);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await save({ userId: user.id, amountPaise: paise, paidOn, forMonth: forMonth || null, method: method || null, note: note || null });
        setBusy(false);
        if (!err) onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Add payment</DialogTitle>
        <DialogDescription>
          {user.name || user.email}: {user.paymentType === "MONTHLY" ? `${inr(user.monthlyPaise)} a month` : user.paymentType === "ONE_TIME" ? `${inr(user.oneTimePaise)} one time, ${inr(user.paidTotalPaise)} paid so far` : "no price set"}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pay-amount">Amount (₹)</Label>
          <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label>Paid on</Label>
          <DatePicker value={paidOn} onChange={setPaidOn} max={today} ariaLabel="Paid on" />
        </div>
        {user.paymentType === "MONTHLY" ? (
          <div className="space-y-1.5">
            <Label>For month</Label>
            <MonthPicker value={forMonth} onChange={setForMonth} ariaLabel="For month" />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor="pay-method">Paid by</Label>
          <SearchSelect id="pay-method" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={method} onChange={(e) => setMethod(e.target.value)}>
            {["UPI", "Cash", "Bank transfer", "Card", "Other"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </SearchSelect>
        </div>
        <div className="space-y-1.5 min-[420px]:col-span-2">
          <Label htmlFor="pay-note">Note (optional)</Label>
          <Input id="pay-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. UPI ref 1234" />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || paise <= 0}>
          {busy ? <Loader2 className="animate-spin" /> : null} Save payment
        </Button>
      </div>
    </form>
  );
}

function ResetPassword({ user, save, onDone }: { user: ManagedUser; save: (password: string) => Promise<string | null>; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await save(password);
        setBusy(false);
        if (!err) onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Reset password</DialogTitle>
        <DialogDescription>Set a new password for {user.name || user.email}{user.loginId ? ` (User ID ${user.loginId})` : ""}, then tell them.</DialogDescription>
      </DialogHeader>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" aria-label="New password" autoFocus />
      <PasswordRules password={password} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !passwordOk(password)}>
          {busy ? <Loader2 className="animate-spin" /> : null} Set password
        </Button>
      </div>
    </form>
  );
}

function TierForm({ tier, save, onDone }: { tier: Tier | null; save: (raw: { id: string | null; name: string; pricePaise: number; pages: string[] }) => Promise<string | null>; onDone: () => void }) {
  const [name, setName] = useState(tier?.name ?? "");
  const [price, setPrice] = useState(tier ? String(tier.pricePaise / 100) : "");
  const [pages, setPages] = useState<string[]>(tier?.pages ?? []);
  const [busy, setBusy] = useState(false);
  const paise = Math.round((Number.parseFloat(price.replace(/[,₹\s]/g, "")) || 0) * 100);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await save({ id: tier?.id ?? null, name, pricePaise: paise, pages });
        setBusy(false);
        if (!err) onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{tier ? `Edit ${tier.name}` : "Add a plan tier"}</DialogTitle>
        <DialogDescription>The pages a monthly price opens. Users on this tier get changes to its pages straight away.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tier-name">Name</Label>
          <Input id="tier-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Basic, Professional" autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tier-price">Price per month (₹)</Label>
          <Input id="tier-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="200" />
        </div>
      </div>
      <PageAccessGrid value={pages} onChange={setPages} />
      <div className="sticky bottom-0 flex justify-end gap-2 bg-popover py-1">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || name.trim().length < 2 || paise <= 0 || pages.length === 0}>
          {busy ? <Loader2 className="animate-spin" /> : null} {tier ? "Save tier" : "Add tier"}
        </Button>
      </div>
    </form>
  );
}
