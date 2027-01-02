"use client";

import type { GameProps } from "../shared";
import { ARCADE, type ArcadeDef, type ArcadeId } from "./arcade";
import { ArcadeGame } from "./arcade-game";
import type { AnyBoard } from "./board";
import { BoardGame } from "./board-game";
import { DUELS } from "./duels";
import { PUZZLES } from "./puzzles";
import { QUIZZES, type QuizId } from "./quiz";
import { QuizGame } from "./quiz-game";

export const BOARDS: Record<string, AnyBoard> = { ...PUZZLES, ...DUELS };

/** Games that run sideways: a phone is turned for them. */
export const isWide = (id: string) => id === "sprout" || (id in ARCADE && !!(ARCADE as Record<string, ArcadeDef>)[id]!.wide);

/** Any of the games in this folder; nothing for the ones with a screen of their own. */
export function MoreGame({ id, ...rest }: GameProps & { id: string }) {
  const def = BOARDS[id];
  if (def) return <BoardGame def={def} {...rest} />;
  if (id in QUIZZES) return <QuizGame id={id as QuizId} {...rest} />;
  return id in ARCADE ? <ArcadeGame id={id as ArcadeId} {...rest} /> : null;
}
