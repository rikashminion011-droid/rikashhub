"use client";

import { ArrowRight, CheckCircle2, Clock, Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ACCESS_PAGES, PLAN_INFO } from "../plans";
import type { MyPlan } from "../server/admin";
import type { UserActionResult } from "../types";
import { PlanBadge } from "./users-admin";

const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pageTitle = (href: string) => ACCESS_PAGES.find((p) => p.href === href)?.title ?? href;

/**
 * The signed-in user's plan: what it costs, the pages it opens and whether this month is paid. They can ask to move to a
 * plan tier with more pages: pick a tier, confirm the monthly difference, then pay the admin, who approves it.
 */
export function MyPlanCard({ plan, request }: { plan: MyPlan; request: (raw: { tierId: string | null; note: string | null }) => Promise<UserActionResult> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const free = PLAN_INFO[plan.role].free;
  const current = plan.paymentType === "MONTHLY" ? plan.monthlyPaise : 0;
  const pending = plan.tiers.find((t) => t.id === plan.pendingTierId) ?? null;
  const options = plan.tiers.filter((t) => t.id !== plan.tierId);
  const chosen = plan.tiers.find((t) => t.id === pick) ?? null;

  async function send(tierId: string | null) {
    setBusy(true);
    const r = await request({ tierId, note: null });
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    if (tierId) setStep(3);
    else toast.success("Upgrade request cancelled");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          My plan <PlanBadge plan={plan.role} />
        </CardTitle>
        <CardDescription>{free ? "No charges. Every page is open to you." : plan.tierName ? `${plan.tierName} tier` : PLAN_INFO[plan.role].blurb}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {free ? null : (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-muted/50 px-3 py-2">
              <p className="text-xs text-muted-foreground">Price</p>
              <p className="font-semibold">{plan.paymentType === "MONTHLY" ? `${inr(plan.monthlyPaise)}/month` : plan.paymentType === "ONE_TIME" ? `${inr(plan.oneTimePaise)} once` : "Not set"}</p>
            </div>
            <div className={cn("rounded-lg px-3 py-2", plan.payment === "PENDING" ? "bg-amber-50 dark:bg-amber-950/40" : "bg-emerald-50 dark:bg-emerald-950/40")}>
              <p className="text-xs text-muted-foreground">{plan.paymentType === "MONTHLY" ? "This month" : "Payment"}</p>
              <p className="font-semibold">{plan.payment === "PENDING" ? "Pending" : plan.payment === "PAID" ? "Paid" : "—"}</p>
            </div>
          </div>
        )}
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Pages you can open</p>
          {plan.allPages ? <p>Every page</p> : <p className="leading-6">{plan.pages.map(pageTitle).join(", ") || "None yet"}</p>}
        </div>
        {free ? null : pending ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2.5">
            <Clock className="size-4 text-amber-600 dark:text-amber-400" />
            <span className="flex-1">
              Asked to move to <b>{pending.name}</b> ({inr(pending.pricePaise)}/month). Waiting for the admin.
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send(null)}>
              Cancel request
            </Button>
          </div>
        ) : options.length > 0 ? (
          <Button
            onClick={() => {
              setStep(1);
              setPick(null);
              setOpen(true);
            }}
          >
            <Sparkles /> Upgrade your plan
          </Button>
        ) : null}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Upgrade your plan</DialogTitle>
            <DialogDescription>More pages for a monthly price.</DialogDescription>
          </DialogHeader>
          <ol className="flex items-center gap-1 text-xs" aria-label="Steps">
            {["Select plan", "Confirm", "Payment"].map((label, i) => (
              <li key={label} className="flex flex-1 items-center gap-1">
                <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", step > i ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                <span className={cn("truncate", step === i + 1 ? "font-semibold" : "text-muted-foreground")}>{label}</span>
                {i < 2 ? <span className="mx-1 h-px flex-1 bg-border" /> : null}
              </li>
            ))}
          </ol>

          {step === 1 ? (
            <div className="space-y-2">
              {options.map((t) => (
                <button key={t.id} type="button" onClick={() => setPick(t.id)} className={cn("w-full rounded-xl border p-3 text-left transition-colors", pick === t.id ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/60")}>
                  <span className="flex items-center gap-2">
                    <span className="flex-1 font-semibold">{t.name}</span>
                    <span className="font-semibold">{inr(t.pricePaise)}</span>
                    <span className="text-xs text-muted-foreground">/month</span>
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {t.pages.length} pages: {t.pages.map(pageTitle).join(", ")}
                  </span>
                </button>
              ))}
              <div className="flex justify-end">
                <Button disabled={!pick} onClick={() => setStep(2)}>
                  Continue <ArrowRight />
                </Button>
              </div>
            </div>
          ) : step === 2 && chosen ? (
            <div className="space-y-3 text-sm">
              <div className="space-y-1.5 rounded-lg bg-muted/50 p-3">
                <p className="flex justify-between">
                  <span className="text-muted-foreground">Current</span>
                  <span>{plan.tierName ?? PLAN_INFO[plan.role].label}: {inr(current)}/month</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-muted-foreground">New</span>
                  <span className="font-semibold">{chosen.name}: {inr(chosen.pricePaise)}/month</span>
                </p>
                <p className="flex justify-between border-t pt-1.5">
                  <span className="text-muted-foreground">Monthly difference</span>
                  <span className="font-semibold">{chosen.pricePaise >= current ? "+" : "−"}{inr(Math.abs(chosen.pricePaise - current))}</span>
                </p>
              </div>
              <p className="text-xs text-muted-foreground">New pages: {chosen.pages.filter((p) => plan.allPages || !plan.pages.includes(p)).map(pageTitle).join(", ") || "none"}.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button disabled={busy} onClick={() => void send(chosen.id)}>
                  {busy ? <Loader2 className="animate-spin" /> : null} Send request
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-center text-sm">
              <CheckCircle2 className="mx-auto size-10 text-emerald-600 dark:text-emerald-400" />
              <p className="font-semibold">Request sent</p>
              <p className="text-muted-foreground">Pay {chosen ? inr(chosen.pricePaise) : "the new price"} to the admin. Once they record it and approve, the new pages open for you.</p>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
