import { generateJson, GeminiError, GeminiRateLimitError, type GeminiImage } from "./gemini";
import { VisionResultSchema, type VisionResult } from "./schema";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          category: { type: "STRING" },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
        },
        required: ["name", "category", "confidence"],
      },
    },
    unidentified: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["ingredients", "unidentified"],
};

const PROMPT = `You are looking at photographs of the inside of someone's fridge, freezer or food cupboard.

List every distinct food ingredient you can identify.

Rules:
- Use plain generic names a cook would use: "cheddar cheese", not "block of orange cheese".
- Give each a broad category: produce, dairy, meat, seafood, grain, condiment, beverage, frozen, other.
- Set confidence to "high" only when you can clearly see what the item is. Use "low" for guesses based on packaging shape or colour alone.
- Do not guess at the contents of opaque or unlabelled containers. Instead describe them in "unidentified", e.g. "a foil-covered bowl on the middle shelf".
- Do not list non-food items.
- If you see the same ingredient more than once, list it only once.`;

export async function detectIngredients(images: GeminiImage[]): Promise<VisionResult> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    let raw: unknown;
    try {
      raw = await generateJson({ prompt: PROMPT, images, responseSchema: RESPONSE_SCHEMA });
    } catch (err) {
      if (err instanceof GeminiRateLimitError) throw err;
      lastError = err;
      continue;
    }

    const parsed = VisionResultSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    lastError = parsed.error;
  }

  throw new GeminiError(
    `The photo could not be read as an ingredient list. ${String(lastError)}`,
  );
}
