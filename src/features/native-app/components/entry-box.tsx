"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { QuickAddActions, QuickPayActions } from "@/features/quick-pay/actions";
import { QuickEntryForm, type SavedEntry } from "@/features/quick-pay/components/quick-entry-form";
import { istDateOf } from "@/features/quick-pay/datetime";
import { bankInSms, readPaymentSms } from "@/features/quick-pay/payment-sms";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import type { EntryType } from "@/features/quick-pay/validation";

/** Put on this page by the app's payment box (PaymentActivity.java); it closes the box and says on the widget what was saved. */
type BoxWindow = Window & { HubBox?: { postMessage(message: string): void } };

const tellBox = (saved: SavedEntry) => (window as BoxWindow).HubBox?.postMessage(JSON.stringify(saved));

/** The SMS shared to the app. It comes after the # of the address, the part a browser never sends to the server. */
const SHARED = "#sms=";
const subscribe = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};
const sharedHash = () => (window.location.hash.startsWith(SHARED) ? window.location.hash : "");

function textOf(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(SHARED.length));
  } catch {
    return "";
  }
}

/** Quick Entry's own form inside the box the payment widget opens over the home screen, so it always has every option the page has. */
export function EntryBox({ type, options, actions }: { type: EntryType; options: QuickPayOptions; actions: QuickPayActions & QuickAddActions }) {
  const hash = useSyncExternalStore(subscribe, sharedHash, () => "");
  const text = textOf(hash);
  const paid = useMemo(() => (text ? readPaymentSms(text, istDateOf(new Date())) : null), [text]);
  return (
    <>
      {hash ? (
        <p role="status" className="mb-2 text-sm text-muted-foreground">
          {paid ? `From your SMS${paid.payee ? `: paid to ${paid.payee}` : ""}. Add the reason and category.` : "No payment was found in that message. Type the amount here."}
        </p>
      ) : null}
      {/* A new form for each shared SMS, so nothing of the one before stays in it. */}
      <QuickEntryForm
        key={hash}
        initialOptions={options}
        initialEntry={null}
        startType={type}
        prefill={paid ? { reason: "", amountPaise: paid.amountPaise, date: paid.date, accountId: bankInSms(text, options.banks) } : undefined}
        links={false}
        actions={actions}
        onSaved={tellBox}
      />
    </>
  );
}
