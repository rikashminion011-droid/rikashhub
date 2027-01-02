"use client";

import { Loader2, Play, Square, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { deleteFileAction, deleteItemAction, saveItemAction, uploadFileAction } from "@/features/hub/actions";
import { MAX_FILE_BYTES, type HubRow } from "@/features/hub/model";
import { selectClass } from "@/features/life/components/fields";
import { NO_SOUND, SOUNDS } from "../model";
import { playSound } from "../sound";

/** Chooses a sound, with a button to hear it. */
export function SoundPicker({ value, onChange, own, label = "Sound", none = true }: { value: string; onChange: (sound: string) => void; own: readonly HubRow<"sound">[]; label?: string; none?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const halt = () => {
    stop.current?.();
    stop.current = null;
  };
  useEffect(() => halt, []);
  const hear = (sound: string) => {
    halt();
    stop.current = playSound(sound);
    setPlaying(true);
    setTimeout(() => setPlaying(false), 4000);
  };
  const known = value === NO_SOUND || SOUNDS.some((s) => s.id === value) || own.some((s) => s.data.fileId === value);
  return (
    <div className="flex items-center gap-1.5">
      <SearchSelect
        aria-label={label}
        value={known ? value : "chime"}
        onChange={(e) => {
          onChange(e.target.value);
          hear(e.target.value);
        }}
        className={selectClass}
      >
        {none ? <option value={NO_SOUND}>No sound</option> : null}
        {SOUNDS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
        {own.map((s) => (
          <option key={s.id} value={s.data.fileId}>
            {s.data.name}
          </option>
        ))}
      </SearchSelect>
      <Button
        type="button"
        size="icon"
        variant="outline"
        disabled={value === NO_SOUND}
        aria-label={playing ? "Stop the sound" : "Hear the sound"}
        onClick={() => {
          if (!playing) return hear(value);
          halt();
          setPlaying(false);
        }}
      >
        {playing ? <Square /> : <Play />}
      </Button>
    </div>
  );
}

/** Your own sounds: upload, hear and delete. */
export function OwnSounds({ sounds, onChange }: { sounds: HubRow<"sound">[]; onChange: (sounds: HubRow<"sound">[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  async function upload(file: File) {
    if (file.size > MAX_FILE_BYTES) return void toast.error("That sound is too large. The most is 2.5 MB, about two minutes of MP3.");
    setBusy(true);
    const form = new FormData();
    form.set("file", file);
    const saved = await uploadFileAction(form).catch(() => ({ ok: false as const, error: "Not uploaded. Check the internet and try again." }));
    if (!saved.ok) {
      setBusy(false);
      return void toast.error(saved.error);
    }
    const r = await saveItemAction({ show: ["sound"], kind: "sound", data: { name: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "My sound", fileId: saved.id } });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    onChange(r.items as HubRow<"sound">[]);
    toast.success("Sound added. Choose it in any list of sounds.");
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-semibold">Your own sounds</p>
        <input
          ref={input}
          type="file"
          accept="audio/*"
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload a sound"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />} Upload a sound
        </Button>
      </div>
      {sounds.length ? (
        <ul className="divide-y rounded-xl border">
          {sounds.map((s) => (
            <li key={s.id} className="flex items-center gap-1 px-3 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">{s.data.name}</span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Hear ${s.data.name}`}
                onClick={() => {
                  stop.current?.();
                  stop.current = playSound(s.data.fileId);
                }}
              >
                <Play />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Delete ${s.data.name}`}
                onClick={async () => {
                  const r = await deleteItemAction({ show: ["sound"], id: s.id });
                  if (!r.ok) return void toast.error(r.error);
                  await deleteFileAction({ id: s.data.fileId });
                  onChange(r.items as HubRow<"sound">[]);
                  toast.success("Deleted. What used it now plays the chime.");
                }}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">MP3, M4A, OGG or WAV, up to 2.5 MB. They stay saved until you delete them.</p>
      )}
    </div>
  );
}
