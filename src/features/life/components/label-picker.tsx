"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { offered, switchLabelIds, type Label } from "../labels";

const NONE = "__none";

/**
 * Chooses one label from a list kept in Settings, with the control the app uses everywhere: a toggle for two choices, three
 * buttons for three, and for more a dropdown with a Quick Switch button that moves through the labels ticked "Switch" in
 * Settings, in their order. Turned-off labels are left out, except the one already chosen.
 */
export function LabelPicker({ list, value, onChange, label, none = "None" }: { list: readonly Label[]; value: string; onChange: (id: string) => void; label: string; /** The "no label" choice; null when one must be chosen. */ none?: string | null }) {
  const choices = [...(none !== null ? [{ value: NONE, label: none }] : []), ...offered(list, value).map((l) => ({ value: l.id, label: l.name }))];
  const order = switchLabelIds(list);
  return <ChoiceControl label={label} choices={choices} value={value || (none !== null ? NONE : (choices[0]?.value ?? NONE))} onChange={(v) => onChange(v === NONE ? "" : v)} switchOrder={order.length > 0 ? order : undefined} className="w-full [&>select]:flex-1" />;
}
