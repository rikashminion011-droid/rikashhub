import { z } from "zod";

/** My Personal Diary: diaries are books on a shelf; each has numbered, dated pages. A diary can be locked with its own password. */

export const DIARY_COLORS = ["#7c3aed", "#b91c1c", "#0f766e", "#1d4ed8", "#a16207", "#be185d", "#334155", "#15803d"] as const;
export const MAX_PAGE_LENGTH = 20_000;

export interface DiaryBook {
  id: string;
  name: string;
  color: string;
  locked: boolean;
  pageCount: number;
  /** The date of the newest page. */
  lastDate: string | null;
}

export interface DiaryPageRow {
  id: string;
  pageNumber: number;
  date: string;
  content: string;
}

const password = z.string().min(4, "Use at least 4 characters.").max(100);
export const diaryInputSchema = z.object({
  name: z.string().trim().min(1, "Name the diary.").max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export const newDiarySchema = diaryInputSchema.extend({ password: password.nullable() });
/** Change the lock: the current password (when locked) and the new one (null removes the lock). */
export const lockChangeSchema = z.object({ diaryId: z.uuid(), current: z.string().max(100).nullable(), next: password.nullable() });
export const pageInputSchema = z.object({
  diaryId: z.uuid(),
  password: z.string().max(100).nullable(),
  pageNumber: z.number().int().min(1).max(100_000),
  date: z.iso.date(),
  content: z.string().max(MAX_PAGE_LENGTH, "This page is full. Turn to a new page."),
});

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** What the top right of a page says: "14 December 2026 · Monday". */
export const pageDateLabel = (date: string) => `${+date.slice(8, 10)} ${MONTH[+date.slice(5, 7) - 1]} ${date.slice(0, 4)} · ${WEEKDAY[new Date(`${date}T00:00:00Z`).getUTCDay()]}`;
