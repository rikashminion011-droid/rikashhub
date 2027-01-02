"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { Mark } from "../model";
import { sentences } from "../text";
import type { Picked } from "./word-menu";

const INK: Record<Mark["data"]["color"], string> = { yellow: "rgb(250 204 21 / 0.42)", green: "rgb(74 222 128 / 0.38)", blue: "rgb(96 165 250 / 0.38)", pink: "rgb(244 114 182 / 0.38)" };

interface Bit {
  start: number;
  end: number;
  sentence: number;
  mark: Mark | null;
}
/** The page cut where a paragraph, a sentence or a highlight begins or ends. */
function cutUp(text: string, marks: readonly Mark[]): { start: number; bits: Bit[] }[] {
  const said = sentences(text);
  const inked = marks.filter((m) => m.data.type !== "bookmark" && m.data.end > m.data.start);
  const edges = new Set(inked.flatMap((m) => [m.data.start, m.data.end]));
  const out: { start: number; bits: Bit[] }[] = [];
  let from = 0;
  for (const part of text.split("\n\n")) {
    const to = from + part.length;
    const bits: Bit[] = [];
    said.forEach((s, i) => {
      const a = Math.max(s.start, from);
      const b = Math.min(s.end, to);
      if (a >= b) return;
      const cuts = [a, ...[...edges].filter((e) => e > a && e < b).sort((x, y) => x - y), b];
      for (let n = 0; n < cuts.length - 1; n++) bits.push({ start: cuts[n]!, end: cuts[n + 1]!, sentence: i, mark: inked.find((m) => m.data.start < cuts[n + 1]! && m.data.end > cuts[n]!) ?? null });
    });
    out.push({ start: from, bits });
    from = to + 2;
  }
  return out;
}

/** Where a point of the selection is in the page's text. */
function placeOf(node: Node, offset: number): number | null {
  const bit = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-o]");
  if (bit) return Number(bit.dataset.o) + (node instanceof Element ? 0 : offset);
  // Between two bits (a triple click ends at the start of the next paragraph).
  const next = node instanceof Element ? (node.childNodes[offset] as Element | undefined)?.querySelector?.<HTMLElement>("[data-o]") : null;
  return next ? Number(next.dataset.o) : null;
}

/** The words of the page, with the sentence being read aloud and the highlights. Selecting some tells `onPick`. */
export const PageText = memo(function PageText({ text, marks, speaking, onPick, onMark, onSentence }: { text: string; marks: readonly Mark[]; /** The sentence being read aloud. */ speaking: number | null; onPick: (p: Picked | null) => void; onMark: (m: Mark) => void; /** A double click starts reading aloud there; null while that is off. */ onSentence: ((i: number) => void) | null }) {
  const root = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => cutUp(text, marks), [text, marks]);

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(wait);
      wait = setTimeout(() => {
        const s = window.getSelection();
        if (!s?.rangeCount || s.isCollapsed) return;
        const range = s.getRangeAt(0);
        if (!root.current?.contains(range.commonAncestorContainer)) return;
        const a = placeOf(range.startContainer, range.startOffset);
        const b = placeOf(range.endContainer, range.endOffset) ?? text.length;
        if (a === null || b <= a) return;
        const words = text.slice(a, b).trim();
        if (!words) return;
        const box = range.getBoundingClientRect();
        const start = text.indexOf(words, a);
        onPick({ text: words, start, end: start + words.length, box: { left: box.left, top: box.top, bottom: box.bottom, width: box.width } });
      }, 400);
    };
    document.addEventListener("selectionchange", look);
    return () => {
      clearTimeout(wait);
      document.removeEventListener("selectionchange", look);
    };
  }, [text, onPick]);

  useEffect(() => {
    if (speaking === null) return;
    root.current?.querySelector(`[data-s="${speaking}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [speaking]);

  return (
    <div ref={root}>
      {parts.map((p) => (
        <p key={p.start} className="mb-[1em]">
          {p.bits.map((b) => (
            <span
              key={b.start}
              data-o={b.start}
              data-s={b.sentence}
              onClick={b.mark ? () => window.getSelection()?.isCollapsed !== false && onMark(b.mark!) : undefined}
              onDoubleClick={onSentence && speaking !== null ? () => onSentence(b.sentence) : undefined}
              className="box-decoration-clone rounded-[3px] transition-colors duration-200"
              style={{ backgroundColor: b.sentence === speaking ? "color-mix(in oklab, var(--primary) 28%, transparent)" : b.mark ? INK[b.mark.data.color] : undefined, cursor: b.mark ? "pointer" : undefined, borderBottom: b.mark?.data.type === "note" ? "2px dotted currentColor" : undefined }}
            >
              {text.slice(b.start, b.end)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
});
