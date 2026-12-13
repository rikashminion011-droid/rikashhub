"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Check, Crown, Gem, Loader2, Shield, UserRound } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { PasswordInput } from "@/components/shared/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ACCESS_PAGES, LOGIN_ID, PAGE_RATE_PAISE, PLAN_INFO, PLANS, suggestedMonthly, type PaymentType, type Plan } from "../plans";
import type { Tier } from "../server/admin";

export interface UserFormValues {
  name: string;
  phone: string;
  loginId: string;
  email: string;
  password: string;
  role: Plan;
  allPages: boolean;
  pages: string[];
  tierId: string | null;
  paymentType: PaymentType;
  /** Rupees as typed. */
  monthly: string;
  pagesPerMonth: string;
  oneTime: string;
}

export const EMPTY_USER: UserFormValues = { name: "", phone: "", loginId: "", email: "", password: "", role: "USER", allPages: false, pages: [], tierId: null, paymentType: "MONTHLY", monthly: "", pagesPerMonth: "", oneTime: "" };

export const PLAN_ICON: Record<Plan, typeof Shield> = { ADMIN: Shield, VIP: Crown, SPECIAL_GUEST: Gem, USER: UserRound };
export const PLAN_TONE: Record<Plan, string> = {
  ADMIN: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  VIP: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  SPECIAL_GUEST: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  USER: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
};

const rupees = (paise: number) => (paise ? String(paise / 100) : "");
const toPaise = (v: string) => Math.round((Number.parseFloat(v.replace(/[,₹\s]/g, "")) || 0) * 100);
const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const PASSWORD_RULES: { label: string; test: (p: string) => boolean }[] = [
  { label: "8+ characters", test: (p) => p.length >= 8 },
  { label: "Upper case", test: (p) => /[A-Z]/.test(p) },
  { label: "Lower case", test: (p) => /[a-z]/.test(p) },
  { label: "Number", test: (p) => /\d/.test(p) },
  { label: "Symbol", test: (p) => /[^A-Za-z0-9]/.test(p) },
];
export const passwordOk = (p: string) => PASSWORD_RULES.every((r) => r.test(p));

export function PasswordRules({ password }: { password: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Password rules">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password);
        return (
          <li key={r.label} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", ok ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-muted text-muted-foreground")}>
            {ok ? <Check className="size-3" /> : null}
            {r.label}
          </li>
        );
      })}
    </ul>
  );
}

/** The values the server takes, from what was typed. */
export function toPayload(v: UserFormValues) {
  return {
    name: v.name,
    phone: v.phone.trim() || null,
    role: v.role,
    allPages: v.allPages,
    pages: v.pages,
    tierId: v.tierId,
    paymentType: PLAN_INFO[v.role].free ? ("NONE" as const) : v.paymentType,
    monthlyPaise: toPaise(v.monthly),
    pagesPerMonth: Math.round(Number(v.pagesPerMonth) || 0),
    oneTimePaise: toPaise(v.oneTime),
  };
}

export function valuesFromUser(u: { name: string | null; phone: string | null; loginId: string | null; role: Plan; allPages: boolean; pages: string[]; tierId: string | null; paymentType: PaymentType; monthlyPaise: number; pagesPerMonth: number; oneTimePaise: number }): UserFormValues {
  return {
    ...EMPTY_USER,
    name: u.name ?? "",
    phone: u.phone ?? "",
    loginId: u.loginId ?? "",
    role: u.role,
    allPages: u.allPages,
    pages: u.pages,
    tierId: u.tierId,
    paymentType: u.paymentType === "NONE" ? "MONTHLY" : u.paymentType,
    monthly: rupees(u.monthlyPaise),
    pagesPerMonth: u.pagesPerMonth ? String(u.pagesPerMonth) : "",
    oneTime: rupees(u.oneTimePaise),
  };
}

