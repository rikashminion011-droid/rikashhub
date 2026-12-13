import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { NOTE_COLORS, cleanNoteHtml, noteText, titleFromText, type NoteGroupRow, type NoteRow } from "../model";

export async function listGroups(db: PrismaClient, userId: string): Promise<NoteGroupRow[]> {
  const rows = await db.noteGroup.findMany({ where: { userId, deletedAt: null }, orderBy: { updatedAt: "desc" }, include: { notes: { where: { deletedAt: null }, orderBy: { updatedAt: "desc" }, select: { content: true } } } });
  return rows.filter((g) => g.notes.length > 0).map((g) => ({ id: g.id, title: g.title, color: g.color, count: g.notes.length, updatedAt: g.updatedAt.toISOString(), preview: noteText(g.notes[0]!.content).slice(0, 140) }));
}

export async function groupNotes(db: PrismaClient, userId: string, groupId: string): Promise<NoteRow[]> {
  const rows = await db.quickNote.findMany({ where: { userId, groupId, deletedAt: null, group: { deletedAt: null } }, orderBy: { createdAt: "asc" } });
  return rows.map((n) => ({ id: n.id, groupId: n.groupId, content: n.content, createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString() }));
}

/**
 * Saves a note. A new note goes under its title: a title used before adds the note to that group; a new title starts a group;
 * no title makes one from the note's first words. An edited note keeps its group (or moves when the title is changed).
 */
export async function saveNote(db: PrismaClient, userId: string, input: { noteId: string | null; title: string; content: string }): Promise<{ id: string; groupId: string }> {
  const content = cleanNoteHtml(input.content);
  const text = noteText(content);
  if (!text && !/data-checklist|<hr/.test(content)) throw new ExpenseError("Write something first.");
  const title = input.title.trim() || titleFromText(text, `Note · ${istDateOf(new Date())}`);
  const existing = await db.noteGroup.findFirst({ where: { userId, deletedAt: null, title: { equals: title, mode: "insensitive" } } });
  let groupId = existing?.id;
  if (!groupId) {
    const count = await db.noteGroup.count({ where: { userId } });
    groupId = (await db.noteGroup.create({ data: { userId, title, color: NOTE_COLORS[count % NOTE_COLORS.length]! }, select: { id: true } })).id;
  } else await db.noteGroup.update({ where: { id: groupId }, data: { updatedAt: new Date() } });
  if (input.noteId) {
    const note = await db.quickNote.findFirst({ where: { id: input.noteId, userId, deletedAt: null } });
    if (!note) throw new ExpenseError("That note no longer exists.");
    await db.quickNote.update({ where: { id: note.id }, data: { content, groupId } });
    return { id: note.id, groupId };
  }
  const n = await db.quickNote.create({ data: { userId, groupId, content }, select: { id: true } });
  return { id: n.id, groupId };
}

export async function deleteNote(db: PrismaClient, userId: string, id: string) {
  const n = await db.quickNote.findFirst({ where: { id, userId, deletedAt: null } });
  if (!n) throw new ExpenseError("That note no longer exists.");
  await db.quickNote.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function renameGroup(db: PrismaClient, userId: string, id: string, title: string) {
  const g = await db.noteGroup.findFirst({ where: { id, userId, deletedAt: null } });
  if (!g) throw new ExpenseError("That title no longer exists.");
  const clash = await db.noteGroup.findFirst({ where: { userId, deletedAt: null, NOT: { id }, title: { equals: title, mode: "insensitive" } }, select: { id: true } });
  if (clash) throw new ExpenseError("Another title already has that name.");
  await db.noteGroup.update({ where: { id }, data: { title } });
}

export async function deleteGroup(db: PrismaClient, userId: string, id: string) {
  const g = await db.noteGroup.findFirst({ where: { id, userId, deletedAt: null } });
  if (!g) throw new ExpenseError("That title no longer exists.");
  const now = new Date();
  await db.$transaction([db.quickNote.updateMany({ where: { userId, groupId: id, deletedAt: null }, data: { deletedAt: now } }), db.noteGroup.update({ where: { id }, data: { deletedAt: now } })]);
}
