"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { noteInputSchema, type NoteGroupRow, type NoteRow } from "./model";
import { deleteGroup, deleteNote, groupNotes, listGroups, renameGroup, saveNote } from "./server/service";

const PATHS = ["/notes"];
const id = z.uuid();

export async function saveNoteAction(raw: unknown): Promise<LifeResult<{ groups: NoteGroupRow[]; saved: { id: string; groupId: string } }>> {
  return runLife("notes save", PATHS, async (ctx) => {
    const v = parseOr(noteInputSchema, raw, "Check the note.");
    const saved = await saveNote(ctx.db, ctx.user.id, v);
    return { groups: await listGroups(ctx.db, ctx.user.id), saved };
  });
}

export async function groupNotesAction(raw: unknown): Promise<LifeResult<{ notes: NoteRow[] }>> {
  return runLife("notes open", [], async (ctx) => ({ notes: await groupNotes(ctx.db, ctx.user.id, parseOr(z.object({ groupId: id }), raw).groupId) }));
}

export async function deleteNoteAction(raw: unknown): Promise<LifeResult<{ groups: NoteGroupRow[] }>> {
  return runLife("notes delete", PATHS, async (ctx) => {
    await deleteNote(ctx.db, ctx.user.id, parseOr(z.object({ noteId: id }), raw).noteId);
    return { groups: await listGroups(ctx.db, ctx.user.id) };
  });
}

export async function renameGroupAction(raw: unknown): Promise<LifeResult<{ groups: NoteGroupRow[] }>> {
  return runLife("notes rename", PATHS, async (ctx) => {
    const v = parseOr(z.object({ groupId: id, title: z.string().trim().min(1, "Type a title.").max(80) }), raw);
    await renameGroup(ctx.db, ctx.user.id, v.groupId, v.title);
    return { groups: await listGroups(ctx.db, ctx.user.id) };
  });
}

export async function deleteGroupAction(raw: unknown): Promise<LifeResult<{ groups: NoteGroupRow[] }>> {
  return runLife("notes delete title", PATHS, async (ctx) => {
    await deleteGroup(ctx.db, ctx.user.id, parseOr(z.object({ groupId: id }), raw).groupId);
    return { groups: await listGroups(ctx.db, ctx.user.id) };
  });
}
