"use client";

import type { QuickAddActions, QuickPayActions } from "@/features/quick-pay/actions";
import { QuickEntryForm, type SavedEntry } from "@/features/quick-pay/components/quick-entry-form";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import type { EntryType } from "@/features/quick-pay/validation";

/** Put on this page by the app's payment box (PaymentActivity.java); it closes the box and says on the widget what was saved. */
type BoxWindow = Window & { HubBox?: { postMessage(message: string): void } };

const tellBox = (saved: SavedEntry) => (window as BoxWindow).HubBox?.postMessage(JSON.stringify(saved));

/** Quick Entry's own form inside the box the payment widget opens over the home screen, so it always has every option the page has. */
export function EntryBox({ type, options, actions }: { type: EntryType; options: QuickPayOptions; actions: QuickPayActions & QuickAddActions }) {
  return <QuickEntryForm initialOptions={options} initialEntry={null} startType={type} links={false} actions={actions} onSaved={tellBox} />;
}
