"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { SearchSelect } from "@/components/shared/search-select";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Moon, Plus, RotateCcw, Sun, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { applyTheme, currentTheme, useNow } from "@/components/layout/header-tools";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAssistantPlace } from "@/features/assistant/store";
import type { SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { cn } from "@/lib/utils";
import type { saveProfileAction } from "../actions";
import { DATE_FORMATS, DATE_FORMAT_LABEL, DEFAULT_PRIMARY, DEFAULT_SURFACE, FOOTER_PER_PAGE, MAX_LOGO_LENGTH, formatClock, formatDateWith, formatTimeWith, modeNow, type GeneralSettings, themeColors } from "../model";
import type { ProfileData } from "../server";

export interface GeneralPage {
  href: string;
  title: string;
}

const selectClass = "h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-72 sm:text-sm";
const row = "flex flex-col gap-1.5 text-sm font-medium sm:flex-row sm:items-center sm:justify-between";

/** Ready-made pairs of colours (the first is the built-in violet and white). */
const PRESETS: { name: string; primary: string; surface: string }[] = [
  { name: "Violet", primary: DEFAULT_PRIMARY, surface: DEFAULT_SURFACE },
  { name: "Ocean", primary: "#2563eb", surface: "#ffffff" },
  { name: "Teal", primary: "#0d9488", surface: "#f8fffe" },
  { name: "Forest", primary: "#15803d", surface: "#fbfdf8" },
  { name: "Sunset", primary: "#ea580c", surface: "#fffaf5" },
  { name: "Rose", primary: "#e11d48", surface: "#fff8f9" },
  { name: "Slate", primary: "#334155", surface: "#f8fafc" },
  { name: "Gold", primary: "#b45309", surface: "#fffdf5" },
];

/**
 * Settings > General: your details, the page you land on, the app's two colours and light or dark mode, how dates and times
 * are written (the header clock follows), whether the Assistant starts on, the phone footer's pages and your own logo.
 */
export function GeneralSettingsSection({
  settings,
  profile,
  pages,
  actions,
  saveProfile,
  onSaved,
}: {
  settings: GeneralSettings;
  profile: ProfileData;
  /** The pages you can open (your plan's), with the names you see in the menu. */
  pages: readonly GeneralPage[];
  actions: SettingsFormActions;
  saveProfile: typeof saveProfileAction;
  onSaved: (s: QuickPaySettingsData) => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<GeneralSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const titleOf = (href: string) => pages.find((p) => p.href === href)?.title ?? href;

  async function save() {
    setSaving(true);
    setError(null);
    // Unless the mode or the timer was changed here, the moon button's last pick stays: it may be newer than this form.
    const { mode, timer } = draft.theme;
    const modeChanged = mode !== settings.theme.mode || JSON.stringify(timer) !== JSON.stringify(settings.theme.timer);
    const live = currentTheme();
    const theme = { ...draft.theme, ...(modeChanged ? { modeAt: 0 } : { mode: live.mode, modeAt: live.modeAt }) };
    const result = await actions.save({ section: "general", value: { ...draft, theme }, scope: "quick-entry" });
    setSaving(false);
    if (!result.ok) return setError(result.error);
    const saved = result.settings.general;
    setDraft(saved);
    onSaved(result.settings);
    // This device follows straight away: the mode, the Assistant (when its default changed) and the colours (a fresh render).
    applyTheme(saved.theme);
    if (saved.assistantDefault !== settings.assistantDefault) useAssistantPlace.getState().setShown(saved.assistantDefault);
    router.refresh();
    toast.success("General settings saved.");
  }
  async function reset() {
    setSaving(true);
    setError(null);
    const result = await actions.reset({ section: "general", scope: "quick-entry" });
    setSaving(false);
    if (!result.ok) return setError(result.error);
    setDraft(result.settings.general);
    onSaved(result.settings);
    applyTheme(result.settings.general.theme);
    router.refresh();
    toast.success("General settings are back to the defaults.");
  }

  return (
    <div className="space-y-4 pb-20">
      <ProfileCard initial={profile} saveProfile={saveProfile} />

      <Card>
        <CardHeader>
          <CardTitle>Start page</CardTitle>
          <CardDescription>The page that opens after you sign in, and when you tap the logo.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className={row}>
            Open after login
            <SearchSelect aria-label="Page that opens after login" value={draft.landingPage} onChange={(e) => setDraft({ ...draft, landingPage: e.target.value })} className={selectClass}>
              {pages.map((p) => (
                <option key={p.href} value={p.href}>
                  {p.title}
                </option>
              ))}
            </SearchSelect>
          </div>
        </CardContent>
      </Card>

      <ThemeCard theme={draft.theme} timeFormat={draft.timeFormat} onChange={(theme) => setDraft({ ...draft, theme })} />

      <Card>
        <CardHeader>
          <CardTitle>Date and time format</CardTitle>
          <CardDescription>How the clock in the header writes the date and time (India time).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={row}>
            Date
            <SearchSelect aria-label="Date format" value={draft.dateFormat} onChange={(e) => setDraft({ ...draft, dateFormat: e.target.value as GeneralSettings["dateFormat"] })} className={selectClass}>
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {DATE_FORMAT_LABEL[f]}
                </option>
              ))}
            </SearchSelect>
          </div>
          <div className={row}>
            Time
            <div role="radiogroup" aria-label="Time format" className="flex w-fit gap-1 rounded-xl bg-muted p-1">
              {(
                [
                  ["12", "12-hour (10:15 PM)"],
                  ["24", "24-hour (22:15)"],
                ] as const
              ).map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={draft.timeFormat === value} onClick={() => setDraft({ ...draft, timeFormat: value })} className={cn("h-9 rounded-lg px-3 text-sm font-semibold", draft.timeFormat === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background")}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
            <Checkbox checked={draft.showSeconds} onCheckedChange={(v) => setDraft({ ...draft, showSeconds: v === true })} />
            Show seconds
          </label>
          <ClockPreview format={draft} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assistant</CardTitle>
          <CardDescription>Whether the Assistant button is shown when the app opens. You can still turn it on or off any time from the side menu.</CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Assistant by default" className="flex w-fit gap-1 rounded-xl bg-muted p-1">
            {(
              [
                [false, "Off by default"],
                [true, "On by default"],
              ] as const
            ).map(([value, label]) => (
              <button key={label} type="button" role="radio" aria-checked={draft.assistantDefault === value} onClick={() => setDraft({ ...draft, assistantDefault: value })} className={cn("h-9 rounded-lg px-4 text-sm font-semibold", draft.assistantDefault === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background")}>
                {label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <FooterCard perPage={draft.footerPerPage} onPerPage={(footerPerPage) => setDraft({ ...draft, footerPerPage })} chosen={draft.footerPages} pages={pages} titleOf={titleOf} onChange={(footerPages) => setDraft({ ...draft, footerPages })} />

      <LogoCard logo={draft.logo} onChange={(logo) => setDraft({ ...draft, logo })} />

      {/* Save bar, kept in view while scrolling */}
      <div className="sticky bottom-[calc(var(--footer-h,0px)+0.75rem)] z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur">
        <Button type="button" onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? <Loader2 className="animate-spin" /> : null}
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setDraft(settings)} disabled={!dirty || saving}>
          Undo changes
        </Button>
        <Button type="button" variant="ghost" onClick={() => void reset()} disabled={saving}>
          <RotateCcw /> Reset to defaults
        </Button>
        {error ? (
          <p role="alert" className="w-full text-sm text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{dirty ? "You have changes that are not saved yet." : "Saved. Applies on every device you sign in on."}</p>
        )}
      </div>
    </div>
  );
}

function ProfileCard({ initial, saveProfile }: { initial: ProfileData; saveProfile: typeof saveProfileAction }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  async function save() {
    setSaving(true);
    setError(null);
    const result = await saveProfile(draft);
    setSaving(false);
    if (!result.ok) return setError(result.error);
    setSaved(result.profile);
    setDraft(result.profile);
    router.refresh();
    toast.success("Your details are saved.");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your details</CardTitle>
        <CardDescription>Your name (shown in the account menu), date of birth and phone number.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className={row}>
          <label htmlFor="g-name">Name</label>
          <Input id="g-name" value={draft.fullName} maxLength={80} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} className="h-10 text-base sm:w-72 sm:text-sm" />
        </div>
        <div className={row}>
          <label htmlFor="g-dob">Date of birth</label>
          <Input id="g-dob" type="date" max={today} value={draft.dob} onChange={(e) => setDraft({ ...draft, dob: e.target.value })} className="h-10 text-base sm:w-72 sm:text-sm" />
        </div>
        <div className={row}>
          <label htmlFor="g-phone">Phone number</label>
          <Input id="g-phone" type="tel" inputMode="tel" placeholder="+91 98765 43210" maxLength={16} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="h-10 text-base sm:w-72 sm:text-sm" />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="button" onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? <Loader2 className="animate-spin" /> : null}
          {saving ? "Saving…" : "Save details"}
        </Button>
      </CardContent>
    </Card>
  );
}

function ThemeCard({ theme, timeFormat, onChange }: { theme: GeneralSettings["theme"]; timeFormat: GeneralSettings["timeFormat"]; onChange: (t: GeneralSettings["theme"]) => void }) {
  // The same colours the app itself will use, so the preview is what you get.
  const look = themeColors(theme);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Colour theme</CardTitle>
        <CardDescription>Two colours: one in place of violet (buttons, highlights, the selected menu item) and one in place of white (the page and cards). The whole app follows, on the computer and on the phone. Night mode can also be switched with the moon button in the header, or by itself at the times you choose.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2" aria-label="Ready-made colours">
          {PRESETS.map((p) => {
            const on = p.primary === theme.primary && p.surface === theme.surface;
            return (
              <button key={p.name} type="button" aria-pressed={on} onClick={() => onChange({ ...theme, primary: p.primary, surface: p.surface })} className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium", on ? "border-primary ring-2 ring-primary/40" : "hover:bg-muted")}>
                <span aria-hidden className="flex">
                  <span className="size-4 rounded-full border" style={{ background: p.primary }} />
                  <span className="-ml-1.5 size-4 rounded-full border" style={{ background: p.surface }} />
                </span>
                {p.name}
              </button>
            );
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ColorField label="Main colour (in place of violet)" value={theme.primary} onChange={(primary) => onChange({ ...theme, primary })} />
          <ColorField label="Background colour (in place of white)" value={theme.surface} onChange={(surface) => onChange({ ...theme, surface })} />
        </div>
        <div className={row}>
          Mode
          <div role="radiogroup" aria-label="Light mode, night mode or by timer" className="flex w-fit gap-1 rounded-xl bg-muted p-1">
            {(
              [
                ["light", "Light"],
                ["dark", "Night"],
                ["timer", "Timer"],
              ] as const
            ).map(([value, label]) => {
              const on = value === (theme.timer.on ? "timer" : theme.mode);
              return (
                <button key={value} type="button" role="radio" aria-checked={on} onClick={() => onChange(value === "timer" ? { ...theme, timer: { ...theme.timer, on: true } } : { ...theme, mode: value, timer: { ...theme.timer, on: false } })} className={cn("h-9 rounded-lg px-4 text-sm font-semibold", on ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background")}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        {theme.timer.on ? <ThemeTimer timer={theme.timer} timeFormat={timeFormat} onChange={(timer) => onChange({ ...theme, timer })} /> : null}
        {/* A small preview drawn with the chosen colours */}
        <div className="overflow-hidden rounded-xl border" style={{ background: theme.surface }} aria-label="Preview">
          <div className="flex items-center gap-2 px-3 py-2" style={{ background: look.header }}>
            <span className="size-5 rounded-md" style={{ background: look.primary }} />
            <span className="text-sm font-semibold" style={{ color: look.ink }}>
              Preview
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 p-3">
            <span className="rounded-lg px-3 py-1.5 text-sm font-semibold" style={{ background: look.primary, color: look.onPrimary }}>
              Save
            </span>
            <span className="rounded-lg px-3 py-1.5 text-sm" style={{ background: look.accent, color: look.ink }}>
              Selected item
            </span>
            <span className="text-sm" style={{ color: look.mutedInk }}>
              Small words
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/** From what time to what time night mode and day mode run. Each ends when the other starts, so changing one end moves the other. */
function ThemeTimer({ timer, timeFormat, onChange }: { timer: GeneralSettings["theme"]["timer"]; timeFormat: GeneralSettings["timeFormat"]; onChange: (t: GeneralSettings["theme"]["timer"]) => void }) {
  const now = useNow();
  const same = timer.nightFrom === timer.dayFrom;
  const mode = now && !same ? modeNow({ mode: "light", modeAt: 0, timer }, now) : null;
  const rows = [
    { name: "Night mode", icon: Moon, from: "nightFrom", to: "dayFrom" },
    { name: "Day mode", icon: Sun, from: "dayFrom", to: "nightFrom" },
  ] as const;
  const box = (label: string, key: "nightFrom" | "dayFrom") => (
    <Input type="time" aria-label={label} value={timer[key]} onChange={(e) => e.target.value && onChange({ ...timer, [key]: e.target.value.slice(0, 5) })} className="h-10 w-full min-w-0 text-base sm:w-34 sm:text-sm" />
  );
  return (
    <div className="space-y-4 rounded-xl border p-3 sm:p-4">
      {rows.map(({ name, icon: Icon, from, to }) => (
        <div key={name} className="flex flex-col gap-1.5 text-sm font-medium sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <Icon className="size-4 text-muted-foreground" aria-hidden /> {name}
          </span>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex">
            {box(`${name} from`, from)}
            <span className="text-muted-foreground">to</span>
            {box(`${name} to`, to)}
          </div>
        </div>
      ))}
      {same ? (
        <p role="alert" className="text-sm text-destructive">
          Night mode and day mode cannot start at the same time.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {mode ? `By this timer it is ${mode === "dark" ? "night" : "day"} mode now, until ${formatClock(mode === "dark" ? timer.dayFrom : timer.nightFrom, timeFormat)}. ` : ""}
          The two always meet, so changing one also moves the other. The moon button still works: it changes the mode until the next switch. Times are India time.
        </p>
      )}
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [typed, setTyped] = useState(value);
  // A colour picked with the picker (or a ready-made pair) replaces what was typed.
  const text = /^#[0-9a-fA-F]{6}$/.test(typed) && typed.toLowerCase() !== value.toLowerCase() ? value : typed;
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border bg-background p-1" />
        <Input
          aria-label={`${label}, as a hex code`}
          value={text}
          maxLength={7}
          onChange={(e) => {
            setTyped(e.target.value);
            if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          className="h-10 w-28 font-mono text-base sm:text-sm"
        />
      </div>
    </div>
  );
}

function ClockPreview({ format }: { format: Pick<GeneralSettings, "dateFormat" | "timeFormat" | "showSeconds"> }) {
  const now = useNow();
  return (
    <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
      The header clock will show: <span className="font-semibold tabular-nums">{now ? `${formatDateWith(now, format.dateFormat)} ${formatTimeWith(now, format.timeFormat, format.showSeconds)}` : "…"}</span>
    </p>
  );
}

function FooterCard({ perPage, onPerPage, chosen, pages, titleOf, onChange }: { perPage: number; onPerPage: (n: number) => void; chosen: string[]; pages: readonly GeneralPage[]; titleOf: (href: string) => string; onChange: (pages: string[]) => void }) {
  const [adding, setAdding] = useState("");
  const left = pages.filter((p) => !chosen.includes(p.href));
  const move = (i: number, delta: -1 | 1) => {
    const next = [...chosen];
    const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Phone footer</CardTitle>
        <CardDescription>The pages in the bar at the bottom of the screen on a phone, in this order. Those shown share the width evenly; swipe the bar for the rest. With none chosen, the footer shows a built-in set.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5 text-sm">
          <span className="block font-medium">Pages shown at a time</span>
          <ChoiceControl label="Pages shown at a time" choices={FOOTER_PER_PAGE.map((n) => ({ value: String(n), label: String(n) }))} value={String(perPage)} onChange={(n) => onPerPage(Number(n))} />
        </div>
        {chosen.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pages chosen yet: the built-in set is used.</p>
        ) : (
          <ol className="divide-y rounded-xl border" aria-label="Footer pages">
            {chosen.map((href, i) => (
              <li key={href} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="w-5 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{titleOf(href)}</span>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${titleOf(href)} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${titleOf(href)} down`} disabled={i === chosen.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${titleOf(href)} from the footer`} onClick={() => onChange(chosen.filter((x) => x !== href))}>
                  <X />
                </Button>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <SearchSelect aria-label="Page to add to the footer" value={adding} onChange={(e) => setAdding(e.target.value)} className={selectClass}>
            <option value="">Choose a page to add…</option>
            {left.map((p) => (
              <option key={p.href} value={p.href}>
                {p.title}
              </option>
            ))}
          </SearchSelect>
          <Button
            type="button"
            variant="outline"
            disabled={!adding}
            onClick={() => {
              onChange([...chosen, adding]);
              setAdding("");
            }}
          >
            <Plus /> Add
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Reads a picture, crops it to a square in the middle and shrinks it to 128 × 128, as a PNG data URL. */
function shrinkPicture(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no canvas"));
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("unreadable"));
    };
    img.src = url;
  });
}

function LogoCard({ logo, onChange }: { logo: string; onChange: (logo: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast.error("Choose a PNG, JPG or WebP picture.");
    if (file.size > 10 * 1024 * 1024) return toast.error("Choose a picture under 10 MB.");
    setBusy(true);
    try {
      const data = await shrinkPicture(file);
      if (data.length > MAX_LOGO_LENGTH) return toast.error("That picture is too detailed. Try a simpler one.");
      onChange(data);
    } catch {
      toast.error("That picture could not be read.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Logo</CardTitle>
        <CardDescription>Upload a picture to use in place of the app&apos;s logo in the side menu. It is cropped to a square.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="rounded-xl border bg-sidebar px-4 py-3">
          <Logo src={logo || undefined} />
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Choose a logo picture" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {logo ? "Change logo" : "Upload logo"}
        </Button>
        {logo ? (
          <Button type="button" variant="ghost" onClick={() => onChange("")}>
            <Trash2 /> Use the built-in logo
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
