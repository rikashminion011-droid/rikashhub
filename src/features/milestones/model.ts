import type { HubData, HubRow } from "@/features/hub/model";

export type Folder = HubRow<"folder">;
export type Goal = HubRow<"goal">;
export const isFolder = (r: HubRow): r is Folder => r.kind === "folder";
export const isGoal = (r: HubRow): r is Goal => r.kind === "goal";

/** The goals in a folder and in every folder inside it. */
export function goalsUnder(rows: readonly HubRow[], folderId: string): Goal[] {
  const out: Goal[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const r of rows) {
      if (r.parentId !== id) continue;
      if (isGoal(r)) out.push(r);
      else if (isFolder(r)) walk(r.id);
    }
  };
  walk(folderId);
  return out;
}

/** The folders from the top down to this one. */
export function pathTo(rows: readonly HubRow[], folderId: string | null): Folder[] {
  const out: Folder[] = [];
  for (let id = folderId; id && out.length < 50; ) {
    const folder = rows.filter(isFolder).find((r) => r.id === id);
    if (!folder || out.includes(folder)) break;
    out.unshift(folder);
    id = folder.parentId;
  }
  return out;
}
export const pathName = (rows: readonly HubRow[], folderId: string) => pathTo(rows, folderId).map((f) => f.data.name).join(" › ");

/** The folders a goal can go in: those that hold no folders. */
export const goalFolders = (rows: readonly HubRow[]): Folder[] => rows.filter(isFolder).filter((f) => !rows.some((r) => isFolder(r) && r.parentId === f.id));

/** How far a goal is, out of 100: completed, else the share of its steps done. */
export const goalPercent = (g: HubData<"goal">) => (g.completedAt ? 100 : g.steps.length ? Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100) : 0);

/** Open ones first, the nearest finish-by date on top; completed ones after, the newest first. */
export const byUrgency = (a: Goal, b: Goal) => Number(!!a.data.completedAt) - Number(!!b.data.completedAt) || (a.data.completedAt ? b.data.completedAt!.localeCompare(a.data.completedAt) : (a.data.by ?? "9999").localeCompare(b.data.by ?? "9999"));
