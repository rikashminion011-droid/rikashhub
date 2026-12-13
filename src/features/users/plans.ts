import { ALL_NAV_ITEMS, findNavItem } from "@/config/navigation";

/**
 * Plans and page access, shared by the server and the browser. Admin and VIP pay nothing and see every page; a Special
 * Guest pays a monthly price for chosen pages (often a plan tier); a User pays per page. Payments are recorded by the admin.
 */

export const PLANS = ["ADMIN", "VIP", "SPECIAL_GUEST", "USER"] as const;
export type Plan = (typeof PLANS)[number];
export const PAYMENT_TYPES = ["NONE", "MONTHLY", "ONE_TIME"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

/** ₹250 a month for a Special Guest and ₹300 a page for a User, unless the admin sets another price. */
export const SPECIAL_GUEST_PAISE = 25_000;
export const PAGE_RATE_PAISE = 30_000;

export const PLAN_INFO: Record<Plan, { label: string; price: string; blurb: string; free: boolean }> = {
  ADMIN: { label: "Admin", price: "No charges", blurb: "Every page and settings, and manages users", free: true },
  VIP: { label: "VIP", price: "No charges", blurb: "Every page, with priority support", free: true },
  SPECIAL_GUEST: { label: "Special Guest", price: "₹250 / month", blurb: "Chosen pages for a monthly price", free: false },
  USER: { label: "User", price: "₹300 / page", blurb: "Chosen pages, charged per page", free: false },
};

export const asPlan = (r: string | null | undefined): Plan => (PLANS.includes(r as Plan) ? (r as Plan) : "USER");
export const asPaymentType = (t: string | null | undefined): PaymentType => (PAYMENT_TYPES.includes(t as PaymentType) ? (t as PaymentType) : "NONE");

/** The pages access can be given to. User (the account page) is always open. */
export const ACCESS_PAGES: readonly { title: string; href: string }[] = ALL_NAV_ITEMS.filter((i) => i.href !== "/user").map(({ title, href }) => ({ title, href }));
const KNOWN = new Set(ACCESS_PAGES.map((p) => p.href));
export const cleanPages = (pages: readonly string[]) => [...new Set(pages.filter((p) => KNOWN.has(p)))].sort((a, b) => ACCESS_PAGES.findIndex((p) => p.href === a) - ACCESS_PAGES.findIndex((p) => p.href === b));

/** Open to everyone signed in, whatever their plan. */
export const ALWAYS_OPEN = ["/user", "/suspended", "/no-access", "/api"];

export interface PageAccess {
  plan: Plan;
  allPages: boolean;
  pages: readonly string[];
}

export const seesEverything = (a: PageAccess) => a.plan === "ADMIN" || a.plan === "VIP" || a.allPages;

/** Whether this user may open a page. Sub-pages follow their page (Add Bulk follows Transaction History). */
export function canOpen(a: PageAccess, path: string): boolean {
  if (seesEverything(a)) return true;
  if (ALWAYS_OPEN.some((p) => path === p || path.startsWith(`${p}/`))) return true;
  const item = findNavItem(path);
  if (!item) return true;
  return a.pages.includes(item.href);
}

/** Pages in the side menu this user can't open, to leave out of their menu. */
export function blockedPages(a: PageAccess): string[] {
  return seesEverything(a) ? [] : ACCESS_PAGES.map((p) => p.href).filter((href) => !a.pages.includes(href));
}

/** The usual monthly price for a plan: a Special Guest's tier (or ₹250), a User's pages × ₹300. */
export function suggestedMonthly(plan: Plan, pageCount: number, tierPaise?: number | null): number {
  if (plan === "SPECIAL_GUEST") return tierPaise ?? SPECIAL_GUEST_PAISE;
  if (plan === "USER") return Math.max(1, pageCount) * PAGE_RATE_PAISE;
  return 0;
}

export type PaymentState = "FREE" | "NONE" | "PAID" | "PENDING";

/** Paid or pending: monthly plans by this month's payments, one-time plans by everything paid. */
export function paymentState(p: { plan: Plan; paymentType: PaymentType; monthlyPaise: number; oneTimePaise: number; paidThisMonthPaise: number; paidTotalPaise: number }): PaymentState {
  if (PLAN_INFO[p.plan].free) return "FREE";
  if (p.paymentType === "MONTHLY") return p.monthlyPaise > 0 && p.paidThisMonthPaise < p.monthlyPaise ? "PENDING" : "PAID";
  if (p.paymentType === "ONE_TIME") return p.oneTimePaise > 0 && p.paidTotalPaise < p.oneTimePaise ? "PENDING" : "PAID";
  return "NONE";
}

export const LOGIN_ID = /^[a-z0-9_]{3,30}$/;
/** Accounts made with only a User ID get an address that can never receive mail (.invalid is reserved for that). */
export const loginEmail = (loginId: string) => `${loginId}@users.rikashhub.invalid`;
export const isLoginEmail = (email: string) => email.endsWith("@users.rikashhub.invalid");
