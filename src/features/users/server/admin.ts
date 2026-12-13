import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf, monthBounds } from "@/features/quick-pay/datetime";
import { LOGIN_ID, PLAN_INFO, asPaymentType, asPlan, cleanPages, isLoginEmail, loginEmail, paymentState, type PageAccess, type PaymentState, type PaymentType, type Plan } from "../plans";

/**
 * Users management for the admin: who uses the app, their plan (Admin, VIP, Special Guest, User), the pages they may open,
 * how they pay and the payments recorded for them, and whether the account is open or suspended. Each user's own money
 * and records are never shown here.
 */

export { PLANS as ROLES } from "../plans";
export type Role = Plan;
export const STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type Status = (typeof STATUSES)[number];

export interface Access {
  role: Plan;
  status: Status;
}

export interface ManagedUser {
  id: string;
  email: string;
  /** False for accounts made with only a User ID (their address can't receive mail). */
  hasEmail: boolean;
  name: string | null;
  loginId: string | null;
  phone: string | null;
  role: Plan;
  status: Status;
  joinedAt: string;
  statusChangedAt: string | null;
  allPages: boolean;
  pages: string[];
  tierId: string | null;
  tierName: string | null;
  paymentType: PaymentType;
  monthlyPaise: number;
  pagesPerMonth: number;
  oneTimePaise: number;
  paidThisMonthPaise: number;
  paidTotalPaise: number;
  payment: PaymentState;
}

export interface Tier {
  id: string;
  name: string;
  pricePaise: number;
  pages: string[];
  sortOrder: number;
}

export interface PaymentRow {
  id: string;
  userId: string;
  userName: string;
  role: Plan;
  amountPaise: number;
  paidOn: string;
  forMonth: string | null;
  method: string | null;
  note: string | null;
}

export interface PaymentSummary {
  month: string;
  totalUsers: number;
  freeUsers: number;
  payingUsers: number;
  pendingUsers: number;
  expectedPaise: number;
  collectedPaise: number;
}

export interface UpgradeRow {
  id: string;
  userId: string;
  userName: string;
  currentPlan: Plan;
  currentTier: string | null;
  tierId: string;
  tierName: string;
  tierPricePaise: number;
  note: string | null;
  createdAt: string;
}

