"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { RateLimiter } from "@/lib/security/rate-limit";
import { ExpenseError } from "@/features/expenses/server/service";
import { diaryInputSchema, lockChangeSchema, newDiarySchema, pageInputSchema, type DiaryBook, type DiaryPageRow } from "./model";
import { changeLock, createDiary, deleteDiary, listDiaries, openDiary, savePage, updateDiary } from "./server/service";

const PATHS = ["/diary"];
const id = z.uuid();
const pw = z.string().max(100).nullable();
/** Password tries are slowed down: a few a minute per person. */
const tries = new RateLimiter(10, 60_000);
type Shelf = Promise<LifeResult<{ diaries: DiaryBook[] }>>;

export async function createDiaryAction(raw: unknown): Promise<LifeResult<{ diaries: DiaryBook[]; createdId: string }>> {
  return runLife("diary create", PATHS, async (ctx) => {
    const v = parseOr(newDiarySchema, raw, "Check the diary.");
    const d = await createDiary(ctx.db, ctx.user.id, v);
    return { diaries: await listDiaries(ctx.db, ctx.user.id), createdId: d.id };
  });
}

export async function updateDiaryAction(raw: unknown): Shelf {
  return runLife("diary update", PATHS, async (ctx) => {
    const v = parseOr(diaryInputSchema.extend({ diaryId: id, password: pw }), raw, "Check the diary.");
    await updateDiary(ctx.db, ctx.user.id, v.diaryId, v.password, v);
    return { diaries: await listDiaries(ctx.db, ctx.user.id) };
  });
}

export async function changeLockAction(raw: unknown): Shelf {
  return runLife("diary lock", PATHS, async (ctx) => {
    if (!tries.check(ctx.user.id).allowed) throw new ExpenseError("Too many tries. Wait a minute.");
    const v = parseOr(lockChangeSchema, raw, "Check the password.");
    await changeLock(ctx.db, ctx.user.id, v.diaryId, v.current, v.next);
    return { diaries: await listDiaries(ctx.db, ctx.user.id) };
  });
}

export async function deleteDiaryAction(raw: unknown): Shelf {
  return runLife("diary delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ diaryId: id, password: pw }), raw);
    await deleteDiary(ctx.db, ctx.user.id, v.diaryId, v.password);
    return { diaries: await listDiaries(ctx.db, ctx.user.id) };
  });
}

/** Opens a diary: its pages, when the password is right (or it has none). */
export async function openDiaryAction(raw: unknown): Promise<LifeResult<{ pages: DiaryPageRow[] }>> {
  return runLife("diary open", [], async (ctx) => {
    if (!tries.check(ctx.user.id).allowed) throw new ExpenseError("Too many tries. Wait a minute.");
    const v = parseOr(z.object({ diaryId: id, password: pw }), raw);
    return { pages: await openDiary(ctx.db, ctx.user.id, v.diaryId, v.password) };
  });
}

export async function savePageAction(raw: unknown): Promise<LifeResult<{ page: DiaryPageRow }>> {
  return runLife("diary page", [], async (ctx) => {
    const v = parseOr(pageInputSchema, raw, "Check the page.");
    return { page: await savePage(ctx.db, ctx.user.id, v) };
  });
}
