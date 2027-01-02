import type { Metadata } from "next";
import Link from "next/link";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import {
  addAutopayAction,
  addPortalAction,
  addRecipientAction,
  deleteAutopayAction,
  updateAutopayAction,
  deleteStatementEntryAction,
  deleteUnbilledAction,
  importStatementAction,
  removePortalAction,
  renamePortalAction,
  saveUnbilledBulkAction,
  setCardInfoAction,
  updateStatementEntryAction,
  updateUnbilledAction,
} from "@/features/credit-portal/actions";
import { AutopayTab } from "@/features/credit-portal/components/autopay-tab";
import { listAutopay, type AutopayData } from "@/features/credit-portal/server/autopay";
import { EmiTab } from "@/features/credit-portal/components/emi-tab";
import { listItems } from "@/features/hub/server/service";
import { SourceReminders } from "@/features/reminders/components/source-reminders";
import { listReminders } from "@/features/reminders/server/service";
import { PortalHeader } from "@/features/credit-portal/components/portal-header";
import { StatementTab } from "@/features/credit-portal/components/statement-tab";
import { UnbilledTab } from "@/features/credit-portal/components/unbilled-tab";
import { hdfcUnbilledCycle, isHdfcPortal } from "@/features/credit-portal/model";
import { listPortals, listStatement, listStatementMonths, listUnbilled } from "@/features/credit-portal/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf, monthBounds } from "@/features/quick-pay/datetime";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { cn } from "@/lib/utils";
import { customDefault } from "@/features/quick-pay/settings-model";

export const metadata: Metadata = { title: "Credit Portal" };

