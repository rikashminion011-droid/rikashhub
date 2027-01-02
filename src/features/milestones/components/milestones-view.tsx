"use client";

import { Check, ChevronRight, EllipsisVertical, FolderPlus, Plus, Target, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { deleteItemAction, saveItemAction } from "@/features/hub/actions";
import { GOAL_TYPES, GOAL_TYPE_LABEL, type GoalType, type HubData, type HubRow } from "@/features/hub/model";
import { Empty, Field, Stat, selectClass, textareaClass } from "@/features/life/components/fields";
import { formatDay, formatTime } from "@/features/life/dates";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { byUrgency, goalFolders, goalPercent, goalsUnder, isFolder, isGoal, pathName, pathTo, type Folder, type Goal } from "../model";

const SHOW = ["folder", "goal"];
const EMOJI = ["📁", "🎯", "✈️", "🏠", "💍", "💼", "🎓", "💪", "🛍️", "💰", "❤️", "🎂", "🏍️", "📚", "🌍", "🩺"];
const TYPE_EMOJI: Record<GoalType, string> = { ITEM: "📦", TRIP: "✈️", PLANNING: "🗺️", APPOINTMENT: "📅", BUCKET: "🌟", PURCHASE: "🛒", CHALLENGE: "🔥", OTHER: "🎯" };
const newStep = (text: string) => ({ id: Math.random().toString(36).slice(2, 12), text, done: false });
const when = (iso: string) => `${formatDay(istDateOf(new Date(iso)))}, ${formatTime(istTimeOf(new Date(iso)))}`;

/** Milestones: folders in folders, each holding either folders or goals; a goal has a type, a finish-by date and steps to tick. */
export function MilestonesView({ initial, folderId, today }: { initial: HubRow[]; folderId: string | null; today: string }) {
  const [rows, setRows] = useState(initial);
  const [folderEdit, setFolderEdit] = useState<Folder | "new" | null>(null);
  const [goalEdit, setGoalEdit] = useState<Goal | "new" | null>(null);
  const [deleting, setDeleting] = useState<Folder | Goal | null>(null);
  const [type, setType] = useState<GoalType | "">("");
  const path = pathTo(rows, folderId);
  const here = path.at(-1) ?? null;
  const inside = rows.filter((r) => r.parentId === (here?.id ?? null));
  const folders = inside.filter(isFolder);
  const goals = (here ? inside : []).filter(isGoal);
  const all = here ? goalsUnder(rows, here.id) : rows.filter(isGoal);
  const open = all.filter((g) => !g.data.completedAt);
  const soon = [...open].filter((g) => g.data.by).sort(byUrgency).slice(0, 3);
  const shown = goals.filter((g) => !type || g.data.type === type).sort(byUrgency);

  async function save(kind: "folder" | "goal", id: string | null, parentId: string | null, data: unknown, done?: string): Promise<string | null> {
    const r = await saveItemAction({ show: SHOW, kind, id, parentId, data }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    if (!r.ok) return r.error;
    setRows(r.items);
    if (done) toast.success(done);
    return null;
  }
  const change = async (g: Goal, patch: Partial<HubData<"goal">>, done?: string) => {
    const error = await save("goal", g.id, g.parentId, { ...g.data, ...patch }, done);
    if (error) toast.error(error);
  };

  return (
    <>
      <PageHeader
        title="Milestones"
        actions={
          <>
            {goals.length === 0 ? (
              <Button variant={here && !folders.length ? "outline" : "default"} onClick={() => setFolderEdit("new")}>
                <FolderPlus /> New folder
              </Button>
            ) : null}
            {here && folders.length === 0 ? (
              <Button onClick={() => setGoalEdit("new")}>
                <Plus /> New goal
              </Button>
            ) : null}
          </>
        }
      />
      <div className="space-y-4">
        {path.length ? (
          <nav aria-label="Folders" className="flex flex-wrap items-center gap-1 text-sm">
            <Link href="/milestones" className="text-muted-foreground underline-offset-4 hover:underline">
              Milestones
            </Link>
            {path.map((p, i) => (
              <span key={p.id} className="flex items-center gap-1">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
                {i === path.length - 1 ? (
                  <span className="font-semibold">
                    {p.data.emoji} {p.data.name}
                  </span>
                ) : (
                  <Link href={`/milestones?f=${p.id}`} className="text-muted-foreground underline-offset-4 hover:underline">
                    {p.data.name}
                  </Link>
                )}
              </span>
            ))}
          </nav>
        ) : null}

        {all.length ? (
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Goals" value={all.length} />
            <Stat label="Completed" value={all.length - open.length} />
            <Stat label="Past their date" value={open.filter((g) => g.data.by && g.data.by < today).length} />
          </div>
        ) : null}

        {!here && soon.length ? (
          <section className="rounded-2xl border bg-card p-3" aria-label="Next to finish">
            <h2 className="text-sm font-semibold">Next to finish</h2>
            <ul className="mt-1 divide-y text-sm">
              {soon.map((g) => (
                <li key={g.id}>
                  <Link href={`/milestones?f=${g.parentId}`} className="flex items-center gap-2 py-1.5 hover:underline">
                    <span aria-hidden>{TYPE_EMOJI[g.data.type]}</span>
                    <span className="min-w-0 flex-1 truncate">{g.data.name}</span>
                    <span className={cn("shrink-0 text-xs", g.data.by! < today ? "font-medium text-destructive" : "text-muted-foreground")}>{formatDay(g.data.by!)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {folders.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {folders.map((f) => {
              const mine = goalsUnder(rows, f.id);
              const done = mine.filter((g) => g.data.completedAt).length;
              const sub = rows.filter((r) => isFolder(r) && r.parentId === f.id).length;
              return (
                <li key={f.id} className="relative rounded-2xl border bg-card transition-shadow hover:shadow-md" style={{ borderTop: `4px solid ${f.data.color}` }}>
                  <Link href={`/milestones?f=${f.id}`} className="block space-y-2 rounded-2xl p-4 pr-12 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="flex items-center gap-3">
                      <span className="text-3xl" aria-hidden>
                        {f.data.emoji}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{f.data.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {sub ? `${sub} folder${sub === 1 ? "" : "s"} · ` : ""}
                          {mine.length ? `${done} of ${mine.length} goals done` : "No goals yet"}
                        </span>
                      </span>
                    </span>
                    <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full" style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%`, backgroundColor: f.data.color }} />
                    </span>
                  </Link>
                  <div className="absolute top-3 right-2">
                    <Menu label={f.data.name} onEdit={() => setFolderEdit(f)} onDelete={() => setDeleting(f)} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {goals.length > 1 ? (
          <SearchSelect aria-label="Type of goal" value={type} onChange={(e) => setType(e.target.value as GoalType | "")} className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
            <option value="">Every type</option>
            {GOAL_TYPES.filter((t) => goals.some((g) => g.data.type === t)).map((t) => (
              <option key={t} value={t}>
                {GOAL_TYPE_LABEL[t]}
              </option>
            ))}
          </SearchSelect>
        ) : null}
        {shown.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.map((g) => (
              <GoalCard key={g.id} goal={g} today={today} onChange={(patch, done) => void change(g, patch, done)} onEdit={() => setGoalEdit(g)} onDelete={() => setDeleting(g)} />
            ))}
          </ul>
        ) : null}

        {inside.length === 0 ? (
          <Empty>{here ? "This folder is empty. Put goals in it, or more folders: a folder holds one or the other." : "No milestones yet. Make a folder first: Travel, Home, Career…"}</Empty>
        ) : null}
      </div>

      {folderEdit ? (
        <FolderDialog
          folder={folderEdit === "new" ? null : folderEdit}
          inside={here?.data.name ?? null}
          onClose={() => setFolderEdit(null)}
          onSave={(data) => save("folder", folderEdit === "new" ? null : folderEdit.id, folderEdit === "new" ? (here?.id ?? null) : folderEdit.parentId, data, "Folder saved.")}
        />
      ) : null}
      {goalEdit ? (
        <GoalDialog
          goal={goalEdit === "new" ? null : goalEdit}
          folderId={goalEdit === "new" ? here!.id : goalEdit.parentId!}
          folders={goalFolders(rows).map((f) => ({ id: f.id, name: pathName(rows, f.id) }))}
          onClose={() => setGoalEdit(null)}
          onSave={(parentId, data) => save("goal", goalEdit === "new" ? null : goalEdit.id, parentId, data, "Goal saved.")}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.data.name ?? ""}?`}
        description={deleting?.kind === "folder" ? `Everything inside it is deleted too: ${goalsUnder(rows, deleting.id).length} goals.` : "The goal and its steps are deleted."}
        confirmLabel="Delete"
        onConfirm={async () => {
          const r = await deleteItemAction({ show: SHOW, id: deleting!.id });
          if (!r.ok) return r.error;
          setRows(r.items);
          toast.success("Deleted.");
          return null;
        }}
      />
    </>
  );
}

function Menu({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`More for ${label}`} />}>
        <EllipsisVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GoalCard({ goal: g, today, onChange, onEdit, onDelete }: { goal: Goal; today: string; onChange: (patch: Partial<HubData<"goal">>, done?: string) => void; onEdit: () => void; onDelete: () => void }) {
  const [step, setStep] = useState("");
  const d = g.data;
  const percent = goalPercent(d);
  const late = !d.completedAt && d.by !== null && d.by < today;
  return (
    <li className={cn("space-y-3 rounded-2xl border bg-card p-4", d.completedAt && "border-emerald-500/40 bg-emerald-500/5")}>
      <div className="flex items-start gap-3">
        <span className="text-2xl" aria-hidden>
          {d.completedAt ? "🏆" : TYPE_EMOJI[d.type]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{d.name}</p>
          <p className="text-xs text-muted-foreground">
            {GOAL_TYPE_LABEL[d.type]}
            {d.completedAt ? ` · completed ${when(d.completedAt)}` : d.by ? " · " : ""}
            {!d.completedAt && d.by ? <span className={cn(late && "font-medium text-destructive")}>{late ? `was to finish by ${formatDay(d.by)}` : `finish by ${formatDay(d.by)}`}</span> : null}
          </p>
        </div>
        <Menu label={d.name} onEdit={onEdit} onDelete={onDelete} />
      </div>
      {d.notes ? <p className="text-sm whitespace-pre-wrap text-muted-foreground">{d.notes}</p> : null}
      {d.steps.length ? (
        <>
          <div className="flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Steps done" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {d.steps.filter((s) => s.done).length}/{d.steps.length}
            </span>
          </div>
          <ul className="space-y-1">
            {d.steps.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-start gap-2 py-0.5 text-sm">
                  <Checkbox className="mt-0.5" checked={s.done} onCheckedChange={(v) => onChange({ steps: d.steps.map((x) => (x.id === s.id ? { ...x, done: v === true } : x)) })} />
                  <span className={cn("break-words", s.done && "text-muted-foreground line-through")}>{s.text}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {d.completedAt ? (
        <Button size="sm" variant="outline" onClick={() => onChange({ completedAt: null }, "Open again.")}>
          <Undo2 /> Not done yet
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <form
            className="min-w-40 flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!step.trim()) return;
              onChange({ steps: [...d.steps, newStep(step.trim())] });
              setStep("");
            }}
          >
            <Input aria-label={`Add a step to ${d.name}`} placeholder="Add a step" value={step} maxLength={200} onChange={(e) => setStep(e.target.value)} className="h-8 text-base sm:text-sm" />
          </form>
          <Button size="sm" onClick={() => onChange({ completedAt: new Date().toISOString() }, `Completed: ${d.name}. Well done!`)}>
            <Check /> Mark as completed
          </Button>
        </div>
      )}
    </li>
  );
}

function FolderDialog({ folder, inside, onClose, onSave }: { folder: Folder | null; inside: string | null; onClose: () => void; onSave: (d: HubData<"folder">) => Promise<string | null> }) {
  const [d, setD] = useState<HubData<"folder">>(folder?.data ?? { name: "", emoji: "📁", color: "#7c3aed" });
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const err = await onSave(d);
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>{folder ? "Edit folder" : "New folder"}</DialogTitle>
            {!folder && inside ? <DialogDescription>In {inside}.</DialogDescription> : null}
          </DialogHeader>
          <Field label="Name">
            <Input autoFocus value={d.name} maxLength={120} onChange={(e) => setD({ ...d, name: e.target.value })} className="text-base sm:text-sm" />
          </Field>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Picture">
            {EMOJI.map((x) => (
              <button key={x} type="button" aria-pressed={d.emoji === x} onClick={() => setD({ ...d, emoji: x })} className={cn("size-9 rounded-lg border text-lg", d.emoji === x ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted")}>
                {x}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} className="size-8 cursor-pointer rounded border-0 bg-transparent" /> Colour
          </label>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GoalDialog({ goal, folderId, folders, onClose, onSave }: { goal: Goal | null; folderId: string; folders: { id: string; name: string }[]; onClose: () => void; onSave: (folderId: string, d: HubData<"goal">) => Promise<string | null> }) {
  const [d, setD] = useState<HubData<"goal">>(goal?.data ?? { name: "", type: "OTHER", by: null, steps: [], notes: "", completedAt: null });
  const [folder, setFolder] = useState(folderId);
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);
  const withStep = () => (step.trim() ? { ...d, steps: [...d.steps, newStep(step.trim())] } : d);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const err = await onSave(folder, withStep());
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Target className="size-4" /> {goal ? "Edit goal" : "New goal"}
            </DialogTitle>
          </DialogHeader>
          <Field label="Goal">
            <Input autoFocus value={d.name} maxLength={120} placeholder="e.g. Trip to Munnar" onChange={(e) => setD({ ...d, name: e.target.value })} className="text-base sm:text-sm" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <SearchSelect value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as GoalType })} className={selectClass}>
                {GOAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {GOAL_TYPE_LABEL[t]}
                  </option>
                ))}
              </SearchSelect>
            </Field>
            <Field label="Finish by">
              <DatePicker value={d.by ?? ""} onChange={(by) => setD({ ...d, by: by || null })} ariaLabel="Finish by" placeholder="No date" clearable />
            </Field>
          </div>
          {goal && folders.length > 1 ? (
            <Field label="Folder">
              <SearchSelect value={folder} onChange={(e) => setFolder(e.target.value)} className={selectClass}>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </SearchSelect>
            </Field>
          ) : null}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Steps</p>
            {d.steps.map((s) => (
              <div key={s.id} className="flex items-center gap-1">
                <Input aria-label="Step" value={s.text} maxLength={200} onChange={(e) => setD({ ...d, steps: d.steps.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)) })} className="h-8 text-base sm:text-sm" />
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${s.text}`} onClick={() => setD({ ...d, steps: d.steps.filter((x) => x.id !== s.id) })}>
                  <X />
                </Button>
              </div>
            ))}
            <div className="flex gap-2">
              <Input
                aria-label="New step"
                placeholder="Add a step"
                value={step}
                maxLength={200}
                onChange={(e) => setStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || !step.trim()) return;
                  e.preventDefault();
                  setD(withStep());
                  setStep("");
                }}
                className="h-8 text-base sm:text-sm"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setD(withStep());
                  setStep("");
                }}
              >
                <Plus /> Add
              </Button>
            </div>
          </div>
          <Field label="Notes">
            <textarea value={d.notes} maxLength={4000} onChange={(e) => setD({ ...d, notes: e.target.value })} className={textareaClass} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
