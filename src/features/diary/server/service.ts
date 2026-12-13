import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import type { DiaryBook, DiaryPageRow } from "../model";

/** A password is kept only as "salt:hash" (scrypt, hex); it is never stored or sent back as typed. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const want = Buffer.from(hash, "hex");
  const got = scryptSync(password, Buffer.from(salt, "hex"), want.length);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function listDiaries(db: PrismaClient, userId: string): Promise<DiaryBook[]> {
  const rows = await db.diary.findMany({ where: { userId, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: { pages: { where: { deletedAt: null }, select: { date: true }, orderBy: { pageNumber: "desc" } } } });
  return rows.map((d) => ({ id: d.id, name: d.name, color: d.color, locked: d.passwordHash !== null, pageCount: d.pages.length, lastDate: d.pages[0] ? isoDate(d.pages[0].date) : null }));
}

/** The diary, if it is yours and the password is right (or it has none). A wrong password is refused. */
async function unlocked(db: PrismaClient, userId: string, id: string, password: string | null) {
  const d = await db.diary.findFirst({ where: { id, userId, deletedAt: null } });
  if (!d) throw new ExpenseError("That diary no longer exists.");
  if (d.passwordHash && (!password || !checkPassword(password, d.passwordHash))) throw new ExpenseError("That password is not right.");
  return d;
}

export async function createDiary(db: PrismaClient, userId: string, input: { name: string; color: string; password: string | null }) {
  const last = await db.diary.aggregate({ where: { userId, deletedAt: null }, _max: { position: true } });
  return db.diary.create({ data: { userId, name: input.name, color: input.color, passwordHash: input.password ? hashPassword(input.password) : null, position: (last._max.position ?? -1) + 1 }, select: { id: true } });
}

export async function updateDiary(db: PrismaClient, userId: string, id: string, password: string | null, input: { name: string; color: string }) {
  await unlocked(db, userId, id, password);
  await db.diary.update({ where: { id }, data: { name: input.name, color: input.color } });
}

export async function changeLock(db: PrismaClient, userId: string, id: string, current: string | null, next: string | null) {
  await unlocked(db, userId, id, current);
  await db.diary.update({ where: { id }, data: { passwordHash: next ? hashPassword(next) : null } });
}

export async function deleteDiary(db: PrismaClient, userId: string, id: string, password: string | null) {
  await unlocked(db, userId, id, password);
  const now = new Date();
  await db.$transaction([db.diaryPage.updateMany({ where: { userId, diaryId: id, deletedAt: null }, data: { deletedAt: now } }), db.diary.update({ where: { id }, data: { deletedAt: now } })]);
}

export async function openDiary(db: PrismaClient, userId: string, id: string, password: string | null): Promise<DiaryPageRow[]> {
  await unlocked(db, userId, id, password);
  const pages = await db.diaryPage.findMany({ where: { userId, diaryId: id, deletedAt: null }, orderBy: { pageNumber: "asc" } });
  return pages.map((p) => ({ id: p.id, pageNumber: p.pageNumber, date: isoDate(p.date), content: p.content }));
}

/** Writes a page (made the first time it is written on). */
export async function savePage(db: PrismaClient, userId: string, input: { diaryId: string; password: string | null; pageNumber: number; date: string; content: string }): Promise<DiaryPageRow> {
  await unlocked(db, userId, input.diaryId, input.password);
  const p = await db.diaryPage.upsert({
    where: { diaryId_pageNumber: { diaryId: input.diaryId, pageNumber: input.pageNumber } },
    create: { userId, diaryId: input.diaryId, pageNumber: input.pageNumber, date: dbDate(input.date), content: input.content },
    update: { date: dbDate(input.date), content: input.content, deletedAt: null },
  });
  return { id: p.id, pageNumber: p.pageNumber, date: isoDate(p.date), content: p.content };
}
