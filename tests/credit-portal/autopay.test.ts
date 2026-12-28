import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addPortal } from "@/features/credit-portal/server/service";
import { addAutopay, deleteAutopay, listAutopay, updateAutopay } from "@/features/credit-portal/server/autopay";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const U = { id: "88888888-8888-4888-8888-888888888881", email: "autopay@example.com", name: "Auto" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
let portal = "";

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, U);
  portal = await addPortal(db, U.id, "HDFC");
}, 180_000);
afterAll(async () => database?.close());

describe("autopay", () => {
  it("keeps My and Office autopay in separate lists, each with its own total", async () => {
    await addAutopay(db, U.id, { portalId: portal, owner: "MY", date: "2026-11-05", amountPaise: 150000 });
    await addAutopay(db, U.id, { portalId: portal, owner: "MY", date: "2026-11-02", amountPaise: 50050 });
    await addAutopay(db, U.id, { portalId: portal, owner: "OFFICE", date: "2026-11-10", amountPaise: 99900 });
    const data = await listAutopay(db, U.id, portal);
    expect(data.my.rows.map((r) => r.date)).toEqual(["2026-11-02", "2026-11-05"]);
    expect(data.my.totalPaise).toBe(200050);
    expect(data.office.totalPaise).toBe(99900);
  });

  it("keeps a reason, which can be changed later, and only by its owner", async () => {
    const id = await addAutopay(db, U.id, { portalId: portal, owner: "MY", date: "2026-11-20", amountPaise: 49900, reason: "  Netflix   plan " });
    const find = async () => (await listAutopay(db, U.id, portal)).my.rows.find((r) => r.id === id);
    expect((await find())?.reason).toBe("Netflix plan");
    expect((await listAutopay(db, U.id, portal)).my.rows[0]!.reason).toBe("");
    await updateAutopay(db, U.id, { id, date: "2026-11-21", amountPaise: 64900, reason: "Netflix" });
    expect(await find()).toEqual({ id, date: "2026-11-21", amountPaise: 64900, reason: "Netflix" });
    await expect(updateAutopay(db, "99999999-9999-4999-8999-999999999999", { id, date: "2026-11-21", amountPaise: 100 })).rejects.toThrow(/no longer exists/);
    await expect(updateAutopay(db, U.id, { id, date: "2026-11-21", amountPaise: 100, reason: "x".repeat(201) })).rejects.toThrow(/reason/);
    await deleteAutopay(db, U.id, id);
  });

  it("removes one and refuses bad input", async () => {
    const data = await listAutopay(db, U.id, portal);
    await deleteAutopay(db, U.id, data.office.rows[0]!.id);
    expect((await listAutopay(db, U.id, portal)).office.totalPaise).toBe(0);
    await expect(addAutopay(db, U.id, { portalId: portal, owner: "MY", date: "nope", amountPaise: 100 })).rejects.toThrow(/date/);
    await expect(addAutopay(db, U.id, { portalId: portal, owner: "MY", date: "2026-11-05", amountPaise: 0 })).rejects.toThrow(/above zero/);
  });
});
