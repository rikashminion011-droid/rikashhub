"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { HUB_KINDS, type HubKind, type HubRow } from "./model";
import { afterChange } from "./server/after";
import { deleteFile, deleteItem, listItems, orderItems, saveFile, saveItem } from "./server/service";

const id = z.uuid();
const kinds = z.array(z.enum(HUB_KINDS as [HubKind, ...HubKind[]])).min(1).max(6);
const PATHS = ["/sleep", "/alarms", "/quick-pay", "/shopping-cart", "/milestones", "/credit-cards", "/documents", "/habits", "/diary", "/calendar", "/dashboard"];
type Listed = Promise<LifeResult<{ id: string | null; items: HubRow[] }>>;

/** Every action answers with the items of the kinds the page shows (`show`), so the page is up to date at once. */
export async function saveItemAction(raw: unknown): Listed {
  return runLife("hub save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ show: kinds, kind: z.enum(HUB_KINDS as [HubKind, ...HubKind[]]), id: id.nullable().default(null), parentId: id.nullable().optional(), refId: id.nullable().optional(), data: z.unknown() }), raw);
    const saved = await saveItem(ctx.db, ctx.user.id, { ...v, data: v.data });
    await afterChange(ctx, v.kind, saved);
    return { id: saved, items: await listItems(ctx.db, ctx.user.id, ...v.show) };
  });
}
export async function deleteItemAction(raw: unknown): Listed {
  return runLife("hub delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ show: kinds, id }), raw);
    await deleteItem(ctx.db, ctx.user.id, v.id);
    await afterChange(ctx, null, v.id);
    return { id: null, items: await listItems(ctx.db, ctx.user.id, ...v.show) };
  });
}
export async function orderItemsAction(raw: unknown): Listed {
  return runLife("hub order", PATHS, async (ctx) => {
    const v = parseOr(z.object({ show: kinds, ids: z.array(id).max(1000) }), raw);
    await orderItems(ctx.db, ctx.user.id, v.ids);
    return { id: null, items: await listItems(ctx.db, ctx.user.id, ...v.show) };
  });
}
export async function uploadFileAction(form: FormData): Promise<LifeResult<{ id: string; name: string; mime: string }>> {
  return runLife("file upload", [], async (ctx) => {
    const file = parseOr(z.instanceof(File), form.get("file"), "Choose a file.");
    const saved = await saveFile(ctx.db, ctx.user.id, { name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
    return { id: saved, name: file.name, mime: file.type };
  });
}
export async function deleteFileAction(raw: unknown): Promise<LifeResult> {
  return runLife("file delete", [], async (ctx) => {
    await deleteFile(ctx.db, ctx.user.id, parseOr(z.object({ id }), raw).id);
    return {};
  });
}
export async function listSoundsAction(): Promise<LifeResult<{ sounds: HubRow<"sound">[] }>> {
  return runLife("sounds", [], async (ctx) => ({ sounds: await listItems(ctx.db, ctx.user.id, "sound") }));
}
