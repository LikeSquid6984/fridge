import { generateJson, GeminiError, GeminiRateLimitError } from "./gemini";
import { RecipeSchema, type Constraints, type Recipe } from "./schema";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    description: { type: "STRING" },
    servings: { type: "INTEGER" },
    prepMinutes: { type: "INTEGER" },
    cookMinutes: { type: "INTEGER" },
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          grams: { type: "NUMBER" },
          usdaQuery: { type: "STRING" },
        },
        required: ["name", "grams", "usdaQuery"],
      },
    },
    steps: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: [
    "title",
    "description",
    "servings",
    "prepMinutes",
    "cookMinutes",
    "ingredients",
    "steps",
  ],
};

const TIME_TEXT: Record<Constraints["timeBand"], string> = {
  under20: "The whole thing must take under 20 minutes.",
  "20to45": "It should take roughly 20 to 45 minutes.",
  any: "There is no time limit.",
};

const LEAN_TEXT = {
  highProtein: "Maximise protein per serving.",
  lowCarb: "Keep carbohydrates low.",
  lowCalorie: "Keep calories per serving low.",
} as const;

function macroText(target: Constraints["macroTarget"]): string {
  if (target.mode === "lean" && target.lean) return LEAN_TEXT[target.lean];
  if (target.mode === "numeric") {
    const parts: string[] = [];
    if (target.calories) parts.push(`about ${target.calories} kcal per serving`);
    if (target.protein) parts.push(`at least ${target.protein}g protein per serving`);
    if (parts.length) return `Aim for ${parts.join(" and ")}.`;
  }
  return "No specific macro target.";
}

function dietText(prefs: Constraints["preferences"]): string {
  const lines: string[] = [];
  if (prefs.vegan) lines.push("Must be vegan.");
  else if (prefs.vegetarian) lines.push("Must be vegetarian.");
  if (prefs.allergies.length)
    lines.push(`Must avoid entirely (allergy): ${prefs.allergies.join(", ")}.`);
  if (prefs.dislikes.length) lines.push(`Avoid if possible: ${prefs.dislikes.join(", ")}.`);
  if (prefs.cuisine.trim()) lines.push(`Lean towards ${prefs.cuisine} cooking.`);
  return lines.length ? lines.join("\n") : "No dietary restrictions.";
}

function buildPrompt(ingredients: string[], c: Constraints): string {
  return `Write one recipe using only the ingredients listed below, plus water.

Available ingredients:
${ingredients.map((i) => `- ${i}`).join("\n")}

Requirements:
- Serves ${c.servings}.
- Meal: ${c.mealType}.
- ${TIME_TEXT[c.timeBand]}
- ${macroText(c.macroTarget)}
${dietText(c.preferences)}

You do not have to use every ingredient. Do not introduce ingredients that are not listed.

For every ingredient in your recipe you must give:
- "grams": the total weight used across the whole recipe, as a number.
- "usdaQuery": a search phrase for the USDA FoodData Central database, written the way USDA names foods. Describe the raw whole food, not a processed product.
  Good: "chicken, broiler, breast, meat only, raw"
  Bad: "chicken breast" (this matches sliced lunchmeat)
  Good: "egg, whole, raw, fresh"
  Bad: "eggs"

Write the steps as clear numbered instructions, one action per step.`;
}

export async function generateRecipe(
  ingredients: string[],
  constraints: Constraints,
): Promise<Recipe> {
  const prompt = buildPrompt(ingredients, constraints);
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    let raw: unknown;
    try {
      raw = await generateJson({ prompt, responseSchema: RESPONSE_SCHEMA });
    } catch (err) {
      if (err instanceof GeminiRateLimitError) throw err;
      lastError = err;
      continue;
    }

    const parsed = RecipeSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    lastError = parsed.error;
  }

  throw new GeminiError(`A valid recipe could not be generated. ${String(lastError)}`);
}
