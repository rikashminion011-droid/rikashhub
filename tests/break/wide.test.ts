import { expect, it } from "vitest";
import { GAMES } from "@/features/break/model";
import { isWide } from "@/features/break/games/more/more-game";

it("turns the phone only for the games that run sideways", () => expect(GAMES.filter(isWide)).toEqual(["sprout", "flap", "copter", "runner", "flip"]));
