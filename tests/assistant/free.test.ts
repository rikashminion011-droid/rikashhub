import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerFree, type FreeReply } from "@/features/assistant/server/free/answer";
import { readPeriod, readQuestion } from "@/features/assistant/server/free/understand";
import { lookups } from "@/features/assistant/server/lookups";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const TODAY = "2026-12-09"; // a Wednesday

describe("reading the period", () => {
  const p = (t: string) => {
    const r = readPeriod(t, TODAY);
    return r && [r.from, r.to];
  };
  it("understands the usual words", () => {
    expect(p("this month")).toEqual(["2026-12-01", "2026-12-09"]);
    expect(p("last month")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(p("this week")).toEqual(["2026-12-07", "2026-12-09"]);
    expect(p("last week")).toEqual(["2026-11-30", "2026-12-06"]);
    expect(p("yesterday")).toEqual(["2026-12-08", "2026-12-08"]);
    expect(p("last 7 days")).toEqual(["2026-12-03", "2026-12-09"]);
    expect(p("this year")).toEqual(["2026-01-01", "2026-12-09"]);
    expect(p("pona maasam")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(p("how are you")).toBeUndefined();
  });
  it("understands months and dates, never in the future", () => {
    expect(p("in november")).toEqual(["2026-11-01", "2026-11-30"]);
    expect(p("december 2025")).toEqual(["2025-12-01", "2025-12-31"]);
    expect(p("in december")).toEqual(["2026-12-01", "2026-12-09"]);
    expect(p("1 nov to 15 nov")).toEqual(["2026-11-01", "2026-11-15"]);
    expect(p("from 2026-11-20 to 2026-11-01")).toEqual(["2026-11-01", "2026-11-20"]);
    expect(p("on 25/12")).toBeUndefined();
    expect(p("since 1/12/2026")).toEqual(["2026-12-01", "2026-12-09"]);
    expect(p("may i ask")).toBeUndefined();
  });
});

describe("reading the question", () => {
  it("finds the topic, the file type and filters", () => {
    expect(readQuestion("How did I sleep this week?", TODAY)).toMatchObject({ topic: "sleep" });
    expect(readQuestion("Excel report of food last month", TODAY)).toMatchObject({ topic: "food", report: true, format: "xlsx" });
    expect(readQuestion("as a word file", TODAY)).toMatchObject({ report: true, format: "html", word: true });
    expect(readQuestion("how much did I spend on swiggy this month", TODAY)).toMatchObject({ topic: "spending", type: "debit", text: "swiggy" });
    expect(readQuestion("payments above ₹2k", TODAY)).toMatchObject({ topic: "transactions", minRupees: 2000 });
    expect(readQuestion("spending by category", TODAY)).toMatchObject({ topic: "spending", focus: "categories" });
  });
  it("tells a how-to question from a question about records", () => {
    expect(readQuestion("How do I add a bulk transaction?", TODAY).howto).toBe(true);
    expect(readQuestion("How much did I spend?", TODAY).howto).toBeFalsy();
    expect(readQuestion("what is my balance", TODAY).howto).toBeFalsy();
  });
});

// ───────────── Whole conversations, against a test database ─────────────

const ME = { id: "66666666-6666-4666-8666-666666666661", email: "me-free@example.com", name: "Me" };
const OTHER = { id: "66666666-6666-4666-8666-666666666662", email: "other-free@example.com", name: "Other" };
let database: TestDatabase;
let db: TestDatabase["prisma"];

async function pay(userId: string, date: string, rupees: number, description: string, type: "EXPENSE" | "INCOME" = "EXPENSE") {
  await db.transaction.create({ data: { userId, type, amount: rupees, date: new Date(`${date}T00:00:00Z`), occurredAt: istInstant(date, "12:00"), quickPay: true, description } });
}

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
  await ensureUserSetup(db, OTHER);
  await pay(ME.id, "2026-12-02", 600, "Lunch");
  await pay(ME.id, "2026-12-05", 1400, "Shoes");
  await pay(ME.id, "2026-12-01", 5000, "Salary", "INCOME");
  await pay(OTHER.id, "2026-12-03", 99_999, "Not mine");
}, 90_000);
afterAll(async () => {
  await database?.close();
});

/** Plays a conversation: each text is sent after the previous reply, as the chat does. Returns every reply. */
async function chat(...texts: string[]): Promise<FreeReply[]> {
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  const replies: FreeReply[] = [];
  for (const content of texts) {
    messages.push({ role: "user", content });
    const r = await answerFree({ messages: [...messages], today: TODAY, lookups: lookups(db, ME.id, TODAY), names: async () => ({ categories: ["Groceries", "Petrol"], banks: ["Canara Bank"] }) });
    messages.push({ role: "assistant", content: r.reply });
    replies.push(r);
  }
  return replies;
}

describe("the free assistant", () => {
  it("answers spending for this month from the signed-in user's records only", async () => {
    const [r] = await chat("How much did I spend this month?");
    expect(r!.reply).toContain("Spent: **₹2,000**");
    expect(r!.reply).toContain("Received: ₹5,000");
    expect(r!.reply).not.toContain("99,999");
    expect(r!.choices).toContain("By category, this month");
  });

  it("asks for the period when none is given, then answers the tapped one", async () => {
    const [ask, answer] = await chat("show my spending", "This month");
    expect(ask!.reply.split("\n")[0]).toMatch(/Which period.*\?$/);
    expect(ask!.choices).toEqual(["This month", "Last month", "Last 7 days", "This year", "Custom dates"]);
    expect(answer!.reply).toContain("**Spending, this month (1 Dec – 9 Dec 2026)**");
  });

  it("narrows a broad report request step by step, then makes the file", async () => {
    const [which, period, file] = await chat("Give me an Excel report", "Spending report", "This month");
    expect(which!.choices).toContain("Spending report");
    expect(period!.choices).toContain("Last month");
    expect(file!.files).toHaveLength(1);
    expect(file!.files[0]!.name).toMatch(/\.xlsx$/);
    expect(file!.reply).toContain("**Excel** file");
  });

  it("asks for the file type when it isn't said", async () => {
    const [ask, file] = await chat("payments report this month", "PDF");
    expect(ask!.choices).toEqual(["Excel", "PDF", "CSV", "Just show it here"]);
    expect(file!.files[0]!.name).toMatch(/\.pdf$/);
    expect(new TextDecoder().decode(file!.files[0]!.bytes).startsWith("%PDF")).toBe(true);
  });

  it("makes Word requests as HTML and says so", async () => {
    const [r] = await chat("Word report of transactions this month");
    expect(r!.files[0]!.name).toMatch(/\.html$/);
    expect(r!.reply).toContain("opens in Word");
  });

  it("finds payments by a word in them", async () => {
    const [r] = await chat("How much did I spend on shoes this month?");
    expect(r!.reply).toContain('matching "shoes"');
    expect(r!.reply).toContain("out ₹1,400");
  });

  it("answers how-to questions with links to the page", async () => {
    const [r] = await chat("How do I add a bulk transaction?");
    expect(r!.reply).toContain("[Add Bulk](/quick-pay/transactions/bulk)");
  });

  it("greets, and owns up when it doesn't understand", async () => {
    const [hi] = await chat("hi");
    expect(hi!.choices.length).toBeGreaterThan(2);
    const [lost] = await chat("purple elephants");
    expect(lost!.reply).toContain("not sure");
  });

  it("starts afresh when a new question is about something else", async () => {
    const [, sleep] = await chat("show my spending", "food this month");
    expect(sleep!.reply).toContain("No food was recorded");
  });
});
