import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { changeLockAction, createDiaryAction, deleteDiaryAction, openDiaryAction, savePageAction, updateDiaryAction } from "@/features/diary/actions";
import { DiaryView } from "@/features/diary/components/diary-view";
import type { DiaryBook } from "@/features/diary/model";
import { listDiaries } from "@/features/diary/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "My Personal Diary" };

export default async function DiaryPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let diaries: DiaryBook[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    diaries = await listDiaries(db, user.id);
  } catch (error) {
    console.error("[diary] could not load", error);
    return (
      <>
        <PageHeader title="My Personal Diary" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <DiaryView today={today} initial={diaries} actions={{ create: createDiaryAction, update: updateDiaryAction, lock: changeLockAction, remove: deleteDiaryAction, open: openDiaryAction, savePage: savePageAction }} />;
}
