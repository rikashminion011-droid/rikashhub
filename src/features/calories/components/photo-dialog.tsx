"use client";

import { ImagePlus, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { CameraButton } from "@/components/shared/camera-capture";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { shrinkPhoto } from "@/features/hub/components/files-field";
import { Field } from "@/features/life/components/fields";
import { LabelPicker } from "@/features/life/components/label-picker";
import { readPhotoAction } from "../actions";
import { NUTRIENTS, NUTRIENT_LABEL, type CaloriesSettings } from "../model";
import type { PhotoFood } from "../server/photo";

type Row = PhotoFood & { on: boolean; key: number };

/** A photo of a meal, worked out into foods with their amount and nutrition. Everything can be corrected before it is added. */
export function PhotoDialog({ sessionId: first, settings, ready, onClose, onSave }: { sessionId: string; settings: CaloriesSettings; /** Whether the site has the picture-reading service set up. */ ready: boolean; onClose: () => void; onSave: (sessionId: string, foods: PhotoFood[]) => Promise<string | null> }) {
  const input = useRef<HTMLInputElement>(null);
  const [sessionId, setSessionId] = useState(first);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read(original: File) {
    setBusy(true);
    setError(null);
    setRows(null);
    const file = await shrinkPhoto(original, 1200);
    setPicture((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    const form = new FormData();
    form.set("photo", file);
    const r = await readPhotoAction(form).catch(() => ({ ok: false as const, error: "Not sent. Check the internet and try again." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.foods.length === 0) return setError("No food was found in that photo.");
    setRows(r.foods.map((f, key) => ({ ...f, on: true, key })));
  }
  const set = (key: number, patch: Partial<Row>) => setRows((list) => list!.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  /** A changed amount changes the nutrition with it. */
  const amount = (r: Row, quantity: number) => {
    const by = r.quantity > 0 && quantity > 0 ? quantity / r.quantity : 1;
    set(r.key, { quantity, ...Object.fromEntries(NUTRIENTS.map((n) => [n, Math.round(r[n] * by * 10) / 10])) });
  };
  const chosen = rows?.filter((r) => r.on) ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Food from a photo</DialogTitle>
          <DialogDescription>{ready ? "The dish, amount and nutrition are estimates. Correct them before adding." : "Reading photos needs a paid picture-reading service, which is not switched on for this site yet."}</DialogDescription>
        </DialogHeader>
        {ready ? (
          <div className="flex flex-wrap gap-2">
            <CameraButton onPhoto={(f) => void read(f)} />
            <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              <ImagePlus /> Choose a photo
            </Button>
            <input
              ref={input}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void read(file);
              }}
            />
          </div>
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on this device */}
        {picture ? <img src={picture} alt="Your meal" className="max-h-56 w-full rounded-xl border object-contain" /> : null}
        {busy ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Looking at your food…
          </p>
        ) : null}
        {rows ? (
          <>
            <Field label="Meal">
              <LabelPicker label="Meal" list={settings.sessions} value={sessionId} onChange={setSessionId} none={null} />
            </Field>
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.key} className="space-y-2 rounded-xl border p-3">
                  <div className="flex items-center gap-2">
                    <Checkbox aria-label={`Add ${r.name}`} checked={r.on} onCheckedChange={(v) => set(r.key, { on: v === true })} />
                    <Input aria-label="Food" value={r.name} maxLength={200} onChange={(e) => set(r.key, { name: e.target.value })} className="min-w-0 flex-1 text-base sm:text-sm" />
                    <Input aria-label={`How much ${r.name}`} type="number" inputMode="decimal" min="0" step="any" value={r.quantity || ""} onChange={(e) => amount(r, Number(e.target.value) || 0)} className="w-20 text-base sm:text-sm" />
                    <span className="text-sm text-muted-foreground">{r.unit}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {NUTRIENTS.map((n) => (
                      <label key={n} className="text-[11px] text-muted-foreground">
                        {NUTRIENT_LABEL[n]}
                        <Input type="number" inputMode="decimal" min="0" step="any" value={r[n]} onChange={(e) => set(r.key, { [n]: Number(e.target.value) || 0 })} className="h-8 px-1.5 text-base text-foreground sm:text-sm" />
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {rows ? (
          <DialogFooter>
            <Button
              disabled={busy || chosen.length === 0 || chosen.some((r) => !(r.quantity > 0) || !r.name.trim())}
              onClick={async () => {
                setBusy(true);
                setError(await onSave(sessionId, chosen));
                setBusy(false);
              }}
            >
              Add {chosen.length} food{chosen.length === 1 ? "" : "s"} · {Math.round(chosen.reduce((t, r) => t + r.calories, 0))} kcal
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
