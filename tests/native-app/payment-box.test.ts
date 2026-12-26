import { randomUUID } from "node:crypto";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const signedIn = vi.hoisted(() => ({ user: null as { id: string; email: string; name: null } | null, db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/quick-pay/box", redirect: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ getPrisma: () => signedIn.db }));
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => signedIn.user, getCurrentUser: async () => signedIn.user }));

import PaymentBoxPage from "@/app/(phone)/quick-pay/box/page";

const open = async (type: string) => renderToString(await PaymentBoxPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ type }) }));

describe("the payment box of the phone widget", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await startTestDatabase();
    signedIn.db = t.prisma;
    signedIn.user = { id: randomUUID(), email: "b@test.dev", name: null };
    await ensureUserSetup(t.prisma, signedIn.user);
  }, 60_000);
  afterAll(() => t.close());

  it("has every option of Quick Entry, without the links that leave it", async () => {
    expect((await getQuickPayOptions(t.prisma, signedIn.user!.id)).banks.length).toBeGreaterThan(0);
    const page = await open("DEBIT");
    for (const part of ['id="qp-bank"', 'id="qp-amount"', 'id="qp-reason"', 'id="qp-category"', 'aria-label="Debt to"', 'aria-label="Split', "Self Transfer"]) expect(page).toContain(part);
    expect(page).not.toContain('aria-label="Related pages"');
  });

  it("opens as a Credit from the Credit button", async () => {
    const page = await open("CREDIT");
    expect(page).toContain('aria-label="Credited By"');
    expect(page).not.toContain('aria-label="Debt to"');
  });
});
