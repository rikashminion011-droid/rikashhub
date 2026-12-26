import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { hasDarkSurface, themeCss } from "@/features/general/model";
import { getGeneral } from "@/features/general/server";
import { EntryBox } from "@/features/native-app/components/entry-box";
import { addCategoryAction, assignReasonAction, deleteEntryAction, getEntryAction, getOptionsAction, getRecentCreditsAction, saveEntryAction, saveTransferAction } from "@/features/quick-pay/actions";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import { addPersonAction } from "@/features/users/actions";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Payment entry" };

/** The Quick Entry form alone, without the app's menu and header: what the phone's payment widget opens over the home screen. */
export default async function PaymentBoxPage({ searchParams }: PageProps<"/quick-pay/box">) {
  const user = await requireUser();
  const { type } = await searchParams;
  const db = getPrisma();
  const general = await getGeneral(db, user.id);
  let options: QuickPayOptions;
  try {
    await ensureUserSetup(db, user);
    options = await getQuickPayOptions(db, user.id);
  } catch (error) {
    console.error("[payment-box] could not load from the database", error);
    return <DatabaseUnavailable />;
  }
  const css = themeCss(general.theme);
  return (
    <main className="px-4 pt-1 pb-3">
      {css ? <style data-dark-surface={hasDarkSurface(general.theme) ? "" : undefined}>{css}</style> : null}
      <EntryBox
        type={type === "CREDIT" ? "CREDIT" : "DEBIT"}
        options={options}
        actions={{
          saveEntry: saveEntryAction,
          deleteEntry: deleteEntryAction,
          getEntry: getEntryAction,
          getRecentCredits: getRecentCreditsAction,
          getOptions: getOptionsAction,
          saveTransfer: saveTransferAction,
          addCategory: addCategoryAction,
          addPerson: addPersonAction,
          assignReason: assignReasonAction,
        }}
      />
    </main>
  );
}