function Section({ step, title, hint, children }: { step: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{step}</span>
        <div className="min-w-0">
          <h2 className="font-semibold leading-6">{title}</h2>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Tick boxes for the pages a user may open, with Select All and Clear All. */
export function PageAccessGrid({ value, onChange, disabled }: { value: string[]; onChange: (pages: string[]) => void; disabled?: boolean }) {
  const set = new Set(value);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {value.length} of {ACCESS_PAGES.length} pages
        </span>
        <span className="flex-1" />
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onChange(ACCESS_PAGES.map((p) => p.href))}>
          Select all
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange([])}>
          Clear all
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-1.5 min-[400px]:grid-cols-2 lg:grid-cols-3">
        {ACCESS_PAGES.map((p) => {
          const on = set.has(p.href);
          return (
            <label key={p.href} className={cn("flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors", on ? "border-primary/50 bg-primary/5" : "hover:bg-muted/60", disabled && "pointer-events-none opacity-60")}>
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-[var(--primary)]"
                checked={on}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked ? [...value, p.href] : value.filter((x) => x !== p.href))}
              />
              <span className="min-w-0 truncate">{p.title}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Add or edit a user: details, plan, the pages they may open, and how they pay. Admin and VIP pay nothing and open every
 * page. Picking a plan tier fills in its pages and monthly price, which can still be changed for this user.
 */
export function UserForm({
  mode,
  initial,
  tiers,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  mode: "add" | "edit";
  initial: UserFormValues;
  tiers: Tier[];
  submitLabel: string;
  onSubmit: (values: UserFormValues) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const [priceTouched, setPriceTouched] = useState(mode === "edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const free = PLAN_INFO[v.role].free;
  const tier = tiers.find((t) => t.id === v.tierId) ?? null;

  const update = (patch: Partial<UserFormValues>) => setV((cur) => autoPrice({ ...cur, ...patch }));
  function autoPrice(next: UserFormValues): UserFormValues {
    if (priceTouched || PLAN_INFO[next.role].free || next.paymentType !== "MONTHLY") return next;
    const t = tiers.find((x) => x.id === next.tierId);
    const count = next.allPages ? ACCESS_PAGES.length : next.pages.length;
    return { ...next, monthly: rupees(suggestedMonthly(next.role, count, t?.pricePaise)), pagesPerMonth: next.pagesPerMonth || (count ? String(count) : "") };
  }

  function chooseTier(id: string) {
    const t = tiers.find((x) => x.id === id);
    if (!t) return update({ tierId: null });
    setPriceTouched(false);
    setV((cur) => ({ ...cur, tierId: t.id, allPages: false, pages: t.pages, paymentType: "MONTHLY", monthly: rupees(t.pricePaise), pagesPerMonth: String(t.pages.length) }));
  }

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (v.name.trim().length < 2) e.name = "Enter the full name.";
    const phone = v.phone.replace(/[\s-]/g, "");
    if (phone && !/^(\+91)?[6-9]\d{9}$/.test(phone)) e.phone = "Enter a valid 10-digit Indian mobile number.";
    if (mode === "add") {
      if (!LOGIN_ID.test(v.loginId.trim().toLowerCase())) e.loginId = "3 to 30 letters, numbers or underscores.";
      if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "Enter a valid email, or leave it empty.";
      if (!passwordOk(v.password)) e.password = "The password doesn't meet all the rules below.";
    }
    if (!free && !v.allPages && v.pages.length === 0) e.pages = "Choose at least one page.";
    if (!free && v.paymentType === "MONTHLY" && toPaise(v.monthly) <= 0) e.monthly = "Enter the monthly price.";
    if (!free && v.paymentType === "ONE_TIME" && toPaise(v.oneTime) <= 0) e.oneTime = "Enter the one-time amount.";
    return e;
  }, [v, mode, free]);
  const show = (k: string) => (tried ? errors[k] : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.keys(errors).length > 0) {
      setError("Check the highlighted fields.");
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await onSubmit(v);
    setBusy(false);
    if (problem) setError(problem);
  }

  const pageCount = v.allPages ? ACCESS_PAGES.length : v.pages.length;
  const monthlyPaise = toPaise(v.monthly);

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Section step={1} title="User details" hint={mode === "add" ? "They sign in with the User ID (or the email) and this password." : undefined}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="u-name" label="Full name" error={show("name")}>
            <Input id="u-name" value={v.name} onChange={(e) => update({ name: e.target.value })} placeholder="e.g. Priya Raman" autoComplete="off" aria-invalid={!!show("name")} />
          </Field>
          <Field id="u-phone" label="Phone number" hint="A valid Indian mobile number" error={show("phone")}>
            <div className="flex">
              <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-2.5 text-sm text-muted-foreground">+91</span>
              <Input id="u-phone" className="rounded-l-none" inputMode="tel" maxLength={14} value={v.phone} onChange={(e) => update({ phone: e.target.value })} placeholder="98765 43210" autoComplete="off" aria-invalid={!!show("phone")} />
            </div>
          </Field>
          {mode === "add" ? (
            <>
              <Field id="u-login" label="User ID" hint="Letters, numbers and underscore only" error={show("loginId")}>
                <Input id="u-login" value={v.loginId} onChange={(e) => update({ loginId: e.target.value.toLowerCase().replace(/\s/g, "") })} placeholder="e.g. priya_r" autoCapitalize="none" spellCheck={false} autoComplete="off" aria-invalid={!!show("loginId")} />
              </Field>
              <Field id="u-email" label="Email (optional)" hint="Leave empty to sign in with the User ID only" error={show("email")}>
                <Input id="u-email" type="email" value={v.email} onChange={(e) => update({ email: e.target.value })} placeholder="name@example.com" autoComplete="off" aria-invalid={!!show("email")} />
              </Field>
              <div className="sm:col-span-2">
                <Field id="u-password" label="Password" error={show("password")}>
                  <PasswordInput id="u-password" value={v.password} onChange={(e) => update({ password: e.target.value })} autoComplete="new-password" aria-invalid={!!show("password")} />
                </Field>
                <div className="mt-2">
                  <PasswordRules password={v.password} />
                </div>
              </div>
            </>
          ) : null}
        </div>
      </Section>

      <Section step={2} title="Plan">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="radiogroup" aria-label="Plan">
          {PLANS.map((p) => {
            const Icon = PLAN_ICON[p];
            const on = v.role === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => update({ role: p, ...(PLAN_INFO[p].free ? { tierId: null } : {}) })}
                className={cn("flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors", on ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/60")}
              >
                <span className={cn("inline-flex size-7 items-center justify-center rounded-lg", PLAN_TONE[p])}>
                  <Icon className="size-4" />
                </span>
                <span className="text-sm font-semibold">{PLAN_INFO[p].label}</span>
                <span className="text-xs text-muted-foreground">{PLAN_INFO[p].price}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{PLAN_INFO[v.role].blurb}.</p>
      </Section>

      <Section step={3} title="Page access" hint={free ? "Admin and VIP open every page." : "Only the ticked pages show in their menu and can be opened. User (their account) is always open."}>
        {free ? null : (
          <>
            {tiers.length > 0 ? (
              <div className="space-y-1.5">
                <Label htmlFor="u-tier">Plan tier</Label>
                <SearchSelect id="u-tier" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={v.tierId ?? ""} onChange={(e) => chooseTier(e.target.value)}>
                  <option value="">Custom (pick the pages below)</option>
                  {tiers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}: {inr(t.pricePaise)}/month, {t.pages.length} pages
                    </option>
                  ))}
                </SearchSelect>
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={v.allPages} onChange={(e) => update({ allPages: e.target.checked, tierId: e.target.checked ? null : v.tierId })} />
              Every page
            </label>
            <PageAccessGrid value={v.allPages ? ACCESS_PAGES.map((p) => p.href) : v.pages} disabled={v.allPages} onChange={(pages) => update({ pages, tierId: tier && pages.join() !== tier.pages.join() ? null : v.tierId })} />
            {show("pages") ? <p className="text-xs text-destructive">{show("pages")}</p> : null}
          </>
        )}
      </Section>

      <Section step={4} title="Payment & pricing" hint={free ? "No charges for this plan." : "Recorded by you for now; online payment can come later."}>
        {free ? null : (
          <>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment type">
              {(["MONTHLY", "ONE_TIME"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={v.paymentType === t} onClick={() => update({ paymentType: t })} className={cn("rounded-lg border px-3 py-2 text-sm font-medium", v.paymentType === t ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:bg-muted/60")}>
                  {t === "MONTHLY" ? "Monthly" : "One-time"}
                </button>
              ))}
            </div>
            {v.paymentType === "MONTHLY" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="u-monthly" label="Price per month (₹)" hint={v.role === "USER" ? `₹${PAGE_RATE_PAISE / 100} a page × ${pageCount} = ${inr(pageCount * PAGE_RATE_PAISE)}` : tier ? `${tier.name} tier price` : "Special Guest: ₹250 a month"} error={show("monthly")}>
                  <Input id="u-monthly" inputMode="decimal" value={v.monthly} onChange={(e) => { setPriceTouched(true); update({ monthly: e.target.value }); }} placeholder="0" aria-invalid={!!show("monthly")} />
                </Field>
                <Field id="u-ppm" label="Pages included per month" hint="How many pages the price covers">
                  <Input id="u-ppm" inputMode="numeric" value={v.pagesPerMonth} onChange={(e) => update({ pagesPerMonth: e.target.value.replace(/\D/g, "") })} placeholder={String(pageCount)} />
                </Field>
                <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm sm:col-span-2">
                  <span className="text-muted-foreground">Estimated monthly amount</span>
                  <span className="text-base font-semibold">{inr(monthlyPaise)}</span>
                </div>
                {priceTouched ? (
                  <button type="button" className="justify-self-start text-xs text-primary underline-offset-2 hover:underline" onClick={() => { setPriceTouched(false); setV((cur) => ({ ...cur, monthly: rupees(suggestedMonthly(cur.role, pageCount, tier?.pricePaise)) })); }}>
                    Use the plan price ({inr(suggestedMonthly(v.role, pageCount, tier?.pricePaise))})
                  </button>
                ) : null}
              </div>
            ) : (
              <Field id="u-onetime" label="One-time amount (₹)" error={show("oneTime")}>
                <Input id="u-onetime" inputMode="decimal" value={v.oneTime} onChange={(e) => update({ oneTime: e.target.value })} placeholder="0" aria-invalid={!!show("oneTime")} />
              </Field>
            )}
          </>
        )}
      </Section>

      {error ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="sticky bottom-0 -mx-1 flex justify-end gap-2 bg-background/95 px-1 py-2 backdrop-blur">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
