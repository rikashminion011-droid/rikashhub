import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listPortals } from "@/features/credit-portal/server/service";
import { ensureUserSetup, getExpenseFormData } from "@/features/expenses/server/service";
import { listPlatforms } from "@/features/shopping/server/service";
import { getAccess, listUsers, setRole, setStatus } from "@/features/users/server/admin";
import { setSampleStarterData } from "@/lib/starter-data";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com", name: "Owner" };
const NEW = { id: "22222222-2222-4222-8222-222222222222", email: "new@example.com", name: null };

let database: TestDatabase;
let db: TestDatabase["prisma"];

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  setSampleStarterData(false); // as in the app
  await ensureUserSetup(db, OWNER);
  await new Promise((r) => setTimeout(r, 5)); // joined later
  await ensureUserSetup(db, NEW);
}, 90_000);
afterAll(async () => {
  setSampleStarterData(true);
  await database?.close();
});

describe("a new account", () => {
  it("starts empty: no banks, people, portals or platforms of anyone else", async () => {
    const data = await getExpenseFormData(db, NEW.id);
    expect(data.methods).toEqual([]);
    expect(data.parties).toEqual([]);
    expect(await listPortals(db, NEW.id)).toEqual([]);
    expect(await listPlatforms(db, NEW.id)).toEqual([]);
  });
});

describe("roles and suspension", () => {
  it("makes the first user the admin and everyone after a User", async () => {
    expect(await getAccess(db, OWNER.id)).toEqual({ role: "ADMIN", status: "ACTIVE" });
    expect(await getAccess(db, NEW.id)).toEqual({ role: "USER", status: "ACTIVE" });
  });
  it("lets only the admin list and manage users, and never leaves the app without an admin", async () => {
    await expect(listUsers(db, NEW.id)).rejects.toThrow(/Only an admin/);
    await expect(setStatus(db, NEW.id, OWNER.id, "SUSPENDED")).rejects.toThrow(/Only an admin/);
    await expect(setRole(db, OWNER.id, OWNER.id, "USER")).rejects.toThrow(/only admin/);
    await expect(setStatus(db, OWNER.id, OWNER.id, "SUSPENDED")).rejects.toThrow(/only admin/);
    const users = await listUsers(db, OWNER.id);
    expect(users.map((u) => [u.email, u.role, u.status])).toEqual([
      ["owner@example.com", "ADMIN", "ACTIVE"],
      ["new@example.com", "USER", "ACTIVE"],
    ]);
  });
  it("changes a role and suspends and opens an account", async () => {
    await setRole(db, OWNER.id, NEW.id, "VIP");
    await setStatus(db, OWNER.id, NEW.id, "SUSPENDED");
    expect(await getAccess(db, NEW.id)).toEqual({ role: "VIP", status: "SUSPENDED" });
    await setStatus(db, OWNER.id, NEW.id, "ACTIVE");
    expect((await getAccess(db, NEW.id)).status).toBe("ACTIVE");
  });
  it("refuses a role or status the database does not know", async () => {
    await expect(db.userProfile.update({ where: { userId: NEW.id }, data: { role: "ROOT" } })).rejects.toThrow();
  });
});
