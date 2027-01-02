"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { fileUrl } from "@/features/hub/model";
import { cn } from "@/lib/utils";
import type { Book } from "../model";

export const LOST = "Not saved. Check your connection and try again.";
export const lost = () => ({ ok: false as const, error: LOST });

const CLOTHS = [
  ["#7c2d12", "#431407"],
  ["#14532d", "#052e16"],
  ["#1e3a8a", "#172554"],
  ["#581c87", "#3b0764"],
  ["#134e4a", "#042f2e"],
  ["#831843", "#500724"],
  ["#713f12", "#422006"],
  ["#334155", "#0f172a"],
] as const;
/** A book's cover: its own picture, or a cloth cover with its name. */
export function Cover({ book, className }: { book: Book; className?: string }) {
  const { title, author, coverId } = book.data;
  const cloth = CLOTHS[[...title].reduce((s, c) => s + c.charCodeAt(0), 0) % CLOTHS.length]!;
  return (
    <div className={cn("@container relative aspect-[2/3] overflow-hidden rounded-r-md rounded-l-[3px] shadow-[2px_4px_10px_rgb(0_0_0/0.35)]", className)}>
      {coverId ? (
        <Image src={fileUrl(coverId)} alt="" fill unoptimized sizes="200px" className="object-cover" />
      ) : (
        <div className="flex size-full flex-col items-center justify-between p-[9%] text-center text-amber-50" style={{ background: `linear-gradient(135deg, ${cloth[0]}, ${cloth[1]})` }}>
          <span className="mt-[14%] line-clamp-5 border-y border-amber-200/50 py-[7%] font-serif text-[11cqw] leading-tight font-semibold">{title}</span>
          <span className="line-clamp-2 text-[8cqw] text-amber-100/85">{author}</span>
        </div>
      )}
      {/* The fold beside the spine */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-[7%] bg-linear-to-r from-black/35 via-white/15 to-transparent" />
    </div>
  );
}

export function Bar({ percent, className }: { percent: number; className?: string }) {
  return (
    <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** One choice out of a few, as cards with a line about each. */
export function Choices<T extends string>({ label, value, onChange, options, columns = "sm:grid-cols-2" }: { label: string; value: T; onChange: (v: T) => void; options: readonly { id: T; label: string; about?: string }[]; columns?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid gap-2", columns)}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} className={cn("rounded-xl border px-3 py-2 text-left transition-colors", value === o.id ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted")}>
          <span className="block text-sm font-medium">{o.label}</span>
          {o.about ? <span className="block text-xs text-muted-foreground">{o.about}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{show}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-(--primary)" />
    </label>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}
