import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { blockedPages, canOpen, paymentState, suggestedMonthly } from "@/features/users/plans";
import {
  createUser,
  decideUpgrade,
  deleteUser,
  emailForLogin,
  getPageAccess,
  listPayments,
  listTiers,
  listUpgradeRequests,
  listUsers,
  myPlan,
  paymentSummary,
  recordPayment,
  requestUpgrade,
  saveTier,
  setRole,
  updateUser,
  type AuthAdmin,
  type UserDetails,
} from "@/features/users/server/admin";
import { setSampleStarterData } from "@/lib/starter-data";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com", name: "Owner" };
const GUEST_ID = "33333333-3333-4333-8333-333333333333";

/** A stand-in for Supabase's sign-in accounts. */
const made: Record<string, { email: string; password: string }> = {};
const auth: AuthAdmin = {
  async create(email, password) {
    made[GUEST_ID] = { email, password };
    return GUEST_ID;
  },
  async setPassword(id, password) {
    made[id]!.password = password;
  },
  async remove(id) {
    delete made[id];
  },
};

const details = (over: Partial<UserDetails> = {}): UserDetails => ({
  name: "Priya Raman",
  phone: "98765 43210",
  role: "USER",
  allPages: false,
  pages: ["/food", "/sleep"],
  tierId: null,
  paymentType: "MONTHLY",
  monthlyPaise: 60_000,
  pagesPerMonth: 2,
  oneTimePaise: 0,
  ...over,
});

let database: TestDatabase;
let db: TestDatabase["prisma"];

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  setSampleStarterData(false);
  await ensureUserSetup(db, OWNER);
}, 90_000);
afterAll(async () => {
  setSampleStarterData(true);
  await database?.close();
});

describe("plan rules", () => {
  it("opens every page for Admin and VIP, only chosen pages (and sub-pages) for others", () => {
    expect(canOpen({ plan: "VIP", allPages: false, pages: [] }, "/food")).toBe(true);
    const guest = { plan: "SPECIAL_GUEST" as const, allPages: false, pages: ["/food"] };
    expect(canOpen(guest, "/food")).toBe(true);
    expect(canOpen(guest, "/sleep")).toBe(false);
    expect(canOpen(guest, "/user")).toBe(true);
    expect(canOpen(guest, "/user/add")).toBe(true);
    expect(blockedPages(guest)).toContain("/sleep");
    expect(blockedPages(guest)).not.toContain("/food");
  });
  it("prices a Special Guest at ₹250 a month and a User at ₹300 a page", () => {
    expect(suggestedMonthly("SPECIAL_GUEST", 5)).toBe(25_000);
    expect(suggestedMonthly("USER", 3)).toBe(90_000);
    expect(suggestedMonthly("VIP", 9)).toBe(0);
  });
  it("marks a monthly plan pending until this month is paid", () => {
    const base = { plan: "USER" as const, paymentType: "MONTHLY" as const, monthlyPaise: 30_000, oneTimePaise: 0, paidTotalPaise: 0 };
    expect(paymentState({ ...base, paidThisMonthPaise: 0 })).toBe("PENDING");
    expect(paymentState({ ...base, paidThisMonthPaise: 30_000 })).toBe("PAID");
    expect(paymentState({ ...base, plan: "ADMIN", paidThisMonthPaise: 0 })).toBe("FREE");
  });
});

describe("adding and managing users", () => {
  it("creates a user with a User ID, their pages and price, signing in by that ID", async () => {
    const id = await createUser(db, OWNER.id, { ...details(), loginId: "Priya_R", email: null, password: "Str0ng!pass" }, auth);
    expect(id).toBe(GUEST_ID);
    expect(made[GUEST_ID]!.email).toBe("priya_r@users.rikashhub.invalid");
    expect(await emailForLogin(db, "PRIYA_R")).toBe("priya_r@users.rikashhub.invalid");
    const access = await getPageAccess(db, GUEST_ID);
    expect(access).toMatchObject({ plan: "USER", allPages: false, pages: ["/food", "/sleep"] });
    const u = (await listUsers(db, OWNER.id)).find((x) => x.id === GUEST_ID)!;
    expect(u).toMatchObject({ loginId: "priya_r", phone: "9876543210", hasEmail: false, monthlyPaise: 60_000, payment: "PENDING" });
  });
  it("refuses a taken User ID, a bad phone and a non-admin", async () => {
    await expect(createUser(db, OWNER.id, { ...details(), loginId: "priya_r", email: null, password: "Str0ng!pass" }, auth)).rejects.toThrow(/taken/);
    await expect(updateUser(db, OWNER.id, GUEST_ID, details({ phone: "12345" }))).rejects.toThrow(/mobile/);
    await expect(listUsers(db, GUEST_ID)).rejects.toThrow(/Only an admin/);
  });
  it("records payments and sums the month", async () => {
    const month = new Date().toISOString().slice(0, 7);
    await recordPayment(db, OWNER.id, { userId: GUEST_ID, amountPaise: 60_000, paidOn: `${month}-01`, forMonth: month, method: "UPI", note: null });
    const u = (await listUsers(db, OWNER.id)).find((x) => x.id === GUEST_ID)!;
    expect(u.payment).toBe("PAID");
    const s = await paymentSummary(db, OWNER.id, month);
    expect(s).toMatchObject({ totalUsers: 2, freeUsers: 1, payingUsers: 1, pendingUsers: 0, expectedPaise: 60_000, collectedPaise: 60_000 });
    expect((await listPayments(db, OWNER.id)).map((p) => [p.userName, p.amountPaise])).toEqual([["Priya Raman", 60_000]]);
  });
  it("moves a user to a tier when the admin approves their upgrade", async () => {
    await saveTier(db, OWNER.id, { name: "Plus", pricePaise: 25_000, pages: ["/food", "/sleep", "/habits"] });
    const [tier] = await listTiers(db);
    expect((await myPlan(db, GUEST_ID)).tiers.map((t) => t.name)).toEqual(["Plus"]);
    await requestUpgrade(db, GUEST_ID, tier!.id, null);
    expect((await myPlan(db, GUEST_ID)).pendingTierId).toBe(tier!.id);
    const [req] = await listUpgradeRequests(db, OWNER.id);
    await decideUpgrade(db, OWNER.id, req!.id, true);
    expect(await getPageAccess(db, GUEST_ID)).toMatchObject({ plan: "SPECIAL_GUEST", pages: ["/food", "/sleep", "/habits"] });
    const plan = await myPlan(db, GUEST_ID);
    expect(plan).toMatchObject({ tierName: "Plus", monthlyPaise: 25_000, pendingTierId: null });
  });
  it("gives a VIP every page with no charges", async () => {
    await setRole(db, OWNER.id, GUEST_ID, "VIP");
    expect(await getPageAccess(db, GUEST_ID)).toMatchObject({ plan: "VIP", allPages: true });
    expect((await listUsers(db, OWNER.id)).find((x) => x.id === GUEST_ID)!.payment).toBe("FREE");
  });
  it("deletes a user: sign-in removed, gone from the list, User ID freed", async () => {
    await deleteUser(db, OWNER.id, GUEST_ID, auth);
    expect(made[GUEST_ID]).toBeUndefined();
    expect((await listUsers(db, OWNER.id)).map((u) => u.id)).toEqual([OWNER.id]);
    expect(await emailForLogin(db, "priya_r")).toBeNull();
  });
});
