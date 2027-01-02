"use client";

import { SettingCheck } from "@/features/life/components/label-list-editor";
import type { ReadingSettings } from "../model";
import { Panel } from "./bits";
import { CompanionSettings, LookSettings, UnlockSettings, VoiceSettings } from "./settings-parts";
import { useReadingSettings } from "./use-settings";

export function ReadingSettingsView({ initial, smart }: { initial: ReadingSettings; smart: boolean }) {
  const [s, change] = useReadingSettings(initial);
  const part = { s, change };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Panel title="How pages open">
          <UnlockSettings {...part} />
          <p className="text-xs text-muted-foreground">This is what a new book starts with. A book already opened keeps its own plan: change it from the book itself.</p>
        </Panel>
        <Panel title="Turned on for a new book">
          <SettingCheck checked={s.aloud} onChange={(aloud) => change({ aloud })}>
            Read aloud
          </SettingCheck>
          <SettingCheck checked={s.companion} onChange={(companion) => change({ companion })}>
            AI companion
          </SettingCheck>
        </Panel>
        <Panel title="AI companion">
          <CompanionSettings {...part} />
          <p className="text-xs text-muted-foreground">{smart ? "Claude answers. The pages you have reached and your messages are sent to it; locked pages never are." : "The free companion answers. It works only from the lines of your book and simple rules. For real conversation, this site needs a paid Claude key."}</p>
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel title="Read aloud">
          <VoiceSettings {...part} />
        </Panel>
        <Panel title="The page">
          <LookSettings {...part} />
        </Panel>
      </div>
      <p className="text-xs text-muted-foreground lg:col-span-2">Changes are saved by themselves and follow you to your other devices. Each device has its own voices, so a voice chosen on one may sound different on another.</p>
    </div>
  );
}
