"use client";

import { Loader2, Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Field, selectClass } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { playAmbient } from "../ambient";
import { AMBIENT, AMBIENT_LABEL, FONTS, FONT_INFO, LOOKS, LOOK_LABEL, MODES, MODE_INFO, STRICTNESS, STRICTNESS_INFO, STYLES, STYLE_LABEL, UNLOCKS, UNLOCK_INFO, WORDS_PER_PAGE, secondsNeeded, type Ambient, type ReadingSettings } from "../model";
import { accentOf, canSpeak, hush, listVoices, speak, type VoiceInfo } from "../speech";
import { Choices, Slider } from "./bits";
import type { ChangeSettings } from "./use-settings";

interface Part {
  s: ReadingSettings;
  change: ChangeSettings;
}
const SAMPLE = "“Are you ready?” she asked softly. The old door opened, and the story began.";

export function UnlockSettings({ s, change }: Part) {
  const time = secondsNeeded(WORDS_PER_PAGE, s);
  return (
    <div className="space-y-4">
      <Choices label="How pages open" value={s.unlock} onChange={(unlock) => change({ unlock })} options={UNLOCKS.map((id) => ({ id, ...UNLOCK_INFO[id] }))} />
      <Slider label="Your reading speed" value={s.wpm} min={60} max={500} step={10} show={`${s.wpm} words a minute`} onChange={(wpm) => change({ wpm })} />
      <div className="space-y-1.5">
        <p className="text-sm">How strict the lock is</p>
        <Choices label="How strict the lock is" columns="grid-cols-3" value={s.strictness} onChange={(strictness) => change({ strictness })} options={STRICTNESS.map((id) => ({ id, label: STRICTNESS_INFO[id].label, about: STRICTNESS_INFO[id].about }))} />
      </div>
      <p className="text-xs text-muted-foreground">A full page then opens the next after about {time < 60 ? `${time} seconds` : `${Math.floor(time / 60)} min ${time % 60 ? `${time % 60} s` : ""}`} of reading.</p>
      <SettingCheck checked={s.askAlways} onChange={(askAlways) => change({ askAlways })}>
        Ask how I want to read every time I open a book (otherwise only the first time)
      </SettingCheck>
      <SettingCheck checked={s.askNext} onChange={(askNext) => change({ askNext })}>
        When I close a book, ask when I will read next
      </SettingCheck>
    </div>
  );
}

export function VoiceSettings({ s, change }: Part) {
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null);
  const [gender, setGender] = useState<"" | "female" | "male">("");
  const [lang, setLang] = useState("");
  const [trying, setTrying] = useState(false);
  useEffect(() => {
    let gone = false;
    void listVoices()
      .catch(() => [])
      .then((v) => !gone && setVoices(v));
    return () => {
      gone = true;
    };
  }, []);
  useEffect(() => () => hush(), []);
  if (!voices) return <Loader2 className="size-5 animate-spin" aria-label="Looking for voices" />;
  if (!canSpeak() || !voices.length) return <p className="text-sm text-muted-foreground">No reading voices were found here. On a computer, use Chrome or Edge. On the phone, the My Hub app needs version 2.0 or later.</p>;
  const langs = [...new Set(voices.map((v) => v.lang))];
  const shown = voices.filter((v) => (!lang || v.lang === lang) && (!gender || v.gender === gender));
  const chosen = voices.find((v) => v.id === s.voice);
  const listed = chosen && !shown.includes(chosen) ? [chosen, ...shown] : shown;
  async function tryIt() {
    if (trying) {
      hush();
      return setTrying(false);
    }
    setTrying(true);
    try {
      await speak(/^(en|)$/.test((chosen?.lang ?? "en").slice(0, 2)) ? SAMPLE : chosen!.lang.startsWith("ta") ? "வணக்கம். கதை இப்போது தொடங்குகிறது." : SAMPLE, s);
    } catch (error) {
      toast.error((error as Error).message);
    }
    setTrying(false);
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Language and accent">
          <SearchSelect value={lang} onChange={(e) => setLang(e.target.value)} className={selectClass}>
            <option value="">All ({voices.length} voices)</option>
            {langs.map((l) => (
              <option key={l} value={l}>
                {accentOf(l)}
              </option>
            ))}
          </SearchSelect>
        </Field>
        <Field label="Voice type">
          <SearchSelect value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} className={selectClass}>
            <option value="">All</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </SearchSelect>
        </Field>
      </div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Voice">
            <SearchSelect value={s.voice} onChange={(e) => change({ voice: e.target.value })} className={selectClass}>
              <option value="">The device&apos;s own choice</option>
              {listed.map((v) => (
                <option key={v.id} value={v.id}>
                  {`${v.name} · ${accentOf(v.lang)}${v.gender ? ` · ${v.gender === "female" ? "Female" : "Male"}` : ""}`}
                </option>
              ))}
            </SearchSelect>
          </Field>
        </div>
        <Button type="button" variant="outline" className="h-9" onClick={() => void tryIt()}>
          {trying ? <Square /> : <Play />} {trying ? "Stop" : "Hear it"}
        </Button>
      </div>
      {gender && !shown.length ? <p className="text-xs text-muted-foreground">No voice here says it is {gender}. Choose All and listen to them.</p> : null}
      <Choices label="Way of reading" columns="grid-cols-2 sm:grid-cols-3" value={s.style} onChange={(style) => change({ style })} options={STYLES.map((id) => ({ id, label: STYLE_LABEL[id] }))} />
      <Slider label="Speed" value={s.rate} min={0.5} max={2.5} step={0.1} show={`${s.rate.toFixed(1)}×`} onChange={(rate) => change({ rate })} />
      <Slider label="Pitch" value={s.pitch} min={0.5} max={2} step={0.05} show={s.pitch === 1 ? "Normal" : s.pitch < 1 ? "Lower" : "Higher"} onChange={(pitch) => change({ pitch })} />
      <Slider label="Volume" value={s.volume} min={0} max={1} step={0.05} show={`${Math.round(s.volume * 100)}%`} onChange={(volume) => change({ volume })} />
      <SettingCheck checked={s.autoTurn} onChange={(autoTurn) => change({ autoTurn })}>
        Turn the page by itself
      </SettingCheck>
    </div>
  );
}

