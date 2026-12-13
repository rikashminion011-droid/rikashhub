import { NextResponse, type NextRequest } from "next/server";
import { buildFoodPdf, buildFoodXlsx, contentDisposition, defaultFileNameForRange, sanitizeFileName } from "@/features/food/export";
import { listFoodEntriesRange } from "@/features/food/server/service";
import { monthBounds } from "@/features/quick-pay/datetime";
import { getCurrentUser } from "@/lib/auth/session";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";

const limiter = new RateLimiter(20, 60_000);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * The first and last day to export. Days (YYYY-MM-DD) are the period on screen; a month (YYYY-MM) still works and means the
 * whole month, so older links keep working.
 */
function periodOf(fromRaw: string, toRaw: string): { from: string; to: string } | null {
  const from = DAY.test(fromRaw) ? fromRaw : MONTH.test(fromRaw) ? monthBounds(fromRaw)?.from : undefined;
  const to = DAY.test(toRaw) ? toRaw : MONTH.test(toRaw) ? monthBounds(toRaw)?.to : undefined;
  if (!from || !to) return null;
  return from <= to ? { from, to } : { from: to, to: from };
}

/**
 * Downloads Monthly Food Tracking for the period on screen as Excel (.xlsx) or PDF, under the file name the user chose. It reads
 * the same entries as the table (listFoodEntriesRange) and lays them out the same way, so the totals always agree.
 * GET /food/export?format=xlsx|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&name=…
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to export." }, { status: 401 });
  if (!limiter.check(user.id).allowed) return NextResponse.json({ error: "Too many exports. Wait a minute and try again." }, { status: 429 });

  const params = request.nextUrl.searchParams;
  const format = params.get("format") === "pdf" ? "pdf" : params.get("format") === "xlsx" ? "xlsx" : null;
  if (!format) return NextResponse.json({ error: "Choose xlsx or pdf." }, { status: 400 });
  const fromRaw = params.get("from") ?? "";
  const period = periodOf(fromRaw, params.get("to") ?? fromRaw);
  if (!period) return NextResponse.json({ error: "Choose a valid period." }, { status: 400 });

  try {
    const data = await listFoodEntriesRange(getPrisma(), user.id, period.from, period.to);
    // The same days as the screen: the word for Nil, meals Nil by default and hidden days from Settings › Food.
    const meta = { from: period.from, to: period.to, generatedAt: new Date(), track: (await getSettings(getPrisma(), user.id)).foodTrack };
    const name = sanitizeFileName(params.get("name")) ?? defaultFileNameForRange(period.from, period.to);
    const headers = { "Cache-Control": "private, no-store", "Content-Disposition": contentDisposition(name, format) };

    if (format === "xlsx") {
      const file = await buildFoodXlsx(data.rows, meta);
      return new NextResponse(new Uint8Array(file), {
        headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      });
    }
    const { bytes } = buildFoodPdf(data.rows, meta);
    return new NextResponse(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "application/pdf" } });
  } catch (error) {
    console.error("[food] export failed", error);
    return NextResponse.json({ error: "Could not create the export. Please try again." }, { status: 500 });
  }
}
