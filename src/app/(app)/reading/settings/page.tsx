import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { ReadingSettingsView } from "@/features/reading/components/settings-view";
import type { ReadingSettings } from "@/features/reading/model";
import { hasClaude } from "@/features/reading/server/companion";
import { getReadingSettings } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Reading Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  let settings: ReadingSettings;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    settings = await getReadingSettings(db, user.id);
  } catch (error) {
    console.error("[reading] could not load Reading Settings", error);
    return (
      <>
        <PageHeader title="Reading Settings" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Reading Settings" />
      <ReadingSettingsView initial={settings} smart={hasClaude()} />
    </>
  );
}