export function LookSettings({ s, change, quiet = false }: Part & { /** Its page already plays the background sound. */ quiet?: boolean }) {
  const [test, setTest] = useState<Ambient>("none");
  useEffect(() => {
    if (quiet || test === "none") return;
    const sound = playAmbient(test, s.ambientVolume);
    const end = setTimeout(() => setTest("none"), 6000);
    return () => {
      clearTimeout(end);
      sound.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a short sample: a change of volume is heard in the next one
  }, [test, quiet]);
  return (
    <div className="space-y-3">
      <Choices label="Page colour" columns="grid-cols-2 sm:grid-cols-4" value={s.look} onChange={(look) => change({ look })} options={LOOKS.map((id) => ({ id, label: LOOK_LABEL[id] }))} />
      <div role="radiogroup" aria-label="Letters" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FONTS.map((f) => (
          <button key={f} type="button" role="radio" aria-checked={s.font === f} onClick={() => change({ font: f })} style={{ fontFamily: FONT_INFO[f].css }} className={`rounded-xl border px-3 py-2 text-sm ${s.font === f ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted"}`}>
            {FONT_INFO[f].label}
          </button>
        ))}
      </div>
      <Slider label="Letter size" value={s.size} min={14} max={34} step={1} show={`${s.size}`} onChange={(size) => change({ size })} />
      <Slider label="Space between lines" value={s.spacing} min={1.3} max={2.4} step={0.1} show={s.spacing.toFixed(1)} onChange={(spacing) => change({ spacing })} />
      <Slider label="Width of the text" value={s.width} min={40} max={90} step={2} show={`${s.width} letters`} onChange={(width) => change({ width })} />
      <Choices
        label="Background sound"
        columns="grid-cols-3 sm:grid-cols-5"
        value={s.ambient}
        onChange={(ambient) => {
          change({ ambient });
          setTest(ambient);
        }}
        options={AMBIENT.map((id) => ({ id, label: AMBIENT_LABEL[id] }))}
      />
      {s.ambient !== "none" ? <Slider label="Background volume" value={s.ambientVolume} min={0} max={1} step={0.05} show={`${Math.round(s.ambientVolume * 100)}%`} onChange={(ambientVolume) => change({ ambientVolume })} /> : null}
    </div>
  );
}

export function CompanionSettings({ s, change }: Part) {
  return (
    <div className="space-y-3">
      <Choices label="The companion is a" value={s.mode} onChange={(mode) => change({ mode })} options={MODES.map((id) => ({ id, ...MODE_INFO[id] }))} />
      <SettingCheck checked={s.fixEnglish} onChange={(fixEnglish) => change({ fixEnglish })}>
        Gently correct my English, below the message
      </SettingCheck>
      <SettingCheck checked={s.speakReplies} onChange={(speakReplies) => change({ speakReplies })}>
        Say its answers aloud
      </SettingCheck>
    </div>
  );
}
