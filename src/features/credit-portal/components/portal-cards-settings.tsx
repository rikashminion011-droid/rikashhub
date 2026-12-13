"use client";

import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/finance";
import type { addPortalAction, removePortalAction, renamePortalAction, setCardInfoAction } from "../actions";
import type { PortalRow } from "../server/service";

export interface PortalCardActions {
  add: typeof addPortalAction;
  rename: typeof renamePortalAction;
  remove: typeof removePortalAction;
  setCardInfo: typeof setCardInfoAction;
}

const rupees = (paise: number) => (paise ? String(paise / 100) : "");

/**
 * Settings > Credit Portal: the cards (HDFC, Slice, Amazon Pay Later…). Add a new card, rename one, set its total and used
 * credit, or remove it. A removed card keeps its records and comes back with them if it is added again.
 */
export function PortalCardsSettings({ initial, actions }: { initial: PortalRow[]; actions: PortalCardActions }) {
  const [portals, setPortals] = useState(initial);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PortalRow | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter the card's name.");
    setAdding(true);
    setError(null);
    const result = await actions.add({ name });
    setAdding(false);
    if (!result.ok) return setError(result.error);
    setPortals([...portals, { id: result.id, name: name.trim().replace(/\s+/g, " "), totalPaise: 0, usedPaise: 0, cardInfoSaved: false }]);
    setName("");
    toast.success(`${name.trim()} added. It shows in the Credit Portal straight away.`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Credit cards</CardTitle>
        <CardDescription>The cards in the Credit Portal. Add a new one, rename one, or set its total and used credit (the balance is worked out). Removing a card keeps its records; adding the same name again brings them back.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {portals.length === 0 ? <p className="text-sm text-muted-foreground">No cards yet. Add one below.</p> : null}
        <ul className="space-y-2" aria-label="Credit cards">
          {portals.map((p) => (
            <PortalRowEditor key={p.id} portal={p} actions={actions} onChange={(next) => setPortals(portals.map((x) => (x.id === next.id ? next : x)))} onRemove={() => setRemoving(p)} />
          ))}
        </ul>
        <form noValidate onSubmit={(e) => void add(e)} className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Input aria-label="New card name" placeholder="New card, e.g. ICICI Amazon Pay" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-10 min-w-0 flex-1 text-base sm:max-w-xs sm:text-sm" />
          <Button type="submit" disabled={adding}>
            {adding ? <Loader2 className="animate-spin" /> : <Plus />} Add card
          </Button>
          {error ? (
            <p role="alert" className="w-full text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </form>
        <ConfirmDialog
          open={removing !== null}
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Remove ${removing?.name ?? "this card"}?`}
          description="It leaves the Credit Portal list. Its unbilled entries and statements are kept, and come back if you add a card with the same name."
          confirmLabel="Remove"
          onConfirm={async () => {
            if (!removing) return null;
            const result = await actions.remove({ id: removing.id });
            if (!result.ok) return result.error;
            setPortals(portals.filter((x) => x.id !== removing.id));
            toast.success(`${removing.name} removed.`);
            setRemoving(null);
            return null;
          }}
        />
      </CardContent>
    </Card>
  );
}

function PortalRowEditor({ portal, actions, onChange, onRemove }: { portal: PortalRow; actions: PortalCardActions; onChange: (p: PortalRow) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(portal.name);
  const [total, setTotal] = useState(rupees(portal.totalPaise));
  const [used, setUsed] = useState(rupees(portal.usedPaise));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    let next = portal;
    if (name.trim() !== portal.name) {
      const r = await actions.rename({ id: portal.id, name });
      if (!r.ok) {
        setBusy(false);
        return setError(r.error);
      }
      next = { ...next, name: name.trim().replace(/\s+/g, " ") };
    }
    if (total !== rupees(portal.totalPaise) || used !== rupees(portal.usedPaise)) {
      const r = await actions.setCardInfo({ id: portal.id, total, used });
      if (!r.ok) {
        setBusy(false);
        return setError(r.error);
      }
      next = { ...r.portal, name: next.name };
    }
    setBusy(false);
    onChange(next);
    setEditing(false);
    toast.success(`${next.name} saved.`);
  }

  if (!editing) {
    return (
      <li className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{portal.name}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{portal.cardInfoSaved ? `${formatINR(portal.usedPaise)} used of ${formatINR(portal.totalPaise)}` : "No card details yet"}</span>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${portal.name}`} onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" className="hover:text-destructive" aria-label={`Remove ${portal.name}`} onClick={onRemove}>
          <Trash2 />
        </Button>
      </li>
    );
  }
  return (
    <li className="space-y-2 rounded-xl border border-primary/40 bg-muted/30 p-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          Name
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-9 text-base text-foreground sm:text-sm" />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          Total credit (₹)
          <Input inputMode="decimal" placeholder="76000" value={total} onChange={(e) => setTotal(e.target.value)} className="h-9 text-base text-foreground sm:text-sm" />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          Used credit (₹)
          <Input inputMode="decimal" placeholder="45000" value={used} onChange={(e) => setUsed(e.target.value)} className="h-9 text-base text-foreground sm:text-sm" />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? <Loader2 className="animate-spin" /> : <Check />} Save
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setEditing(false);
            setName(portal.name);
            setTotal(rupees(portal.totalPaise));
            setUsed(rupees(portal.usedPaise));
            setError(null);
          }}
        >
          <X /> Cancel
        </Button>
      </div>
    </li>
  );
}
