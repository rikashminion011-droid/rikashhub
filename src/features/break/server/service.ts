import type { PrismaClient } from "@/generated/prisma/client";
import { dbDate, plusDays } from "@/features/life/dates";
import { GAMES, bestAfter, laterWord, wordStateSchema, type BreakData, type GameId, type Outbox, type WordState } from "../model";

/** Offline play from longer ago than this is not counted. */
const LATE_DAYS = 60;
const isGame = (g: string): g is GameId => (GAMES as readonly string[]).includes(g);
const readWord = (state: unknown): WordState | null => {
  const parsed = wordStateSchema.safeParse(state);
  return parsed.success ? parsed.data : null;
};

export async function loadBreak(db: PrismaClient, userId: string, limitMinutes: number, today: string): Promise<BreakData> {
  const [day, scores] = await Promise.all([db.breakDay.findUnique({ where: { userId_date: { userId, date: dbDate(today) } } }), db.breakScore.findMany({ where: { userId } })]);
  const games: BreakData["games"] = {};
  for (const s of scores) if (isGame(s.game)) games[s.game] = { best: s.best, plays: s.plays };
  return { date: today, seconds: day?.seconds ?? 0, limitMinutes, games, word: readWord(scores.find((s) => s.game === "word")?.state) };
}

/** Adds what was played in a browser to the account: time by day, results, and how far the daily word got. */
export async function saveBreak(db: PrismaClient, userId: string, outbox: Outbox, today: string): Promise<void> {
  await db.$transaction(async (t) => {
    for (const [date, seconds] of Object.entries(outbox.seconds)) {
      if (seconds === 0 || date > plusDays(today, 1) || date < plusDays(today, -LATE_DAYS)) continue;
      const key = { userId, date: dbDate(date) };
      await t.breakDay.upsert({ where: { userId_date: key }, create: { ...key, seconds }, update: { seconds: { increment: seconds } } });
    }
    const games = new Set<GameId>(outbox.results.map((r) => r.game));
    const round = outbox.word && outbox.word.date <= plusDays(today, 1) ? outbox.word : null;
    if (round) games.add("word");
    for (const game of games) {
      await t.breakScore.createMany({ data: [{ userId, game }], skipDuplicates: true });
      const key = { userId_game: { userId, game } };
      const saved = await t.breakScore.findUniqueOrThrow({ where: key });
      const scores = outbox.results.filter((r) => r.game === game).map((r) => r.score);
      const best = scores.reduce<number | null>((b, s) => bestAfter(game, b, s), saved.best);
      const word = game === "word" ? laterWord(readWord(saved.state), round) : null;
      await t.breakScore.update({ where: key, data: { best, plays: { increment: scores.length }, ...(word ? { state: word } : {}) } });
    }
  });
}
