import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { answerFree } from "@/features/assistant/server/free/answer";
import { lookups } from "@/features/assistant/server/lookups";
import { assistantTools } from "@/features/assistant/server/tools";
import { ASSISTANT_SYSTEM, dateNote } from "@/features/assistant/server/prompt";
import type { ReportFile } from "@/features/assistant/report";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getCurrentUser, isSuspended } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";

/** Looking things up and writing a reply can take a while; reports with many rows take longest. */
export const maxDuration = 120;

const limiter = new RateLimiter(20, 60_000);
const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) }))
    .min(1)
    .max(40)
    .refine((m) => m[0]!.role === "user" && m.at(-1)!.role === "user", "The conversation must start and end with your message."),
});

export interface AssistantReply {
  reply: string;
  files: { name: string; mime: string; base64: string }[];
  /** Tap-to-answer buttons (the free assistant's follow-up questions). */
  choices?: string[];
}

type Db = ReturnType<typeof getPrisma>;
type Turn = { role: "user" | "assistant"; content: string };
const encode = (files: ReportFile[]) => files.map((f) => ({ name: f.name, mime: f.mime, base64: Buffer.from(f.bytes).toString("base64") }));

/** The free assistant: answers from the user's records with no AI service and no key. */
async function freeAnswer(db: Db, userId: string, turns: Turn[], today: string) {
  try {
    const r = await answerFree({
      messages: turns,
      today,
      lookups: lookups(db, userId, today),
      names: async () => {
        const [categories, banks] = await Promise.all([
          db.transactionCategory.findMany({ where: { userId, deletedAt: null }, select: { name: true } }),
          db.account.findMany({ where: { userId, deletedAt: null }, select: { name: true } }),
        ]);
        return { categories: categories.map((c) => c.name), banks: banks.map((b) => b.name) };
      },
    });
    return NextResponse.json({ reply: r.reply, files: encode(r.files), choices: r.choices } satisfies AssistantReply);
  } catch (error) {
    console.error("[assistant] free answer failed", error);
    return NextResponse.json({ error: "I couldn't look that up just now. Please try again." }, { status: 500 });
  }
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * The chat assistant: POST { messages } (the conversation so far, text only) → { reply, files, choices }.
 * Free by default: the built-in assistant answers from the signed-in user's own records. If ANTHROPIC_API_KEY is set,
 * Claude answers instead (with the same read-only lookups), and the free one steps in whenever Claude can't.
 * Report files come back as base64.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to use the assistant." }, { status: 401 });
  if (await isSuspended(user.id)) return NextResponse.json({ error: "Your account is suspended." }, { status: 403 });
  if (!limiter.check(user.id).allowed) return NextResponse.json({ error: "Too many questions at once. Wait a minute and try again." }, { status: 429 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That message could not be read. Try again." }, { status: 400 });

  const today = istDateOf(new Date());
  const db = getPrisma();
  if (!process.env.ANTHROPIC_API_KEY?.trim() && !process.env.ANTHROPIC_AUTH_TOKEN?.trim()) return freeAnswer(db, user.id, parsed.data.messages, today);

  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()]!;
  const files: ReportFile[] = [];
  // Earlier turns are sent as plain text (no earlier thinking or tool calls), with today's date on the first one.
  const messages: Anthropic.Beta.BetaMessageParam[] = parsed.data.messages.map((m, i) => ({ role: m.role, content: i === 0 ? `${dateNote(today, weekday)}\n\n${m.content}` : m.content }));

  let client: Anthropic;
  try {
    client = new Anthropic();
  } catch {
    return freeAnswer(db, user.id, parsed.data.messages, today);
  }

  try {
    const final = await client.beta.messages.toolRunner({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      // On a policy decline the API re-runs the request on a fallback model it picks.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: ASSISTANT_SYSTEM,
      tools: assistantTools(db, user.id, today, files),
      messages,
      max_iterations: 12,
    });

    if (final.stop_reason === "refusal") {
      return NextResponse.json({ reply: "I can't help with that one. Ask me about your records or the app's pages.", files: [] } satisfies AssistantReply);
    }
    const text = final.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n\n")
      .trim();
    const reply = text || (final.stop_reason === "tool_use" ? "That needed too many lookups. Ask about a shorter period or one thing at a time." : "I couldn't put an answer together. Please ask again.");
    return NextResponse.json({ reply, files: encode(files) } satisfies AssistantReply);
  } catch (error) {
    // A key that isn't valid, no credit left, busy or down: the free assistant answers instead.
    if (error instanceof Anthropic.APIError) console.error("[assistant] Claude unavailable, answering free", error.status, error.message);
    else console.error("[assistant] Claude failed, answering free", error);
    return freeAnswer(db, user.id, parsed.data.messages, today);
  }
}