const TABS = [
  { key: "unbilled", label: "Unbilled" },
  { key: "statement", label: "Statement" },
  { key: "autopay", label: "Auto Pay" },
  { key: "emi", label: "EMI" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export default async function CreditPortalPage({ searchParams }: PageProps<"/credit-cards">) {
  const user = await requireUser();
  const params = await searchParams;
  const today = istDateOf(new Date());

  // The period: custom From/To, else a month (the current one to begin with).
  const rawFrom = one(params.from);
  const rawTo = one(params.to);
  const rawMonth = one(params.month);
  let range: { from: string | null; to: string | null };
  // Nothing chosen: a month, except for HDFC, whose Unbilled opens on its own 16th to 15th cycle and whose Statement goes by uploaded file (decided once the portal is known).
  const explicit = isDate(rawFrom) || isDate(rawTo) || isMonth(rawMonth) || one(params.all) === "1";
  if (isDate(rawFrom) || isDate(rawTo)) range = { from: isDate(rawFrom) ? rawFrom : null, to: isDate(rawTo) ? rawTo : null };
  else {
    const b = monthBounds(isMonth(rawMonth) ? rawMonth : today.slice(0, 7));
    range = { from: b?.from ?? null, to: b?.to ?? null };
  }
  const tabParam = one(params.tab);
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "unbilled";

  let data;
  let defaultAll = false;
  let customRange: { from: string; to: string } | undefined;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [portals, options] = await Promise.all([listPortals(db, user.id), getQuickPayOptions(db, user.id)]);
    const active = portals.find((p) => p.id === one(params.portal)) ?? portals[0] ?? null;
    // All time (chosen here, or the page's saved default): every line, with no date limit.
    defaultAll = options.settings.dates.creditPortal.general === "all";
    // Custom dates saved as the default replace the month (and HDFC's billing cycle) when nothing is chosen here.
    customRange = customDefault(options.settings.dates.creditPortal, today);
    if (!isDate(rawFrom) && !isDate(rawTo) && (one(params.all) === "1" || (defaultAll && !isMonth(rawMonth)))) range = { from: null, to: null };
    else if (!explicit && customRange) range = customRange;
    else if (!explicit && active && isHdfcPortal(active.name)) range = hdfcUnbilledCycle(today);
    // HDFC's Statement is shown by uploaded file (?stmt=2026-11, or all), not by date. It opens on the newest one.
    const byFile = active !== null && tab === "statement" && isHdfcPortal(active.name);
    const months = byFile ? await listStatementMonths(db, user.id, active.id) : null;
    const wanted = one(params.stmt);
    const stmt = !months ? null : months.includes(wanted) ? wanted : wanted === "all" || (!wanted && defaultAll) ? "all" : (months[0] ?? "all");
    if (byFile) range = { from: null, to: null };
    const [unbilled, statement] = active
      ? await Promise.all([tab === "unbilled" ? listUnbilled(db, user.id, active.id, range) : Promise.resolve([]), tab === "statement" ? listStatement(db, user.id, active.id, range, stmt === "all" ? null : stmt) : Promise.resolve(null)])
      : [[], null];
    const autopay: AutopayData | null = active && tab === "autopay" ? await listAutopay(db, user.id, active.id) : null;
    const [emis, reminders] = await Promise.all([tab === "emi" ? listItems(db, user.id, "emi") : Promise.resolve([]), active ? listReminders(db, user.id) : Promise.resolve([])]);
    data = { emis, reminders, portals, options, active, unbilled, statement, autopay, months, stmt };
  } catch (error) {
    console.error("[credit-portal] could not load", error);
    return (
      <>
        <PageHeader title="Credit Portal" />
        <DatabaseUnavailable />
      </>
    );
  }

  const { emis, reminders, portals, options, active, unbilled, statement, autopay, months, stmt } = data;
  const defaultRange = customRange ?? (active && isHdfcPortal(active.name) ? hdfcUnbilledCycle(today) : undefined);
  const q = new URLSearchParams();
  if (active) q.set("portal", active.id);
  if (isDate(rawFrom)) q.set("from", rawFrom);
  if (isDate(rawTo)) q.set("to", rawTo);
  if (!q.has("from") && !q.has("to") && isMonth(rawMonth)) q.set("month", rawMonth);
  if (!q.has("from") && !q.has("to") && !q.has("month") && one(params.all) === "1") q.set("all", "1");
  if (one(params.stmt)) q.set("stmt", one(params.stmt));
  const tabHref = (key: TabKey) => `/credit-cards?${new URLSearchParams({ ...Object.fromEntries(q), tab: key }).toString()}`;
  const exportHref = (key: "unbilled" | "statement") => {
    const e = new URLSearchParams({ portal: active?.id ?? "", tab: key });
    if (key === "statement" && stmt && stmt !== "all") e.set("stmt", stmt);
    if (range.from) e.set("from", range.from);
    if (range.to) e.set("to", range.to);
    return `/credit-cards/export?${e.toString()}`;
  };
  const people = options.persons.map((p) => ({ id: p.id, name: p.name }));

  return (
    <>
      <PageHeader title="Credit Portal" description="Unbilled transactions and bank statements for each credit portal." />
      <div className="space-y-5">
        <PortalHeader portals={portals} active={active} actions={{ addPortal: addPortalAction, renamePortal: renamePortalAction, removePortal: removePortalAction, setCardInfo: setCardInfoAction }} />

        {active ? (
          <>
            <SourceReminders key={active.id} initial={reminders.filter((r) => r.sourceType === "credit" && r.sourceId === active.id)} source={{ type: "credit", id: active.id }} preset={{ title: `Pay ${active.name} bill`, repeat: "MONTHLY" }} settings={options.settings.reminders} today={today} title={`${active.name} reminders`} />
            <nav aria-label="Credit portal sections" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {TABS.map((t) => (
                <Link
                  key={t.key}
                  href={tabHref(t.key)}
                  aria-current={t.key === tab ? "page" : undefined}
                  className={cn("-mb-px shrink-0 border-b-2 px-4 py-2 text-sm font-medium", t.key === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  {t.label}
                </Link>
              ))}
            </nav>

            {tab === "unbilled" ? (
              <UnbilledTab
                key={active.id}
                portalId={active.id}
                rows={unbilled}
                people={people}
                actions={{ saveUnbilledBulk: saveUnbilledBulkAction, updateUnbilled: updateUnbilledAction, deleteUnbilled: deleteUnbilledAction }}
                addPerson={addRecipientAction}
                today={today}
                defaultRange={defaultRange}
                defaultAll={defaultAll}
                defaultLabel={customRange ? "Default dates" : undefined}
                exportHref={exportHref("unbilled")}
              />
            ) : null}
            {tab === "statement" && statement ? (
              <StatementTab
                key={active.id}
                portalId={active.id}
                portalName={active.name}
                rows={statement.rows}
                statements={months && stmt ? { months, chosen: stmt } : undefined}
                totals={statement.totals}
                people={people}
                categories={options.categories}
                creditCategories={options.creditCategories}
                actions={{ importStatement: importStatementAction, updateStatementEntry: updateStatementEntryAction, deleteStatementEntry: deleteStatementEntryAction, setCardInfo: setCardInfoAction }}
                addPerson={addRecipientAction}
                today={today}
                defaultRange={defaultRange}
                defaultAll={defaultAll}
                defaultLabel={customRange ? "Default dates" : undefined}
                exportHref={exportHref("statement")}
              />
            ) : null}
            {tab === "autopay" && autopay ? <AutopayTab portalId={active.id} data={autopay} owner={one(params.owner) === "OFFICE" ? "OFFICE" : "MY"} baseHref={tabHref("autopay")} today={today} actions={{ add: addAutopayAction, update: updateAutopayAction, remove: deleteAutopayAction }} /> : null}
            {tab === "emi" ? (
              <EmiTab key={active.id} initial={emis} portalId={active.id} today={today} />
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
