"use client";

import { Fingerprint, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SectionCard } from "@/features/quick-pay/components/settings-sections";
import { LOCK_AGAIN, lockOptions, type PhoneLock } from "../lock";
import { canLockPhone, isPhoneApp, readPhoneLock, savePhoneLock } from "../phone";

interface Page {
  href: string;
  title: string;
}

/** Settings > App Lock: what this phone covers until your fingerprint opens it. Kept on the phone, not with your account. */
export function LockSettingsSection({ pages }: { pages: Page[] }) {
  const [state, setState] = useState<"loading" | "browser" | "old" | "failed" | PhoneLock>("loading");

  useEffect(() => {
    let here = true;
    const read = async () => (!isPhoneApp() ? "browser" : !canLockPhone() ? "old" : await readPhoneLock());
    void read()
      .catch((error) => {
        console.error("[lock] could not read", error);
        return "failed" as const;
      })
      .then((s) => here && setState(s));
    return () => {
      here = false;
    };
  }, []);

  if (typeof state === "object") return <LockForm pages={pages} saved={state} onSaved={setState} />;
  return (
    <SectionCard title="App Lock" description="Open My Hub, or only the pages you choose, with your fingerprint." footer={null}>
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        {state === "loading" ? <Loader2 className="size-5 shrink-0 animate-spin" /> : <Fingerprint className="size-5 shrink-0" />}
        <span>
          {state === "loading" ? "Reading this phone’s lock…" : null}
          {state === "browser" ? "This works in the My Hub app on an Android phone. Open this page in the app to set it up." : null}
          {state === "old" ? (
            <>
              This needs app version 1.9. Tap your picture at the top, choose <b>Install app</b> to get the new app file, then come back here.
            </>
          ) : null}
          {state === "failed" ? "The phone did not answer. Close the app and open it again." : null}
        </span>
      </p>
    </SectionCard>
  );
}

export function LockForm({ pages, saved, onSaved }: { pages: Page[]; saved: PhoneLock; onSaved: (lock: PhoneLock) => void }) {
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const now = lockOptions(draft, pages.map((p) => p.href));
  const dirty = JSON.stringify(now) !== JSON.stringify(lockOptions(saved, pages.map((p) => p.href)));
  const all = now.pages.length === pages.length;

  const save = async () => {
    setSaving(true);
    try {
      if (await savePhoneLock(now)) {
        onSaved({ ...draft, pages: now.pages });
        toast.success(now.whole ? "The whole app is locked with your fingerprint." : now.pages.length ? `${now.pages.length} ${now.pages.length === 1 ? "page is" : "pages are"} locked with your fingerprint.` : "App Lock is off.");
      } else toast.error("Not changed: the phone did not confirm it is you.");
    } catch (error) {
      console.error("[lock] could not save", error);
      toast.error("Could not change the lock. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title="App Lock"
      description="Choose what opens only with your fingerprint. Your phone’s own PIN or pattern also works. These choices are for this phone only."
      footer={
        <>
          <Button type="button" onClick={save} disabled={!dirty || saving || (!draft.secure && (now.whole || now.pages.length > 0))}>
            {saving ? <Loader2 className="animate-spin" /> : <Fingerprint />} Save changes
          </Button>
          {dirty ? (
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setDraft(saved)}>
              Cancel
            </Button>
          ) : null}
        </>
      }
    >
      {!draft.secure ? (
        <p role="alert" className="rounded-xl border p-3 text-sm">
          This phone has no screen lock. Add a PIN, pattern or fingerprint in the phone’s own settings first, then open this page again.
        </p>
      ) : null}

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3">
        <Checkbox className="mt-0.5" checked={draft.whole} onCheckedChange={(on) => setDraft({ ...draft, whole: on === true })} />
        <span>
          <span className="block text-sm font-semibold">Lock the whole app</span>
          <span className="block text-sm text-muted-foreground">Every page asks, as soon as you open My Hub.</span>
        </span>
      </label>

      <fieldset disabled={draft.whole} className="space-y-2">
        <legend className="sr-only">Pages to lock</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Or lock only these pages</p>
          {!draft.whole ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft({ ...draft, pages: all ? [] : pages.map((p) => p.href) })}>
              {all ? "Clear all" : "Select all"}
            </Button>
          ) : null}
        </div>
        {draft.whole ? <p className="text-sm text-muted-foreground">All pages are locked with the whole app. Your ticks are kept for when you turn that off.</p> : null}
        <div className={draft.whole ? "grid gap-x-4 opacity-50 sm:grid-cols-2" : "grid gap-x-4 sm:grid-cols-2"}>
          {pages.map((p) => (
            <label key={p.href} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <Checkbox
                disabled={draft.whole}
                checked={draft.pages.includes(p.href)}
                onCheckedChange={(on) => setDraft({ ...draft, pages: on === true ? [...draft.pages, p.href] : draft.pages.filter((h) => h !== p.href) })}
              />
              {p.title}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <p className="text-sm font-semibold">Ask again</p>
        <SearchSelect aria-label="Ask again" value={String(draft.after)} onChange={(e) => setDraft({ ...draft, after: Number(e.target.value) })} className="h-10 w-full rounded-md border bg-background px-3 text-sm sm:w-64">
          {LOCK_AGAIN.map((o) => (
            <option key={o.seconds} value={o.seconds}>
              {o.label}
            </option>
          ))}
        </SearchSelect>
        <p className="text-sm text-muted-foreground">Counted from when you leave the locked page or the app.</p>
      </div>

      <p className="text-sm text-muted-foreground">Widgets, notifications and Ask Assistant can still show details from a locked page. In a browser, only your sign-in protects My Hub.</p>
    </SectionCard>
  );
}
