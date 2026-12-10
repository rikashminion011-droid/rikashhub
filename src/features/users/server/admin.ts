import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";

/**
 * Users management for the admin: who uses the app, their role (Admin, VIP, User) and whether their account is open
 * (Active) or closed (Suspended). Only names, emails, IDs and dates are shown, never anyone's money or records.
 */

export const ROLES = ["ADMIN", "VIP", "USER"] as const;
export type Role = (typeof ROLES)[number];
export const STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export type Status = (typeof STATUSES)[number];

export interface Access {
  role: Role;
  status: Status;
}

export interface ManagedUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  status: Status;
  joinedAt: string;
  statusChangedAt: string | null;
}

const asRole = (r: string | null | undefined): Role => (ROLES.includes(r as Role) ? (r as Role) : "USER");
const asStatus = (s: string | null | undefined): Status => (s === "SUSPENDED" ? "SUSPENDED" : "ACTIVE");

export async function getAccess(db: PrismaClient, userId: string): Promise<Access> {
  const p = await db.userProfile.findUnique({ where: { userId }, select: { role: true, status: true } });
  return { role: asRole(p?.role), status: asStatus(p?.status) };
}

async function requireAdmin(db: PrismaClient, actorId: string) {
  if ((await getAccess(db, actorId)).role !== "ADMIN") throw new ExpenseError("Only an admin can manage users.");
}

export async function listUsers(db: PrismaClient, actorId: string): Promise<ManagedUser[]> {
  await requireAdmin(db, actorId);
  const rows = await db.user.findMany({
    where: { deletedAt: null },
    select: { id: true, email: true, createdAt: true, profile: { select: { fullName: true, role: true, status: true, statusChangedAt: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.profile?.fullName ?? null,
    role: asRole(u.profile?.role),
    status: asStatus(u.profile?.status),
    joinedAt: u.createdAt.toISOString(),
    statusChangedAt: u.profile?.statusChangedAt?.toISOString() ?? null,
  }));
}

async function target(db: PrismaClient, actorId: string, userId: string) {
  await requireAdmin(db, actorId);
  if (userId === actorId) throw new ExpenseError("You can't change your own account here; another admin can.");
  const p = await db.userProfile.findUnique({ where: { userId }, select: { role: true } });
  if (!p) throw new ExpenseError("That user no longer exists.", "NOT_FOUND");
  return p;
}

export async function setRole(db: PrismaClient, actorId: string, userId: string, role: Role) {
  await target(db, actorId, userId);
  await db.userProfile.update({ where: { userId }, data: { role } });
}

export async function setStatus(db: PrismaClient, actorId: string, userId: string, status: Status) {
  await target(db, actorId, userId);
  await db.userProfile.update({ where: { userId }, data: { status, statusChangedAt: new Date() } });
}