/** Creates, re-passwords and removes sign-in accounts (Supabase). Passed in, so tests use a stand-in. */
export interface AuthAdmin {
  create(email: string, password: string, name: string): Promise<string>;
  setPassword(id: string, password: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface UserDetails {
  name: string;
  phone: string | null;
  role: Plan;
  allPages: boolean;
  pages: string[];
  tierId: string | null;
  paymentType: PaymentType;
  monthlyPaise: number;
  pagesPerMonth: number;
  oneTimePaise: number;
}

const asStatus = (s: string | null | undefined): Status => (s === "SUSPENDED" ? "SUSPENDED" : "ACTIVE");
export const thisMonth = (now = new Date()) => istDateOf(now).slice(0, 7);
const dateOnly = (d: string) => new Date(`${d}T00:00:00Z`);

export async function getAccess(db: PrismaClient, userId: string): Promise<Access> {
  const p = await db.userProfile.findUnique({ where: { userId }, select: { role: true, status: true } });
  return { role: asPlan(p?.role), status: asStatus(p?.status) };
}

export async function getPageAccess(db: PrismaClient, userId: string): Promise<PageAccess & { status: Status }> {
  const p = await db.userProfile.findUnique({ where: { userId }, select: { role: true, status: true, allPages: true, pageAccess: true } });
  return { plan: asPlan(p?.role), status: asStatus(p?.status), allPages: p?.allPages ?? true, pages: p?.pageAccess ?? [] };
}

async function requireAdmin(db: PrismaClient, actorId: string) {
  if ((await getAccess(db, actorId)).role !== "ADMIN") throw new ExpenseError("Only an admin can manage users.");
}

/** The user an admin is changing. An admin may change their own account too. */
async function target(db: PrismaClient, actorId: string, userId: string) {
  await requireAdmin(db, actorId);
  const p = await db.userProfile.findUnique({ where: { userId }, select: { role: true, status: true, user: { select: { deletedAt: true } } } });
  if (!p || p.user.deletedAt) throw new ExpenseError("That user no longer exists.", "NOT_FOUND");
  return p;
}

/**
 * Stops a change that would leave nobody able to manage users: taking Admin away from, suspending or deleting the last
 * open admin. Making another user Admin first lets the change go through.
 */
async function keepAnAdmin(db: PrismaClient, actorId: string, userId: string, p: { role: string; status: string }) {
  if (p.role !== "ADMIN" || p.status === "SUSPENDED") return;
  const others = await db.userProfile.count({ where: { role: "ADMIN", status: { not: "SUSPENDED" }, userId: { not: userId }, user: { deletedAt: null } } });
  if (others > 0) return;
  throw new ExpenseError(userId === actorId ? "You're the only admin. Make another user Admin first, so someone can still manage users." : "This is the only admin. Make another user Admin first.");
}

/** Payments that count for a month: those marked for it, or paid in it when no month was marked. */
function forMonthWhere(month: string) {
  const b = monthBounds(month)!;
  return { OR: [{ forMonth: month }, { forMonth: null, paidOn: { gte: dateOnly(b.from), lte: dateOnly(b.to) } }] };
}

export async function listUsers(db: PrismaClient, actorId: string, month = thisMonth()): Promise<ManagedUser[]> {
  await requireAdmin(db, actorId);
  const [rows, monthPaid, allPaid] = await Promise.all([
    db.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        createdAt: true,
        profile: { select: { fullName: true, role: true, status: true, statusChangedAt: true, loginId: true, phone: true, allPages: true, pageAccess: true, planTierId: true, planTier: { select: { name: true } }, paymentType: true, monthlyPricePaise: true, pagesPerMonth: true, oneTimePaise: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    db.userPayment.groupBy({ by: ["userId"], where: forMonthWhere(month), _sum: { amountPaise: true } }),
    db.userPayment.groupBy({ by: ["userId"], _sum: { amountPaise: true } }),
  ]);
  const sum = (list: typeof monthPaid, id: string) => list.find((r) => r.userId === id)?._sum.amountPaise ?? 0;
  return rows.map((u) => {
    const p = u.profile;
    const role = asPlan(p?.role);
    const paymentType = asPaymentType(p?.paymentType);
    const base = {
      role,
      paymentType,
      monthlyPaise: p?.monthlyPricePaise ?? 0,
      oneTimePaise: p?.oneTimePaise ?? 0,
      paidThisMonthPaise: sum(monthPaid, u.id),
      paidTotalPaise: sum(allPaid, u.id),
    };
    return {
      id: u.id,
      email: u.email,
      hasEmail: !isLoginEmail(u.email),
      name: p?.fullName ?? null,
      loginId: p?.loginId ?? null,
      phone: p?.phone ?? null,
      status: asStatus(p?.status),
      joinedAt: u.createdAt.toISOString(),
      statusChangedAt: p?.statusChangedAt?.toISOString() ?? null,
      allPages: PLAN_INFO[role].free ? true : (p?.allPages ?? true),
      pages: p?.pageAccess ?? [],
      tierId: p?.planTierId ?? null,
      tierName: p?.planTier?.name ?? null,
      pagesPerMonth: p?.pagesPerMonth ?? 0,
      ...base,
      payment: paymentState({ plan: role, ...base }),
    };
  });
}

/** Checks a user's details and fills in what follows from the plan. */
async function details(db: PrismaClient, d: UserDetails) {
  const name = d.name.trim();
  if (name.length < 2 || name.length > 80) throw new ExpenseError("Enter the full name (2 to 80 letters).");
  const phone = d.phone?.replace(/[\s-]/g, "") || null;
  if (phone && !/^(\+91)?[6-9]\d{9}$/.test(phone)) throw new ExpenseError("Enter a 10-digit Indian mobile number.");
  const free = PLAN_INFO[d.role].free;
  const tier = !free && d.tierId ? await db.planTier.findFirst({ where: { id: d.tierId, deletedAt: null }, select: { id: true } }) : null;
  if (d.tierId && !free && !tier) throw new ExpenseError("That plan tier no longer exists.");
  const pages = free ? [] : cleanPages(d.pages);
  if (!free && !d.allPages && pages.length === 0) throw new ExpenseError("Choose at least one page this user can open.");
  const paymentType = free ? "NONE" : d.paymentType;
  const amount = (n: number) => Math.max(0, Math.round(Number.isFinite(n) ? n : 0));
  if (paymentType === "MONTHLY" && amount(d.monthlyPaise) === 0) throw new ExpenseError("Enter the monthly price.");
  if (paymentType === "ONE_TIME" && amount(d.oneTimePaise) === 0) throw new ExpenseError("Enter the one-time amount.");
  return {
    fullName: name,
    phone: phone ? phone.replace(/^\+91/, "") : null,
    role: d.role,
    allPages: free ? true : d.allPages,
    pageAccess: pages,
    planTierId: tier?.id ?? null,
    paymentType,
    monthlyPricePaise: paymentType === "MONTHLY" ? amount(d.monthlyPaise) : 0,
    pagesPerMonth: paymentType === "MONTHLY" ? Math.min(100, amount(d.pagesPerMonth)) : 0,
    oneTimePaise: paymentType === "ONE_TIME" ? amount(d.oneTimePaise) : 0,
  };
}

export async function createUser(db: PrismaClient, actorId: string, input: UserDetails & { loginId: string; email: string | null; password: string }, auth: AuthAdmin): Promise<string> {
  await requireAdmin(db, actorId);
  const loginId = input.loginId.trim().toLowerCase();
  if (!LOGIN_ID.test(loginId)) throw new ExpenseError("User ID: 3 to 30 letters, numbers or underscores.");
  if (await db.userProfile.findUnique({ where: { loginId }, select: { userId: true } })) throw new ExpenseError("That User ID is taken. Choose another.", "CONFLICT");
  const email = input.email?.trim().toLowerCase() || loginEmail(loginId);
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ExpenseError("Enter a valid email, or leave it empty.");
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) throw new ExpenseError("That email is already used by another account.", "CONFLICT");
  const data = await details(db, input);

  const id = await auth.create(email, input.password, data.fullName);
  try {
    await ensureUserSetup(db, { id, email, name: data.fullName });
    await db.userProfile.update({ where: { userId: id }, data: { ...data, loginId } });
  } catch (error) {
    // Don't leave a sign-in account without its records.
    await auth.remove(id).catch(() => undefined);
    await db.user.deleteMany({ where: { id } }).catch(() => undefined);
    throw error;
  }
  return id;
}

export async function updateUser(db: PrismaClient, actorId: string, userId: string, input: UserDetails) {
  const p = await target(db, actorId, userId);
  if (input.role !== "ADMIN") await keepAnAdmin(db, actorId, userId, p);
  await db.userProfile.update({ where: { userId }, data: await details(db, input) });
}

export async function setRole(db: PrismaClient, actorId: string, userId: string, role: Plan) {
  const p = await target(db, actorId, userId);
  if (role !== "ADMIN") await keepAnAdmin(db, actorId, userId, p);
  await db.userProfile.update({ where: { userId }, data: PLAN_INFO[role].free ? { role, allPages: true, paymentType: "NONE", monthlyPricePaise: 0, oneTimePaise: 0, pagesPerMonth: 0 } : { role } });
}

export async function setStatus(db: PrismaClient, actorId: string, userId: string, status: Status) {
  const p = await target(db, actorId, userId);
  if (status === "SUSPENDED") await keepAnAdmin(db, actorId, userId, p);
  await db.userProfile.update({ where: { userId }, data: { status, statusChangedAt: new Date() } });
}

export async function resetPassword(db: PrismaClient, actorId: string, userId: string, password: string, auth: AuthAdmin) {
  await target(db, actorId, userId);
  await auth.setPassword(userId, password);
}

/** Closes the account for good: the sign-in is removed and the user's records are marked deleted. */
export async function deleteUser(db: PrismaClient, actorId: string, userId: string, auth: AuthAdmin) {
  const p = await target(db, actorId, userId);
  await keepAnAdmin(db, actorId, userId, p);
  await auth.remove(userId);
  await db.user.update({ where: { id: userId }, data: { deletedAt: new Date() } });
  await db.userProfile.update({ where: { userId }, data: { status: "SUSPENDED", statusChangedAt: new Date(), loginId: null } });
}

// ───────────── Payments ─────────────

export async function recordPayment(db: PrismaClient, actorId: string, p: { userId: string; amountPaise: number; paidOn: string; forMonth: string | null; method: string | null; note: string | null }) {
  await target(db, actorId, p.userId);
  if (!Number.isInteger(p.amountPaise) || p.amountPaise <= 0) throw new ExpenseError("Enter the amount paid.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paidOn) || p.paidOn > istDateOf(new Date())) throw new ExpenseError("Pick the date it was paid (not a future date).");
  if (p.forMonth && !monthBounds(p.forMonth)) throw new ExpenseError("Pick the month it pays for.");
  await db.userPayment.create({
    data: { userId: p.userId, amountPaise: p.amountPaise, paidOn: dateOnly(p.paidOn), forMonth: p.forMonth, method: p.method?.trim().slice(0, 40) || null, note: p.note?.trim().slice(0, 200) || null, recordedById: actorId },
  });
}

export async function deletePayment(db: PrismaClient, actorId: string, paymentId: string) {
  await requireAdmin(db, actorId);
  await db.userPayment.deleteMany({ where: { id: paymentId } });
}

export async function listPayments(db: PrismaClient, actorId: string, opts: { month?: string; userId?: string; take?: number } = {}): Promise<PaymentRow[]> {
  await requireAdmin(db, actorId);
  const rows = await db.userPayment.findMany({
    where: { ...(opts.month ? forMonthWhere(opts.month) : {}), ...(opts.userId ? { userId: opts.userId } : {}) },
    orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
    take: opts.take ?? 20,
    select: { id: true, userId: true, amountPaise: true, paidOn: true, forMonth: true, method: true, note: true, user: { select: { email: true, profile: { select: { fullName: true, loginId: true, role: true } } } } },
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.user.profile?.fullName || r.user.profile?.loginId || r.user.email,
    role: asPlan(r.user.profile?.role),
    amountPaise: r.amountPaise,
    paidOn: r.paidOn.toISOString().slice(0, 10),
    forMonth: r.forMonth,
    method: r.method,
    note: r.note,
  }));
}

export function summarize(users: ManagedUser[], month: string, collectedPaise: number): PaymentSummary {
  const open = users.filter((u) => u.status === "ACTIVE");
  return {
    month,
    totalUsers: users.length,
    freeUsers: users.filter((u) => u.payment === "FREE").length,
    payingUsers: open.filter((u) => u.payment === "PAID" || u.payment === "PENDING").length,
    pendingUsers: open.filter((u) => u.payment === "PENDING").length,
    expectedPaise: open.filter((u) => u.paymentType === "MONTHLY" && !PLAN_INFO[u.role].free).reduce((s, u) => s + u.monthlyPaise, 0),
    collectedPaise,
  };
}

export async function paymentSummary(db: PrismaClient, actorId: string, month = thisMonth()): Promise<PaymentSummary> {
  const users = await listUsers(db, actorId, month);
  const collected = await db.userPayment.aggregate({ where: forMonthWhere(month), _sum: { amountPaise: true } });
  return summarize(users, month, collected._sum.amountPaise ?? 0);
}

// ───────────── Plan tiers ─────────────

export async function listTiers(db: PrismaClient): Promise<Tier[]> {
  const rows = await db.planTier.findMany({ where: { deletedAt: null }, orderBy: [{ pricePaise: "asc" }, { sortOrder: "asc" }], select: { id: true, name: true, pricePaise: true, pages: true, sortOrder: true } });
  return rows;
}

export async function saveTier(db: PrismaClient, actorId: string, t: { id?: string | null; name: string; pricePaise: number; pages: string[] }) {
  await requireAdmin(db, actorId);
  const name = t.name.trim();
  if (name.length < 2 || name.length > 40) throw new ExpenseError("Name the plan tier (2 to 40 letters).");
  if (!Number.isInteger(t.pricePaise) || t.pricePaise <= 0) throw new ExpenseError("Enter the monthly price.");
  const pages = cleanPages(t.pages);
  if (pages.length === 0) throw new ExpenseError("Choose the pages in this tier.");
  const data = { name, pricePaise: t.pricePaise, pages };
  if (t.id) {
    const found = await db.planTier.findFirst({ where: { id: t.id, deletedAt: null }, select: { id: true } });
    if (!found) throw new ExpenseError("That plan tier no longer exists.", "NOT_FOUND");
    await db.planTier.update({ where: { id: t.id }, data });
    // Users on this tier get its new pages.
    await db.userProfile.updateMany({ where: { planTierId: t.id, allPages: false }, data: { pageAccess: pages } });
  } else {
    await db.planTier.create({ data });
  }
}

export async function deleteTier(db: PrismaClient, actorId: string, id: string) {
  await requireAdmin(db, actorId);
  await db.planTier.updateMany({ where: { id }, data: { deletedAt: new Date() } });
  await db.userProfile.updateMany({ where: { planTierId: id }, data: { planTierId: null } });
}

// ───────────── Upgrades ─────────────

export interface MyPlan {
  role: Plan;
  tierId: string | null;
  tierName: string | null;
  allPages: boolean;
  pages: string[];
  paymentType: PaymentType;
  monthlyPaise: number;
  oneTimePaise: number;
  payment: PaymentState;
  pendingTierId: string | null;
  tiers: Tier[];
}

export async function myPlan(db: PrismaClient, userId: string): Promise<MyPlan> {
  const month = thisMonth();
  const [p, tiers, monthPaid, allPaid, pending] = await Promise.all([
    db.userProfile.findUnique({ where: { userId }, select: { role: true, allPages: true, pageAccess: true, planTierId: true, planTier: { select: { name: true } }, paymentType: true, monthlyPricePaise: true, oneTimePaise: true } }),
    listTiers(db),
    db.userPayment.aggregate({ where: { userId, ...forMonthWhere(month) }, _sum: { amountPaise: true } }),
    db.userPayment.aggregate({ where: { userId }, _sum: { amountPaise: true } }),
    db.upgradeRequest.findFirst({ where: { userId, status: "PENDING" }, select: { tierId: true } }),
  ]);
  const role = asPlan(p?.role);
  const base = { plan: role, paymentType: asPaymentType(p?.paymentType), monthlyPaise: p?.monthlyPricePaise ?? 0, oneTimePaise: p?.oneTimePaise ?? 0, paidThisMonthPaise: monthPaid._sum.amountPaise ?? 0, paidTotalPaise: allPaid._sum.amountPaise ?? 0 };
  return {
    role,
    tierId: p?.planTierId ?? null,
    tierName: p?.planTier?.name ?? null,
    allPages: PLAN_INFO[role].free || (p?.allPages ?? true),
    pages: p?.pageAccess ?? [],
    paymentType: base.paymentType,
    monthlyPaise: base.monthlyPaise,
    oneTimePaise: base.oneTimePaise,
    payment: paymentState(base),
    pendingTierId: pending?.tierId ?? null,
    tiers,
  };
}

export async function requestUpgrade(db: PrismaClient, userId: string, tierId: string, note: string | null) {
  const tier = await db.planTier.findFirst({ where: { id: tierId, deletedAt: null }, select: { id: true } });
  if (!tier) throw new ExpenseError("That plan tier no longer exists.", "NOT_FOUND");
  await db.upgradeRequest.updateMany({ where: { userId, status: "PENDING" }, data: { status: "DECLINED", decidedAt: new Date(), note: "Replaced by a newer request" } });
  await db.upgradeRequest.create({ data: { userId, tierId, note: note?.trim().slice(0, 200) || null } });
}

export async function cancelUpgrade(db: PrismaClient, userId: string) {
  await db.upgradeRequest.updateMany({ where: { userId, status: "PENDING" }, data: { status: "DECLINED", decidedAt: new Date(), note: "Cancelled by the user" } });
}

export async function listUpgradeRequests(db: PrismaClient, actorId: string): Promise<UpgradeRow[]> {
  await requireAdmin(db, actorId);
  const rows = await db.upgradeRequest.findMany({
    where: { status: "PENDING", user: { deletedAt: null } },
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, note: true, createdAt: true, tier: { select: { id: true, name: true, pricePaise: true } }, user: { select: { email: true, profile: { select: { fullName: true, loginId: true, role: true, planTier: { select: { name: true } } } } } } },
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.user.profile?.fullName || r.user.profile?.loginId || r.user.email,
    currentPlan: asPlan(r.user.profile?.role),
    currentTier: r.user.profile?.planTier?.name ?? null,
    tierId: r.tier.id,
    tierName: r.tier.name,
    tierPricePaise: r.tier.pricePaise,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Approving moves the user to the tier: its pages and its monthly price (as a Special Guest). */
export async function decideUpgrade(db: PrismaClient, actorId: string, requestId: string, approve: boolean) {
  await requireAdmin(db, actorId);
  const r = await db.upgradeRequest.findFirst({ where: { id: requestId, status: "PENDING" }, select: { userId: true, tier: { select: { id: true, pricePaise: true, pages: true, deletedAt: true } } } });
  if (!r) throw new ExpenseError("That request was already handled.", "NOT_FOUND");
  if (approve) {
    if (r.tier.deletedAt) throw new ExpenseError("That plan tier no longer exists.");
    const role = asPlan((await db.userProfile.findUnique({ where: { userId: r.userId }, select: { role: true } }))?.role);
    await db.userProfile.update({
      where: { userId: r.userId },
      data: { role: PLAN_INFO[role].free ? role : "SPECIAL_GUEST", planTierId: r.tier.id, allPages: false, pageAccess: r.tier.pages, paymentType: "MONTHLY", monthlyPricePaise: r.tier.pricePaise, pagesPerMonth: r.tier.pages.length },
    });
  }
  await db.upgradeRequest.update({ where: { id: requestId }, data: { status: approve ? "APPROVED" : "DECLINED", decidedAt: new Date() } });
}

/** The email to sign in with for a User ID (login accepts either). */
export async function emailForLogin(db: PrismaClient, loginId: string): Promise<string | null> {
  const p = await db.userProfile.findUnique({ where: { loginId: loginId.trim().toLowerCase() }, select: { user: { select: { email: true, deletedAt: true } } } });
  return p && !p.user.deletedAt ? p.user.email : null;
}
