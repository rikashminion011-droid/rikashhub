import type { Metadata } from "next";
import { BreakView } from "@/features/break/components/break-view";

export const metadata: Metadata = { title: "Break", robots: { index: false } };

/**
 * The Break games with nothing from the account in the page, so the installed app can keep a copy for when there is no internet
 * (public/sw.js). Scores wait in this browser and are saved the next time the Break page is opened.
 */
export default function PlayPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5">
      <p className="mb-4 rounded-xl border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        These games work without internet. Scores are saved the next time you open Break online. {/* A full load, so the installed app decides what can be shown. */}
        <a href="/break" className="font-medium text-primary underline-offset-4 hover:underline">
          Open My Hub
        </a>
      </p>
      <BreakView account={null} />
    </main>
  );
}
