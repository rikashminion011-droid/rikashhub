import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { FILE_TYPES, KINDS, MAX_FILE_BYTES, type HubKind, type HubRow } from "../model";

/** The newer pages' records (see model.ts): each is checked by its kind's schema when written and when read. */

const MISSING = "This needs a database update that has not been run yet.";
/** The table is not there before the database update: reading then finds nothing, and saving says why. */
export const isMissingTable = (e: unknown) => ["P2021", "P2022"].includes(String((e as { code?: unknown })?.code));
async function saving<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isMissingTable(error)) throw new ExpenseError(MISSING);
    throw error;
  }
}

export async function listItems<K extends HubKind>(db: PrismaClient, userId: string, ...kinds: K[]): Promise<HubRow<K>[]> {
  try {
    const rows = await db.hubItem.findMany({ where: { userId, kind: { in: kinds }, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 5000 });
    return rows.flatMap((r) => {
      const data = KINDS[r.kind as K].safeParse(r.data);
      return data.success ? [{ id: r.id, kind: r.kind as K, parentId: r.parentId, refId: r.refId, position: r.position, createdAt: r.createdAt.toISOString(), data: data.data as HubRow<K>["data"] }] : [];
    });
  } catch (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
}
export const ofKind = <K extends HubKind>(rows: readonly HubRow[], kind: K) => rows.filter((r) => r.kind === kind) as unknown as HubRow<K>[];

/** What may sit in what. A milestone folder holds either folders or goals, never both. */
async function checkPlace(db: PrismaClient, userId: string, kind: HubKind, parentId: string | null, id: string | null) {
  if (kind === "doc" && !parentId) throw new ExpenseError("Choose a category.");
  if (!parentId) {
    if (kind === "goal") throw new ExpenseError("Choose a folder for the goal.");
    return;
  }
  const parent = await db.hubItem.findFirst({ where: { id: parentId, userId, deletedAt: null } });
  const wanted = kind === "doc" ? "docType" : kind === "folder" || kind === "goal" ? "folder" : null;
  if (!parent || parent.kind !== wanted) throw new ExpenseError("The place for it no longer exists.");
  if (kind !== "folder" && kind !== "goal") return;
  const other = await db.hubItem.findFirst({ where: { userId, parentId, deletedAt: null, kind: kind === "folder" ? "goal" : "folder" } });
  if (other) throw new ExpenseError(kind === "folder" ? "This folder holds goals, so it cannot hold folders too." : "This folder holds folders. Open one of them, then add the goal.");
  for (let up: string | null = parentId, i = 0; up && i < 50; i++) {
    if (up === id) throw new ExpenseError("A folder cannot be put inside itself.");
    up = (await db.hubItem.findFirst({ where: { id: up, userId }, select: { parentId: true } }))?.parentId ?? null;
  }
}

export interface SaveItem {
  kind: HubKind;
  id: string | null;
  parentId?: string | null;
  refId?: string | null;
  data: unknown;
}
/** Adds or changes an item. One with a refId is kept once for that record. */
export async function saveItem(db: PrismaClient, userId: string, item: SaveItem): Promise<string> {
  const parsed = KINDS[item.kind].safeParse(item.data);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message;
    throw new ExpenseError(message && !message.startsWith("Invalid") ? message : "Check what you entered.");
  }
  const data = parsed.data as unknown as Prisma.InputJsonValue;
  return saving(async () => {
    const single = item.refId && item.kind !== "cartSub";
    const old = item.id || single ? await db.hubItem.findFirst({ where: { userId, kind: item.kind, deletedAt: null, ...(item.id ? { id: item.id } : { refId: item.refId }) } }) : null;
    if (item.id && !old) throw new ExpenseError("That no longer exists.");
    const parentId = item.parentId === undefined ? (old?.parentId ?? null) : item.parentId;
    if (!old || parentId !== old.parentId) await checkPlace(db, userId, item.kind, parentId, old?.id ?? null);
    if (item.kind === "doc") {
      // A hidden detail must come already locked, so it can never be kept as it reads.
      const type = parentId ? await db.hubItem.findFirst({ where: { id: parentId, userId } }) : null;
      const fields = KINDS.docType.safeParse(type?.data);
      const values = (parsed.data as HubRow<"doc">["data"]).values;
      if (fields.success && fields.data.fields.some((f) => f.type === "secret" && values[f.id] && !values[f.id]!.startsWith("v1."))) throw new ExpenseError("A hidden detail was not locked. Type your PIN and save again.");
    }
    if (old) {
      await db.hubItem.update({ where: { id: old.id }, data: { data, parentId } });
      return old.id;
    }
    const last = await db.hubItem.aggregate({ where: { userId, kind: item.kind, parentId, deletedAt: null }, _max: { position: true } });
    return (await db.hubItem.create({ data: { userId, kind: item.kind, parentId, refId: item.refId ?? null, data, position: (last._max.position ?? 0) + 1 }, select: { id: true } })).id;
  });
}

/** Deletes an item and everything inside it. */
export async function deleteItem(db: PrismaClient, userId: string, id: string): Promise<void> {
  await saving(async () => {
    const all: string[] = [];
    for (let level = [id]; level.length && all.length < 5000; ) {
      all.push(...level);
      level = (await db.hubItem.findMany({ where: { userId, parentId: { in: level }, deletedAt: null }, select: { id: true } })).map((r) => r.id).filter((x) => !all.includes(x));
    }
    await db.hubItem.updateMany({ where: { userId, id: { in: all } }, data: { deletedAt: new Date() } });
  });
}

export async function orderItems(db: PrismaClient, userId: string, ids: readonly string[]): Promise<void> {
  await saving(() => db.$transaction(ids.map((id, position) => db.hubItem.updateMany({ where: { id, userId }, data: { position } }))));
}

const startsWith = (b: Uint8Array, text: string, at = 0) => [...text].every((c, i) => b[at + i] === c.charCodeAt(0));
/** Whether the bytes are what the file says it is, so a web page can never be stored as a picture. */
export function looksLike(mime: string, b: Uint8Array): boolean {
  if (mime === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8;
  if (mime === "image/png") return b[0] === 0x89 && startsWith(b, "PNG", 1);
  if (mime === "image/webp") return startsWith(b, "RIFF") && startsWith(b, "WEBP", 8);
  if (mime === "application/pdf") return startsWith(b, "%PDF");
  if (mime === "audio/mpeg") return startsWith(b, "ID3") || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0);
  if (mime === "audio/mp4" || mime === "audio/x-m4a") return startsWith(b, "ftyp", 4);
  if (mime === "audio/aac") return b[0] === 0xff || startsWith(b, "ADIF");
  if (mime === "audio/ogg") return startsWith(b, "OggS");
  return mime.includes("wav") && startsWith(b, "RIFF") && startsWith(b, "WAVE", 8);
}

/** Room for each account, so one cannot fill the database. */
const MAX_TOTAL_BYTES = 60_000_000;
export async function saveFile(db: PrismaClient, userId: string, file: { name: string; mime: string; bytes: Uint8Array<ArrayBuffer> }): Promise<string> {
  if (!(FILE_TYPES as readonly string[]).includes(file.mime) || !looksLike(file.mime, file.bytes)) throw new ExpenseError("Choose a picture (JPG, PNG, WebP), a PDF or a sound (MP3, M4A, OGG, WAV).");
  if (file.bytes.length > MAX_FILE_BYTES) throw new ExpenseError("That file is too large. The most is 2.5 MB.");
  return saving(async () => {
    const used = (await db.hubFile.aggregate({ where: { userId }, _sum: { size: true } }))._sum.size ?? 0;
    if (used + file.bytes.length > MAX_TOTAL_BYTES) throw new ExpenseError("Your space for files is full (60 MB). Delete some first.");
    return (await db.hubFile.create({ data: { userId, name: file.name.slice(0, 200), mime: file.mime, size: file.bytes.length, content: file.bytes }, select: { id: true } })).id;
  });
}
export const readFile = (db: PrismaClient, userId: string, id: string) => db.hubFile.findFirst({ where: { id, userId }, select: { name: true, mime: true, content: true } });
export const deleteFile = (db: PrismaClient, userId: string, id: string) => saving(() => db.hubFile.deleteMany({ where: { id, userId } }));
export async function listFiles(db: PrismaClient, userId: string, ids: string[]): Promise<Record<string, { name: string; mime: string }>> {
  if (!ids.length) return {};
  return Object.fromEntries((await db.hubFile.findMany({ where: { userId, id: { in: ids } }, select: { id: true, name: true, mime: true } })).map((f) => [f.id, { name: f.name, mime: f.mime }]));
}
