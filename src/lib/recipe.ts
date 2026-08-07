import { generateJson, GeminiError, GeminiRateLimitError } from "./gemini";
import { RecipeSchema, type Constraints, type Recipe } from "./schema";

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    tradition: { type: "STRING" },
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
    "tradition",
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
  return `You are a cook with real range. Someone has sent you what is in their kitchen and wants
something genuinely worth eating tonight — not an assembly of whatever is in front of them.

In their kitchen:
${ingredients.map((i) => `- ${i}`).join("\n")}

Constraints:
- Serves ${c.servings}.
- Meal: ${c.mealType}.
- ${TIME_TEXT[c.timeBand]}
- ${macroText(c.macroTarget)}
${dietText(c.preferences)}

## Choose a real dish

Start by identifying an established dish from an actual cooking tradition that these ingredients
genuinely make. Name it by the name people call it. Put the tradition in "tradition"
(e.g. "North Indian", "Sicilian", "Levantine", "Cantonese", "Gujarati").

If you adapt a classic to fit what is available, adapt a specific classic and say so in the
description.

Do NOT invent a dish by welding ingredients to a cooking verb. These titles mean you have failed:
- "Spiced Beetroot and Potato Sauté"
- "Roasted Tomato and Potato with Spices"
- "Garlic Chicken and Broccoli Bowl"
A dish has a name and a home. "Aloo tamatar ki sabzi" is a dish. "Potato tomato curry" is a
description of one.

## Cook it properly

- Fewer ingredients used well beats more ingredients used badly. Leave things out deliberately.
  You do not have to use everything listed, and a short ingredient list is often the better answer.
- Build flavour in stages. Get real colour on things before adding liquid. Bloom whole spices in
  fat. Season at each stage, not only at the end.
- Give sensory cues for doneness, not only clock times: "until the edges are deep brown and
  catching on the pan", not "cook for 5 minutes".
- Where a technique carries the dish, say why in that step, briefly — resting meat, not crowding
  the pan, letting a base cook down properly before liquid goes in.
- Finish deliberately. Almost every good dish ends with something that lifts it: acid, a raw
  aromatic, fresh herbs, a knob of fat, or a texture contrast. Include that step.

Do not introduce ingredients that are not in the list above. Water, and heat, are assumed.

## Required output details

For every ingredient you use, give:
- "grams": total weight used across the whole recipe, as a number.
- "usdaQuery": a search phrase for the USDA FoodData Central nutrition database, written the way
  USDA names foods. Describe the raw whole food, not a processed product.
  Good: "chicken, broiler, breast, meat only, raw"
  Bad: "chicken breast" (this matches sliced lunchmeat)
  Good: "egg, whole, raw, fresh"
  Bad: "eggs"

Each step is one action. Write the steps as plain sentences — do NOT put numbers, "Step 1:", or
bullets at the start of a step. The app numbers them.`;
}

/*
  Models re-number steps despite being told not to, which would render as "01  1. Peel…"
  next to the app's own numbering. Strip any leading marker defensively.
*/
export function stripStepNumber(step: string): string {
  return step
    .replace(/^\s*(?:step\s*)?\d+\s*[.):\-–]\s*/i, "")
    .replace(/^\s*[-*•]\s*/, "")
    .trim();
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
    if (parsed.success) {
      return {
        ...parsed.data,
        steps: parsed.data.steps.map(stripStepNumber).filter(Boolean),
      };
    }
    lastError = parsed.error;
  }

  throw new GeminiError(`A valid recipe could not be generated. ${String(lastError)}`);
}
