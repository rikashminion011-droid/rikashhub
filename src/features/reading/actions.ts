"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { istDateOf } from "@/features/quick-pay/datetime";
import { MODES, PAGES_PER_ROW, ruleSchema, type JournalEntry, type Mark, type ReadingSettings, type Word } from "./model";
import { lookUp, type Meaning } from "./server/lookup";
import { addMark, addPages, addRead, changeRead, deleteBook, finishBook, listRead, nextReading, openPage, remindReading, removeRead, saveReadingSettings, setRule, startBook, tick, type OpenPage, type Tick } from "./server/service";
import { conversation, converse, type Conversation, type Reply } from "./server/companion";

const id = z.uuid();
const page = z.number().int().min(0).max(6000);
const SHELF = ["/reading", "/reading/continue", "/reading/companion", "/reading/analytics"];

// ───────────────────────── Books ─────────────────────────

export async function startBookAction(raw: unknown): Promise<LifeResult<{ id: string }>> {
  return runLife("reading import", [], async ({ db, user }) => ({ id: await startBook(db, user.id, parseOr(z.object({}).loose(), raw)) }));
}
export async function addPagesAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading pages", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, from: page, pages: z.array(z.object({ t: z.string().max(20_000), c: z.number().int().min(0) })).min(1).max(PAGES_PER_ROW * 20) }), raw);
    await addPages(db, user.id, v.bookId, v.from, v.pages);
    return {};
  });
}
export async function finishBookAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading import end", SHELF, async ({ db, user }) => {
    await finishBook(db, user.id, parseOr(z.object({ bookId: id }), raw).bookId);
    return {};
  });
}
export async function renameBookAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading rename", SHELF, async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, title: z.string(), author: z.string() }), raw);
    await changeRead(db, user.id, "read-book", v.bookId, { title: v.title, author: v.author });
    return {};
  });
}
export async function deleteBookAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading delete", [...SHELF, "/reminders"], async ({ db, user }) => {
    await deleteBook(db, user.id, parseOr(z.object({ bookId: id }), raw).bookId);
    return {};
  });
}

// ───────────────────────── Reading ─────────────────────────

export async function openPageAction(raw: unknown): Promise<LifeResult<{ open: OpenPage }>> {
  return runLife("reading page", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, page: page.nullable() }), raw);
    return { open: await openPage(db, user.id, v.bookId, v.page) };
  });
}
export async function setRuleAction(raw: unknown): Promise<LifeResult<{ open: OpenPage }>> {
  return runLife("reading rule", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, rule: ruleSchema }), raw);
    return { open: await setRule(db, user.id, v.bookId, v.rule) };
  });
}
export async function tickAction(raw: unknown): Promise<LifeResult<{ tick: Tick }>> {
  return runLife("reading time", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, page, seconds: z.number().min(0).max(3600), atEnd: z.boolean() }), raw);
    return { tick: await tick(db, user.id, v) };
  });
}
export async function addMarkAction(raw: unknown): Promise<LifeResult<{ mark: Mark }>> {
  return runLife("reading mark", ["/reading/continue"], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, mark: z.unknown() }), raw);
    return { mark: await addMark(db, user.id, v.bookId, v.mark) };
  });
}
export async function removeMarkAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading mark delete", ["/reading/continue"], async ({ db, user }) => {
    await removeRead(db, user.id, "read-mark", parseOr(z.object({ id }), raw).id);
    return {};
  });
}
export async function remindReadingAction(raw: unknown): Promise<LifeResult<{ next: { at: string; daily: boolean } | null }>> {
  return runLife("reading reminder", ["/reminders", "/calendar", "/reading/continue"], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, at: z.iso.datetime(), daily: z.boolean() }), raw, "Choose a day and a time.");
    await remindReading(db, user.id, v.bookId, new Date(v.at), v.daily);
    return { next: await nextReading(db, user.id, v.bookId) };
  });
}
export async function saveReadingSettingsAction(raw: unknown): Promise<LifeResult<{ settings: ReadingSettings }>> {
  return runLife("reading settings", ["/reading/settings"], async ({ db, user }) => ({ settings: await saveReadingSettings(db, user.id, parseOr(z.object({}).loose(), raw)) }));
}

// ───────────────────────── Companion ─────────────────────────

export async function talkAction(raw: unknown): Promise<LifeResult<Conversation>> {
  return runLife("reading talk", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, mode: z.enum(MODES) }), raw);
    return conversation(db, user.id, v.bookId, v.mode);
  });
}
export async function sayAction(raw: unknown): Promise<LifeResult<Reply>> {
  return runLife("reading say", [], async ({ db, user }) => {
    const v = parseOr(z.object({ bookId: id, text: z.string().trim().min(1, "Write something first.").max(4000), mode: z.enum(MODES) }), raw);
    return converse(db, user.id, v.bookId, v.text, v.mode);
  });
}
export async function clearTalkAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading talk clear", [], async ({ db, user }) => {
    const { bookId } = parseOr(z.object({ bookId: id }), raw);
    await db.hubItem.updateMany({ where: { userId: user.id, kind: "read-talk", parentId: bookId }, data: { deletedAt: new Date() } });
    return {};
  });
}

// ───────────────────────── Words and journal ─────────────────────────

export async function lookUpAction(raw: unknown): Promise<LifeResult<{ meaning: Meaning }>> {
  return runLife("reading look up", [], async () => ({ meaning: await lookUp(parseOr(z.object({ text: z.string().max(3000) }), raw).text) }));
}
export async function saveWordAction(raw: unknown): Promise<LifeResult<{ word: Word }>> {
  return runLife("reading word", ["/reading/vocabulary", "/reading/analytics"], async ({ db, user }) => {
    const v = parseOr(z.object({ word: z.object({ word: z.string() }).loose() }), raw);
    const old = (await listRead(db, user.id, "read-word")).find((w) => w.data.word.toLowerCase() === v.word.word.trim().toLowerCase());
    return { word: old ?? (await addRead(db, user.id, "read-word", v.word)) };
  });
}
export async function knowWordAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading word known", ["/reading/vocabulary"], async ({ db, user }) => {
    const v = parseOr(z.object({ id, known: z.boolean() }), raw);
    await changeRead(db, user.id, "read-word", v.id, { known: v.known });
    return {};
  });
}
export async function removeWordAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading word delete", ["/reading/vocabulary", "/reading/analytics"], async ({ db, user }) => {
    await removeRead(db, user.id, "read-word", parseOr(z.object({ id }), raw).id);
    return {};
  });
}
export async function saveJournalAction(raw: unknown): Promise<LifeResult<{ entry: JournalEntry | null }>> {
  return runLife("reading journal", ["/reading/journal"], async ({ db, user }) => {
    const v = parseOr(z.object({ id: id.nullable().default(null), entry: z.object({}).loose() }), raw);
    if (!v.id) return { entry: await addRead(db, user.id, "read-journal", { ...v.entry, date: istDateOf(new Date()) }) };
    await changeRead(db, user.id, "read-journal", v.id, v.entry);
    return { entry: null };
  });
}
export async function removeJournalAction(raw: unknown): Promise<LifeResult> {
  return runLife("reading journal delete", ["/reading/journal"], async ({ db, user }) => {
    await removeRead(db, user.id, "read-journal", parseOr(z.object({ id }), raw).id);
    return {};
  });
}
