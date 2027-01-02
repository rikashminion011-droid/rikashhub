import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { ExpenseError } from "@/features/expenses/server/service";

/** Reads what is on a plate from its photo with Claude, a paid service: only offered when the site has a key for it. */
export const canReadPhotos = () => !!process.env.ANTHROPIC_API_KEY?.trim();

const amount = z.number().describe("For the whole quantity on the plate. 0 or more.");
const mealSchema = z.object({
  foods: z.array(
    z.object({
      name: z.string().describe("The dish's everyday name, in English letters, e.g. Masala dosa"),
      quantity: z.number(),
      unit: z.enum(["g", "ml", "piece", "cup", "serving"]),
      calories: amount,
      protein: amount,
      carbs: amount,
      fat: amount,
      fibre: amount,
    }),
  ),
});
export type PhotoFood = z.infer<typeof mealSchema>["foods"][number];

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const tidy = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n * 10) / 10)) : 0);

export async function readFoodPhoto(photo: { mime: string; bytes: Uint8Array }): Promise<PhotoFood[]> {
  if (!canReadPhotos()) throw new ExpenseError("Reading photos is not set up yet.");
  const mime = PHOTO_TYPES.find((t) => t === photo.mime);
  if (!mime) throw new ExpenseError("Choose a photo (JPG, PNG or WebP).");
  try {
    const answer = await new Anthropic({ timeout: 50_000, maxRetries: 1 }).messages.parse({
      model: "claude-opus-5-6",
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: "low", format: zodOutputFormat(mealSchema) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mime, data: Buffer.from(photo.bytes).toString("base64") } },
            { type: "text", text: "List each food and drink in this photo with your best estimate of how much there is and its nutrition for that amount. Meals are usually Indian home or restaurant food. Judge portions from the plate, bowl, hand or cutlery. Leave the list empty when there is no food." },
          ],
        },
      ],
    });
    return (answer.parsed_output?.foods ?? [])
      .filter((f) => f.name.trim() && f.quantity > 0)
      .slice(0, 20)
      .map((f) => ({ name: f.name.trim().slice(0, 200), unit: f.unit, quantity: Math.max(0.1, tidy(f.quantity, 100_000)), calories: tidy(f.calories, 10_000), protein: tidy(f.protein, 1000), carbs: tidy(f.carbs, 1000), fat: tidy(f.fat, 1000), fibre: tidy(f.fibre, 1000) }));
  } catch (error) {
    console.error("[calories] photo not read", error instanceof Anthropic.APIError ? `${error.status} ${error.message}` : error);
    throw new ExpenseError("The photo could not be read just now. Try again, or type the food.");
  }
}
