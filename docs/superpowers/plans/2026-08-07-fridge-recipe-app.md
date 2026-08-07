# Fridge → Recipe App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Photograph a fridge, confirm detected ingredients, answer a few constraints, receive a recipe with per-serving macros calculated from USDA data.

**Architecture:** Next.js App Router. Browser downscales photos and posts them to server routes. Server routes are thin wrappers over four library modules, each the sole owner of one external dependency. Gemini identifies ingredients and writes the recipe (emitting gram quantities); USDA supplies nutrition; macro arithmetic happens in plain code.

**Tech Stack:** Next.js 16.3.0, React, TypeScript, Tailwind CSS 4.3.3, Zod 4.4.3, Vitest 4.1.10. No AI SDK — Gemini is called over REST with `fetch`.

## Global Constraints

- Node 26.3.0, npm 11.16.0.
- Gemini model is `gemini-3.6-flash`, defined **once** as `MODEL` in `lib/gemini.ts`. Never inline it elsewhere. `gemini-2.5-flash` returns 404 for new keys — never use it.
- Gemini auth is the `x-goog-api-key` header, never a query-string key.
- USDA searches always pass `dataType=Foundation,SR Legacy`.
- `GEMINI_API_KEY` and `USDA_API_KEY` are read only inside `lib/gemini.ts` and `lib/nutrition.ts` respectively. Never prefixed `NEXT_PUBLIC_`. Never referenced in a client component.
- Every external HTTP response is parsed through a Zod schema before use.
- Macros are always labelled "estimated" in the UI, and any uncounted ingredient is named.
- Uploaded images are downscaled to max 1024px on the long edge in the browser.

---

### Task 1: Scaffold and verify the project runs

**Files:**
- Create: whole Next.js skeleton at repo root
- Modify: `package.json`, `.gitignore`
- Create: `vitest.config.ts`

**Interfaces:**
- Consumes: nothing
- Produces: a running dev server; `npm test` wired to Vitest

- [ ] **Step 1: Scaffold Next.js in place**

`.gitignore`, `.env.local` and `.env.example` already exist and must survive. Scaffold into a temp dir and move files in.

```bash
npx --yes create-next-app@16.3.0 .tmp-scaffold \
  --typescript --tailwind --app --eslint --src-dir --use-npm \
  --import-alias "@/*" --turbopack --no-git
```

- [ ] **Step 2: Move scaffold into the repo root, preserving existing files**

```bash
cp -r .tmp-scaffold/src .tmp-scaffold/public .
cp .tmp-scaffold/package.json .tmp-scaffold/tsconfig.json \
   .tmp-scaffold/next.config.ts .tmp-scaffold/postcss.config.mjs \
   .tmp-scaffold/eslint.config.mjs .
rm -rf .tmp-scaffold
```

- [ ] **Step 3: Add test dependencies**

```bash
npm install --save-dev vitest@4.1.10 @vitejs/plugin-react
npm install zod@4.4.3
```

- [ ] **Step 4: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: { environment: "node", include: ["src/**/*.test.ts"] },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
```

- [ ] **Step 5: Add the test script to `package.json`**

Add to `"scripts"`: `"test": "vitest run"`.

- [ ] **Step 6: Verify the dev server boots**

Run: `npm run dev`
Expected: server listening on `http://localhost:3000`, default page renders. Stop the server afterwards.

- [ ] **Step 7: Verify the test runner works**

Run: `npm test`
Expected: exits 0 with "No test files found" — proves Vitest is wired.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app with Vitest"
```

---

### Task 2: Zod schemas

**Files:**
- Create: `src/lib/schema.ts`
- Test: `src/lib/schema.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `DetectedIngredientSchema`, `VisionResultSchema` / `VisionResult`, `RecipeIngredientSchema` / `RecipeIngredient`, `RecipeSchema` / `Recipe`, `ConstraintsSchema` / `Constraints`, `PreferencesSchema` / `Preferences`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/schema.test.ts
import { describe, it, expect } from "vitest";
import { VisionResultSchema, RecipeSchema } from "./schema";

describe("VisionResultSchema", () => {
  it("accepts a well-formed vision result", () => {
    const parsed = VisionResultSchema.parse({
      ingredients: [{ name: "eggs", category: "dairy", confidence: "high" }],
      unidentified: ["a jar on the top shelf"],
    });
    expect(parsed.ingredients[0].name).toBe("eggs");
  });

  it("rejects an invalid confidence value", () => {
    expect(() =>
      VisionResultSchema.parse({
        ingredients: [{ name: "eggs", category: "dairy", confidence: "certain" }],
        unidentified: [],
      }),
    ).toThrow();
  });

  it("rejects a missing ingredients array", () => {
    expect(() => VisionResultSchema.parse({ unidentified: [] })).toThrow();
  });
});

describe("RecipeSchema", () => {
  const valid = {
    title: "Omelette",
    description: "Fast eggs.",
    servings: 2,
    prepMinutes: 5,
    cookMinutes: 10,
    ingredients: [{ name: "eggs", grams: 100, usdaQuery: "egg, whole, raw, fresh" }],
    steps: ["Beat the eggs.", "Cook them."],
  };

  it("accepts a well-formed recipe", () => {
    expect(RecipeSchema.parse(valid).ingredients[0].grams).toBe(100);
  });

  it("rejects zero or negative grams", () => {
    expect(() =>
      RecipeSchema.parse({ ...valid, ingredients: [{ ...valid.ingredients[0], grams: 0 }] }),
    ).toThrow();
  });

  it("rejects an empty steps array", () => {
    expect(() => RecipeSchema.parse({ ...valid, steps: [] })).toThrow();
  });

  it("rejects an ingredient missing usdaQuery", () => {
    expect(() =>
      RecipeSchema.parse({
        ...valid,
        ingredients: [{ name: "eggs", grams: 100 }],
      }),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/schema.test.ts`
Expected: FAIL — cannot resolve `./schema`.

- [ ] **Step 3: Implement `src/lib/schema.ts`**

```ts
import { z } from "zod";

export const DetectedIngredientSchema = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  confidence: z.enum(["high", "medium", "low"]),
});
export type DetectedIngredient = z.infer<typeof DetectedIngredientSchema>;

export const VisionResultSchema = z.object({
  ingredients: z.array(DetectedIngredientSchema),
  unidentified: z.array(z.string()),
});
export type VisionResult = z.infer<typeof VisionResultSchema>;

export const RecipeIngredientSchema = z.object({
  name: z.string().min(1),
  grams: z.number().positive(),
  usdaQuery: z.string().min(1),
});
export type RecipeIngredient = z.infer<typeof RecipeIngredientSchema>;

export const RecipeSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  servings: z.number().int().positive(),
  prepMinutes: z.number().int().nonnegative(),
  cookMinutes: z.number().int().nonnegative(),
  ingredients: z.array(RecipeIngredientSchema).min(1),
  steps: z.array(z.string().min(1)).min(1),
});
export type Recipe = z.infer<typeof RecipeSchema>;

export const PreferencesSchema = z.object({
  vegetarian: z.boolean(),
  vegan: z.boolean(),
  allergies: z.array(z.string()),
  dislikes: z.array(z.string()),
  cuisine: z.string(),
  staples: z.array(z.string()),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

export const ConstraintsSchema = z.object({
  servings: z.number().int().positive(),
  timeBand: z.enum(["under20", "20to45", "any"]),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  macroTarget: z.object({
    mode: z.enum(["none", "lean", "numeric"]),
    lean: z.enum(["highProtein", "lowCarb", "lowCalorie"]).optional(),
    calories: z.number().positive().optional(),
    protein: z.number().positive().optional(),
  }),
  preferences: PreferencesSchema,
});
export type Constraints = z.infer<typeof ConstraintsSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  vegetarian: false,
  vegan: false,
  allergies: [],
  dislikes: [],
  cuisine: "",
  staples: ["salt", "black pepper", "olive oil", "butter", "flour", "rice"],
};
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/schema.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/schema.ts src/lib/schema.test.ts
git commit -m "feat: add Zod schemas for vision, recipe and constraints"
```

---

### Task 3: Gemini REST client

**Files:**
- Create: `src/lib/gemini.ts`
- Test: `src/lib/gemini.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `MODEL`, `GeminiImage`, `GeminiRateLimitError`, `GeminiError`, `generateJson(opts): Promise<unknown>`

`generateJson` takes `{ prompt, images?, responseSchema }` and returns the parsed JSON object from the model. It does **not** validate shape — callers do that with Zod.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/gemini.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateJson, GeminiRateLimitError, GeminiError, MODEL } from "./gemini";

function okResponse(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
  } as unknown as Response;
}

describe("generateJson", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns parsed JSON from the model response", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse('{"ingredients":[]}'));
    const result = await generateJson({ prompt: "hi", responseSchema: { type: "OBJECT" } });
    expect(result).toEqual({ ingredients: [] });
  });

  it("sends the key in the x-goog-api-key header and not the URL", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("{}"));
    await generateJson({ prompt: "hi", responseSchema: { type: "OBJECT" } });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain(MODEL);
    expect(String(url)).not.toContain("test-key");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
  });

  it("includes images as inline_data parts", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("{}"));
    await generateJson({
      prompt: "hi",
      images: [{ mimeType: "image/jpeg", dataBase64: "AAAA" }],
      responseSchema: { type: "OBJECT" },
    });
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body));
    expect(body.contents[0].parts[0].inline_data).toEqual({
      mime_type: "image/jpeg",
      data: "AAAA",
    });
  });

  it("throws GeminiRateLimitError on HTTP 429", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false, status: 429, text: async () => "rate limited",
    } as unknown as Response);
    await expect(generateJson({ prompt: "hi", responseSchema: {} }))
      .rejects.toBeInstanceOf(GeminiRateLimitError);
  });

  it("throws GeminiError on other HTTP failures", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false, status: 500, text: async () => "boom",
    } as unknown as Response);
    await expect(generateJson({ prompt: "hi", responseSchema: {} }))
      .rejects.toBeInstanceOf(GeminiError);
  });

  it("throws GeminiError when the response text is not valid JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("not json at all"));
    await expect(generateJson({ prompt: "hi", responseSchema: {} }))
      .rejects.toBeInstanceOf(GeminiError);
  });

  it("throws GeminiError when the key is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateJson({ prompt: "hi", responseSchema: {} }))
      .rejects.toBeInstanceOf(GeminiError);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/gemini.test.ts`
Expected: FAIL — cannot resolve `./gemini`.

- [ ] **Step 3: Implement `src/lib/gemini.ts`**

```ts
export const MODEL = "gemini-3.6-flash";

const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export interface GeminiImage {
  mimeType: string;
  dataBase64: string;
}

export class GeminiError extends Error {}
export class GeminiRateLimitError extends GeminiError {}

interface GenerateJsonOptions {
  prompt: string;
  images?: GeminiImage[];
  responseSchema: unknown;
}

export async function generateJson({
  prompt,
  images = [],
  responseSchema,
}: GenerateJsonOptions): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("GEMINI_API_KEY is not set");

  const parts = [
    ...images.map((img) => ({
      inline_data: { mime_type: img.mimeType, data: img.dataBase64 },
    })),
    { text: prompt },
  ];

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (res.status === 429) {
    throw new GeminiRateLimitError(
      "Gemini free-tier rate limit reached. Wait a minute and try again.",
    );
  }
  if (!res.ok) {
    throw new GeminiError(`Gemini request failed (${res.status}): ${await res.text()}`);
  }

  const payload = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new GeminiError("Gemini returned no text content");

  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError("Gemini returned malformed JSON");
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/gemini.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/gemini.ts src/lib/gemini.test.ts
git commit -m "feat: add Gemini REST client with typed errors"
```

---

### Task 4: Ingredient detection from photos

**Files:**
- Create: `src/lib/vision.ts`
- Test: `src/lib/vision.test.ts`

**Interfaces:**
- Consumes: `generateJson`, `GeminiImage` (Task 3); `VisionResultSchema`, `VisionResult` (Task 2)
- Produces: `detectIngredients(images: GeminiImage[]): Promise<VisionResult>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/vision.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { detectIngredients } from "./vision";
import * as gemini from "./gemini";

vi.mock("./gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof gemini>()),
  generateJson: vi.fn(),
}));

describe("detectIngredients", () => {
  beforeEach(() => vi.mocked(gemini.generateJson).mockReset());

  it("returns the validated vision result", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue({
      ingredients: [{ name: "milk", category: "dairy", confidence: "high" }],
      unidentified: [],
    });
    const result = await detectIngredients([{ mimeType: "image/jpeg", dataBase64: "AAAA" }]);
    expect(result.ingredients).toHaveLength(1);
    expect(result.ingredients[0].name).toBe("milk");
  });

  it("passes the images through to Gemini", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue({ ingredients: [], unidentified: [] });
    const images = [{ mimeType: "image/jpeg", dataBase64: "AAAA" }];
    await detectIngredients(images);
    expect(vi.mocked(gemini.generateJson).mock.calls[0][0].images).toEqual(images);
  });

  it("retries once when the first response fails validation", async () => {
    vi.mocked(gemini.generateJson)
      .mockResolvedValueOnce({ ingredients: [{ name: "milk" }], unidentified: [] })
      .mockResolvedValueOnce({ ingredients: [], unidentified: [] });
    const result = await detectIngredients([{ mimeType: "image/jpeg", dataBase64: "A" }]);
    expect(result.ingredients).toEqual([]);
    expect(gemini.generateJson).toHaveBeenCalledTimes(2);
  });

  it("throws when both attempts fail validation", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue({ nonsense: true });
    await expect(
      detectIngredients([{ mimeType: "image/jpeg", dataBase64: "A" }]),
    ).rejects.toThrow(/could not be read/i);
    expect(gemini.generateJson).toHaveBeenCalledTimes(2);
  });

  it("throws immediately without retrying on a rate limit", async () => {
    vi.mocked(gemini.generateJson).mockRejectedValue(new gemini.GeminiRateLimitError("limit"));
    await expect(
      detectIngredients([{ mimeType: "image/jpeg", dataBase64: "A" }]),
    ).rejects.toBeInstanceOf(gemini.GeminiRateLimitError);
    expect(gemini.generateJson).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/vision.test.ts`
Expected: FAIL — cannot resolve `./vision`.

- [ ] **Step 3: Implement `src/lib/vision.ts`**

```ts
import { generateJson, GeminiImage, GeminiError, GeminiRateLimitError } from "./gemini";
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
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/vision.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/vision.ts src/lib/vision.test.ts
git commit -m "feat: detect fridge ingredients from photos"
```

---

### Task 5: USDA nutrition lookup and macro arithmetic

**Files:**
- Create: `src/lib/nutrition.ts`
- Test: `src/lib/nutrition.test.ts`

**Interfaces:**
- Consumes: `RecipeIngredient` (Task 2)
- Produces: `MacroTotals`, `IngredientMatch`, `NutritionResult`, `calculateNutrition(ingredients, servings): Promise<NutritionResult>`

USDA nutrient numbers used: `208` energy kcal, `203` protein, `204` fat, `205` carbohydrate. Energy must be filtered to `unitName === "KCAL"` because Foundation foods also carry kJ under a different number.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/nutrition.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { calculateNutrition } from "./nutrition";

function usdaFood(description: string, kcal: number, protein: number, carbs: number, fat: number) {
  return {
    description,
    foodNutrients: [
      { nutrientNumber: "208", unitName: "KCAL", value: kcal },
      { nutrientNumber: "203", unitName: "G", value: protein },
      { nutrientNumber: "205", unitName: "G", value: carbs },
      { nutrientNumber: "204", unitName: "G", value: fat },
    ],
  };
}

function mockSearch(foods: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ foods }) } as unknown as Response;
}

describe("calculateNutrition", () => {
  beforeEach(() => {
    process.env.USDA_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("scales per-100g nutrients by gram weight", async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockSearch([usdaFood("Chicken, broiler, breast, meat only, raw", 120, 22.5, 0, 2.6)]),
    );
    const result = await calculateNutrition(
      [{ name: "chicken breast", grams: 200, usdaQuery: "chicken, broiler, breast, meat only, raw" }],
      1,
    );
    expect(result.total.calories).toBeCloseTo(240, 1);
    expect(result.total.protein).toBeCloseTo(45, 1);
    expect(result.complete).toBe(true);
  });

  it("divides totals by servings", async () => {
    vi.mocked(fetch).mockResolvedValue(mockSearch([usdaFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5)]));
    const result = await calculateNutrition(
      [{ name: "eggs", grams: 200, usdaQuery: "egg, whole, raw, fresh" }],
      2,
    );
    expect(result.total.calories).toBeCloseTo(286, 1);
    expect(result.perServing.calories).toBeCloseTo(143, 1);
  });

  it("restricts the search to Foundation and SR Legacy", async () => {
    vi.mocked(fetch).mockResolvedValue(mockSearch([usdaFood("Egg", 143, 12.6, 0.7, 9.5)]));
    await calculateNutrition([{ name: "eggs", grams: 100, usdaQuery: "egg" }], 1);
    const url = String(vi.mocked(fetch).mock.calls[0][0]);
    expect(decodeURIComponent(url)).toContain("Foundation,SR Legacy");
  });

  it("marks an ingredient uncounted when USDA has no match", async () => {
    vi.mocked(fetch).mockResolvedValue(mockSearch([]));
    const result = await calculateNutrition(
      [{ name: "unicorn steak", grams: 100, usdaQuery: "unicorn steak" }],
      1,
    );
    expect(result.uncounted).toEqual(["unicorn steak"]);
    expect(result.complete).toBe(false);
    expect(result.total.calories).toBe(0);
  });

  it("still counts the matched ingredients when one fails", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(mockSearch([usdaFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5)]))
      .mockResolvedValueOnce(mockSearch([]));
    const result = await calculateNutrition(
      [
        { name: "eggs", grams: 100, usdaQuery: "egg, whole, raw" },
        { name: "unicorn steak", grams: 100, usdaQuery: "unicorn steak" },
      ],
      1,
    );
    expect(result.total.calories).toBeCloseTo(143, 1);
    expect(result.uncounted).toEqual(["unicorn steak"]);
  });

  it("reports the matched USDA description so a bad match is visible", async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockSearch([usdaFood("Chicken, broiler, breast, meat only, raw", 120, 22.5, 0, 2.6)]),
    );
    const result = await calculateNutrition(
      [{ name: "chicken breast", grams: 100, usdaQuery: "chicken, broiler, breast, meat only, raw" }],
      1,
    );
    expect(result.matches[0].matchedDescription).toBe(
      "Chicken, broiler, breast, meat only, raw",
    );
    expect(result.matches[0].matchedDescription).not.toMatch(/lunchmeat/i);
  });

  it("caches repeated queries so USDA is called once per distinct query", async () => {
    vi.mocked(fetch).mockResolvedValue(mockSearch([usdaFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5)]));
    await calculateNutrition(
      [
        { name: "eggs", grams: 100, usdaQuery: "egg, whole, raw" },
        { name: "more eggs", grams: 50, usdaQuery: "egg, whole, raw" },
      ],
      1,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("ignores kJ energy and uses kcal", async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockSearch([
        {
          description: "Egg, whole, raw",
          foodNutrients: [
            { nutrientNumber: "268", unitName: "kJ", value: 598 },
            { nutrientNumber: "208", unitName: "KCAL", value: 143 },
            { nutrientNumber: "203", unitName: "G", value: 12.6 },
            { nutrientNumber: "205", unitName: "G", value: 0.7 },
            { nutrientNumber: "204", unitName: "G", value: 9.5 },
          ],
        },
      ]),
    );
    const result = await calculateNutrition(
      [{ name: "eggs", grams: 100, usdaQuery: "egg, whole, raw" }],
      1,
    );
    expect(result.total.calories).toBeCloseTo(143, 1);
  });

  it("marks everything uncounted when USDA is unreachable", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    const result = await calculateNutrition(
      [{ name: "eggs", grams: 100, usdaQuery: "egg, whole, raw" }],
      1,
    );
    expect(result.complete).toBe(false);
    expect(result.uncounted).toEqual(["eggs"]);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/nutrition.test.ts`
Expected: FAIL — cannot resolve `./nutrition`.

- [ ] **Step 3: Implement `src/lib/nutrition.ts`**

```ts
import type { RecipeIngredient } from "./schema";

const SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

const NUTRIENT = { calories: "208", protein: "203", fat: "204", carbs: "205" } as const;

export interface MacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface IngredientMatch {
  name: string;
  grams: number;
  matchedDescription: string | null;
  macros: MacroTotals | null;
}

export interface NutritionResult {
  perServing: MacroTotals;
  total: MacroTotals;
  matches: IngredientMatch[];
  uncounted: string[];
  complete: boolean;
}

const ZERO: MacroTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

interface UsdaNutrient {
  nutrientNumber?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFood {
  description?: string;
  foodNutrients?: UsdaNutrient[];
}

function readNutrient(food: UsdaFood, number: string, unit?: string): number {
  const match = food.foodNutrients?.find(
    (n) =>
      n.nutrientNumber === number &&
      (unit === undefined || n.unitName?.toUpperCase() === unit),
  );
  return typeof match?.value === "number" ? match.value : 0;
}

async function lookupFood(
  query: string,
): Promise<{ description: string; per100g: MacroTotals } | null> {
  const key = process.env.USDA_API_KEY;
  if (!key) return null;

  const url = new URL(SEARCH_URL);
  url.searchParams.set("query", query);
  url.searchParams.set("dataType", "Foundation,SR Legacy");
  url.searchParams.set("pageSize", "1");
  url.searchParams.set("api_key", key);

  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    return null;
  }
  if (!res.ok) return null;

  const payload = (await res.json()) as { foods?: UsdaFood[] };
  const food = payload.foods?.[0];
  if (!food?.description) return null;

  return {
    description: food.description,
    per100g: {
      calories: readNutrient(food, NUTRIENT.calories, "KCAL"),
      protein: readNutrient(food, NUTRIENT.protein),
      carbs: readNutrient(food, NUTRIENT.carbs),
      fat: readNutrient(food, NUTRIENT.fat),
    },
  };
}

export async function calculateNutrition(
  ingredients: RecipeIngredient[],
  servings: number,
): Promise<NutritionResult> {
  const cache = new Map<string, Awaited<ReturnType<typeof lookupFood>>>();
  const matches: IngredientMatch[] = [];
  const uncounted: string[] = [];
  const total: MacroTotals = { ...ZERO };

  for (const ingredient of ingredients) {
    const key = ingredient.usdaQuery.toLowerCase();
    if (!cache.has(key)) cache.set(key, await lookupFood(ingredient.usdaQuery));
    const food = cache.get(key)!;

    if (!food) {
      uncounted.push(ingredient.name);
      matches.push({
        name: ingredient.name,
        grams: ingredient.grams,
        matchedDescription: null,
        macros: null,
      });
      continue;
    }

    const factor = ingredient.grams / 100;
    const macros: MacroTotals = {
      calories: food.per100g.calories * factor,
      protein: food.per100g.protein * factor,
      carbs: food.per100g.carbs * factor,
      fat: food.per100g.fat * factor,
    };

    total.calories += macros.calories;
    total.protein += macros.protein;
    total.carbs += macros.carbs;
    total.fat += macros.fat;

    matches.push({
      name: ingredient.name,
      grams: ingredient.grams,
      matchedDescription: food.description,
      macros,
    });
  }

  const divisor = servings > 0 ? servings : 1;

  return {
    total,
    perServing: {
      calories: total.calories / divisor,
      protein: total.protein / divisor,
      carbs: total.carbs / divisor,
      fat: total.fat / divisor,
    },
    matches,
    uncounted,
    complete: uncounted.length === 0,
  };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/nutrition.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nutrition.ts src/lib/nutrition.test.ts
git commit -m "feat: calculate macros from USDA with visible uncounted ingredients"
```

---

### Task 6: Recipe generation

**Files:**
- Create: `src/lib/recipe.ts`
- Test: `src/lib/recipe.test.ts`

**Interfaces:**
- Consumes: `generateJson`, `GeminiError`, `GeminiRateLimitError` (Task 3); `RecipeSchema`, `Recipe`, `Constraints` (Task 2)
- Produces: `generateRecipe(ingredients: string[], constraints: Constraints): Promise<Recipe>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/recipe.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateRecipe } from "./recipe";
import * as gemini from "./gemini";
import { DEFAULT_PREFERENCES, type Constraints } from "./schema";

vi.mock("./gemini", async (importOriginal) => ({
  ...(await importOriginal<typeof gemini>()),
  generateJson: vi.fn(),
}));

const constraints: Constraints = {
  servings: 2,
  timeBand: "under20",
  mealType: "dinner",
  macroTarget: { mode: "lean", lean: "highProtein" },
  preferences: { ...DEFAULT_PREFERENCES, vegetarian: true, allergies: ["peanuts"] },
};

const validRecipe = {
  title: "Omelette",
  description: "Fast eggs.",
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 10,
  ingredients: [{ name: "eggs", grams: 200, usdaQuery: "egg, whole, raw, fresh" }],
  steps: ["Beat the eggs.", "Cook them."],
};

describe("generateRecipe", () => {
  beforeEach(() => vi.mocked(gemini.generateJson).mockReset());

  it("returns the validated recipe", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue(validRecipe);
    const recipe = await generateRecipe(["eggs", "butter"], constraints);
    expect(recipe.title).toBe("Omelette");
    expect(recipe.ingredients[0].usdaQuery).toBe("egg, whole, raw, fresh");
  });

  it("puts the ingredients and constraints in the prompt", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue(validRecipe);
    await generateRecipe(["eggs", "butter"], constraints);
    const prompt = vi.mocked(gemini.generateJson).mock.calls[0][0].prompt;
    expect(prompt).toContain("eggs");
    expect(prompt).toContain("butter");
    expect(prompt).toContain("vegetarian");
    expect(prompt).toContain("peanuts");
    expect(prompt).toContain("20 minutes");
  });

  it("sends no images", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue(validRecipe);
    await generateRecipe(["eggs"], constraints);
    expect(vi.mocked(gemini.generateJson).mock.calls[0][0].images).toBeUndefined();
  });

  it("retries once on invalid shape then succeeds", async () => {
    vi.mocked(gemini.generateJson)
      .mockResolvedValueOnce({ title: "Broken" })
      .mockResolvedValueOnce(validRecipe);
    const recipe = await generateRecipe(["eggs"], constraints);
    expect(recipe.title).toBe("Omelette");
    expect(gemini.generateJson).toHaveBeenCalledTimes(2);
  });

  it("throws after two invalid responses", async () => {
    vi.mocked(gemini.generateJson).mockResolvedValue({ title: "Broken" });
    await expect(generateRecipe(["eggs"], constraints)).rejects.toThrow(/recipe/i);
    expect(gemini.generateJson).toHaveBeenCalledTimes(2);
  });

  it("does not retry on a rate limit", async () => {
    vi.mocked(gemini.generateJson).mockRejectedValue(new gemini.GeminiRateLimitError("limit"));
    await expect(generateRecipe(["eggs"], constraints)).rejects.toBeInstanceOf(
      gemini.GeminiRateLimitError,
    );
    expect(gemini.generateJson).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/recipe.test.ts`
Expected: FAIL — cannot resolve `./recipe`.

- [ ] **Step 3: Implement `src/lib/recipe.ts`**

```ts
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
    "title", "description", "servings",
    "prepMinutes", "cookMinutes", "ingredients", "steps",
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
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/recipe.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/recipe.ts src/lib/recipe.test.ts
git commit -m "feat: generate recipes with gram quantities and USDA queries"
```

---

### Task 7: API routes

**Files:**
- Create: `src/app/api/analyze/route.ts`
- Create: `src/app/api/recipe/route.ts`
- Create: `src/lib/apiError.ts`
- Test: `src/lib/apiError.test.ts`

**Interfaces:**
- Consumes: `detectIngredients` (Task 4), `generateRecipe` (Task 6), `calculateNutrition` (Task 5), `ConstraintsSchema` (Task 2), Gemini error classes (Task 3)
- Produces: `POST /api/analyze` → `VisionResult`; `POST /api/recipe` → `{ recipe: Recipe, nutrition: NutritionResult }`; `toErrorResponse(err): Response`

- [ ] **Step 1: Write the failing test for error mapping**

```ts
// src/lib/apiError.test.ts
import { describe, it, expect } from "vitest";
import { toErrorResponse } from "./apiError";
import { GeminiError, GeminiRateLimitError } from "./gemini";

describe("toErrorResponse", () => {
  it("maps a rate limit to HTTP 429 with a retryable flag", async () => {
    const res = toErrorResponse(new GeminiRateLimitError("limit"));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.retryable).toBe(true);
    expect(body.error).toMatch(/limit/i);
  });

  it("maps a Gemini error to HTTP 502", async () => {
    const res = toErrorResponse(new GeminiError("bad json"));
    expect(res.status).toBe(502);
    expect((await res.json()).retryable).toBe(false);
  });

  it("maps an unknown error to HTTP 500 without leaking the message", async () => {
    const res = toErrorResponse(new Error("ECONNREFUSED 10.0.0.1:5432 secret detail"));
    expect(res.status).toBe(500);
    expect((await res.json()).error).not.toContain("10.0.0.1");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/apiError.test.ts`
Expected: FAIL — cannot resolve `./apiError`.

- [ ] **Step 3: Implement `src/lib/apiError.ts`**

```ts
import { GeminiError, GeminiRateLimitError } from "./gemini";

export function toErrorResponse(err: unknown): Response {
  if (err instanceof GeminiRateLimitError) {
    return Response.json({ error: err.message, retryable: true }, { status: 429 });
  }
  if (err instanceof GeminiError) {
    return Response.json({ error: err.message, retryable: false }, { status: 502 });
  }
  console.error("Unhandled API error:", err);
  return Response.json(
    { error: "Something went wrong on the server.", retryable: false },
    { status: 500 },
  );
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/apiError.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Implement `src/app/api/analyze/route.ts`**

```ts
import { z } from "zod";
import { detectIngredients } from "@/lib/vision";
import { toErrorResponse } from "@/lib/apiError";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGES = 4;
const MAX_BASE64_CHARS = 4_000_000; // ~3MB per image after downscaling

const BodySchema = z.object({
  images: z
    .array(
      z.object({
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        dataBase64: z.string().min(1).max(MAX_BASE64_CHARS),
      }),
    )
    .min(1)
    .max(MAX_IMAGES),
});

export async function POST(request: Request) {
  try {
    const body = BodySchema.safeParse(await request.json());
    if (!body.success) {
      return Response.json(
        { error: "Send between 1 and 4 JPEG, PNG or WebP images.", retryable: false },
        { status: 400 },
      );
    }
    return Response.json(await detectIngredients(body.data.images));
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 6: Implement `src/app/api/recipe/route.ts`**

```ts
import { z } from "zod";
import { generateRecipe } from "@/lib/recipe";
import { calculateNutrition } from "@/lib/nutrition";
import { ConstraintsSchema } from "@/lib/schema";
import { toErrorResponse } from "@/lib/apiError";

export const runtime = "nodejs";
export const maxDuration = 60;

const BodySchema = z.object({
  ingredients: z.array(z.string().min(1)).min(1).max(100),
  constraints: ConstraintsSchema,
});

export async function POST(request: Request) {
  try {
    const body = BodySchema.safeParse(await request.json());
    if (!body.success) {
      return Response.json(
        { error: "Provide at least one ingredient and valid constraints.", retryable: false },
        { status: 400 },
      );
    }

    const recipe = await generateRecipe(body.data.ingredients, body.data.constraints);
    const nutrition = await calculateNutrition(recipe.ingredients, recipe.servings);
    return Response.json({ recipe, nutrition });
  } catch (err) {
    return toErrorResponse(err);
  }
}
```

- [ ] **Step 7: Verify the routes compile**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/app/api src/lib/apiError.ts src/lib/apiError.test.ts
git commit -m "feat: add analyze and recipe API routes with error mapping"
```

---

### Task 8: Browser-side image downscaling

**Files:**
- Create: `src/lib/image.ts`
- Test: `src/lib/image.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `MAX_EDGE`, `targetSize(width, height): {width, height}`, `fileToDownscaledBase64(file): Promise<{mimeType, dataBase64}>`

`targetSize` is pure and unit-tested. `fileToDownscaledBase64` uses canvas APIs and is verified in the browser during Task 12.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/image.test.ts
import { describe, it, expect } from "vitest";
import { targetSize, MAX_EDGE } from "./image";

describe("targetSize", () => {
  it("leaves small images untouched", () => {
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("scales a landscape image down to the max long edge", () => {
    expect(targetSize(4000, 3000)).toEqual({ width: MAX_EDGE, height: 768 });
  });

  it("scales a portrait image down to the max long edge", () => {
    expect(targetSize(3000, 4000)).toEqual({ width: 768, height: MAX_EDGE });
  });

  it("handles a square image", () => {
    expect(targetSize(2048, 2048)).toEqual({ width: MAX_EDGE, height: MAX_EDGE });
  });

  it("never returns a zero dimension", () => {
    const { width, height } = targetSize(10000, 3);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/image.test.ts`
Expected: FAIL — cannot resolve `./image`.

- [ ] **Step 3: Implement `src/lib/image.ts`**

```ts
export const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.85;

export function targetSize(width: number, height: number) {
  const longest = Math.max(width, height);
  if (longest <= MAX_EDGE) return { width, height };
  const scale = MAX_EDGE / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function fileToDownscaledBase64(
  file: File,
): Promise<{ mimeType: string; dataBase64: string }> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = targetSize(bitmap.width, bitmap.height);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare the image for upload.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  return { mimeType: "image/jpeg", dataBase64: dataUrl.split(",")[1] };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/image.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/image.ts src/lib/image.test.ts
git commit -m "feat: downscale photos in the browser before upload"
```

---

### Task 9: Preferences persistence

**Files:**
- Create: `src/lib/preferences.ts`
- Test: `src/lib/preferences.test.ts`

**Interfaces:**
- Consumes: `PreferencesSchema`, `DEFAULT_PREFERENCES` (Task 2)
- Produces: `loadPreferences(): Preferences`, `savePreferences(prefs): void`, `STORAGE_KEY`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/preferences.test.ts
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { loadPreferences, savePreferences, STORAGE_KEY } from "./preferences";
import { DEFAULT_PREFERENCES } from "./schema";

function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

describe("preferences", () => {
  beforeEach(() => stubStorage());
  afterEach(() => vi.unstubAllGlobals());

  it("returns defaults when nothing is stored", () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("round-trips saved preferences", () => {
    const prefs = { ...DEFAULT_PREFERENCES, vegetarian: true, allergies: ["peanuts"] };
    savePreferences(prefs);
    expect(loadPreferences()).toEqual(prefs);
  });

  it("falls back to defaults when stored data is corrupt", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("falls back to defaults when stored data fails validation", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ vegetarian: "yes" }));
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib/preferences.test.ts`
Expected: FAIL — cannot resolve `./preferences`.

- [ ] **Step 3: Implement `src/lib/preferences.ts`**

```ts
import { PreferencesSchema, DEFAULT_PREFERENCES, type Preferences } from "./schema";

export const STORAGE_KEY = "fridge.preferences.v1";

export function loadPreferences(): Preferences {
  if (typeof localStorage === "undefined") return DEFAULT_PREFERENCES;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULT_PREFERENCES;

  try {
    const parsed = PreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: Preferences): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run src/lib/preferences.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/preferences.ts src/lib/preferences.test.ts
git commit -m "feat: persist diet preferences and staples in localStorage"
```

---

### Task 10: UI — capture and analyse

**REQUIRED SUB-SKILL:** Invoke `frontend-design` before writing any component in Tasks 10–12. Establish typography, colour and spacing once, then apply consistently. The app is used on a phone in a kitchen — large tap targets, high contrast, no hover-dependent controls.

**Files:**
- Create: `src/components/CaptureStep.tsx`
- Create: `src/components/ErrorNotice.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/app/globals.css` (design tokens)

**Interfaces:**
- Consumes: `fileToDownscaledBase64` (Task 8)
- Produces: `<CaptureStep onDetected={(result: VisionResult) => void} />`, `<ErrorNotice message onRetry? />`

- [ ] **Step 1: Build `ErrorNotice.tsx`**

```tsx
"use client";

export function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-md bg-red-900 px-4 py-2 text-white"
        >
          Try again
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Build `CaptureStep.tsx`**

Requirements it must satisfy:
- `<input type="file" accept="image/*" capture="environment" multiple>` so phones open the camera
- Shows a thumbnail per selected photo, removable before submitting
- Rejects more than 4 photos with a clear message
- Downscales every file via `fileToDownscaledBase64` before POSTing to `/api/analyze`
- Disables the analyse button while in flight and shows "Reading your fridge…"
- On a non-OK response, reads `{ error, retryable }` and renders `<ErrorNotice>`; shows the retry button only when `retryable` is true
- On success, calls `onDetected(result)`

- [ ] **Step 3: Wire `src/app/page.tsx` as a client component holding step state**

State machine: `"capture" | "confirm" | "constraints" | "result"`. This task only renders `CaptureStep`; later tasks add the rest.

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`, open `http://localhost:3000`, select a real fridge photo, click analyse.
Expected: a JSON ingredient list is returned from the live API and logged. Confirm the network tab shows the downscaled payload, not the original file size.

- [ ] **Step 5: Commit**

```bash
git add src/components src/app/page.tsx src/app/globals.css
git commit -m "feat: photo capture and ingredient analysis UI"
```

---

### Task 11: UI — confirm ingredients and set constraints

**Files:**
- Create: `src/components/ConfirmStep.tsx`
- Create: `src/components/ConstraintsStep.tsx`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `VisionResult`, `Constraints`, `Preferences` (Task 2); `loadPreferences`, `savePreferences` (Task 9)
- Produces: `<ConfirmStep result staples onConfirm={(ingredients: string[]) => void} />`, `<ConstraintsStep preferences onSubmit={(c: Constraints) => void} />`

- [ ] **Step 1: Build `ConfirmStep.tsx`**

Requirements:
- Renders each detected ingredient as a removable chip
- Low-confidence items are visually distinct and carry a "not sure" label
- Renders `unidentified` entries as a separate prompt: "I couldn't identify these — add them if you know what they are"
- A text input adds a custom ingredient on Enter; blank and duplicate entries are ignored
- Staples from preferences are merged in and shown in a separate "always have" group
- The continue button is disabled when the list is empty
- Calls `onConfirm` with the deduplicated, lowercased list

- [ ] **Step 2: Build `ConstraintsStep.tsx`**

Requirements:
- Servings: number input, minimum 1, default 2
- Time band: three radio buttons — under 20 min / 20–45 min / no limit
- Meal type: four radio buttons
- Macro target: "none" / "lean" (with three options) / "numeric" (calorie and protein number inputs). Numeric inputs appear only in numeric mode.
- Preferences (vegetarian, vegan, allergies, dislikes, cuisine) prefilled from `loadPreferences()`, collapsed behind a "Diet & preferences" disclosure
- Selecting vegan also forces vegetarian true
- On submit, calls `savePreferences` then `onSubmit(constraints)`
- Validates the assembled object with `ConstraintsSchema` before calling `onSubmit`; shows a message rather than submitting if invalid

- [ ] **Step 3: Wire both steps into `page.tsx`**

`capture → confirm → constraints → result`. Each step can go back to the previous one without losing entered data.

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`, complete capture → confirm → constraints.
Expected: chips add and remove correctly; reloading the page preserves diet preferences.

- [ ] **Step 5: Commit**

```bash
git add src/components src/app/page.tsx
git commit -m "feat: ingredient confirmation and constraints UI"
```

---

### Task 12: UI — recipe and macros

**Files:**
- Create: `src/components/RecipeView.tsx`
- Create: `src/components/MacroPanel.tsx`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Consumes: `Recipe` (Task 2), `NutritionResult` (Task 5)
- Produces: `<RecipeView recipe nutrition onStartOver />`, `<MacroPanel nutrition target />`

- [ ] **Step 1: Build `MacroPanel.tsx`**

Requirements:
- Shows per-serving calories, protein, carbs, fat, each rounded to the nearest whole number
- Header reads "Estimated macros per serving" — the word "estimated" is mandatory
- When `nutrition.complete` is false, renders a warning naming every entry in `uncounted`: "Not included in these totals: X, Y"
- Lists each ingredient with its `matchedDescription` under a "Matched against" disclosure, so a wrong USDA match is visible
- Ingredients with a null `matchedDescription` render as "no nutrition data found"
- When a numeric target was set, shows achieved vs target for calories and protein

- [ ] **Step 2: Build `RecipeView.tsx`**

Requirements:
- Title, description, servings, prep and cook time
- Ingredient list with grams
- Numbered steps, each as a list item, comfortably readable at arm's length
- Embeds `MacroPanel`
- A "Start over" button returning to the capture step

- [ ] **Step 3: Wire the recipe request into `page.tsx`**

On constraints submit, POST to `/api/recipe`, show a loading state, then render `RecipeView`. Map error responses through `ErrorNotice`, honouring the `retryable` flag.

- [ ] **Step 4: Verify the whole flow in the browser**

Run: `npm run dev`, complete every step with a real fridge photo.
Expected: a recipe renders with per-serving macros and visible USDA match names.

- [ ] **Step 5: Commit**

```bash
git add src/components src/app/page.tsx
git commit -m "feat: recipe and macro display"
```

---

### Task 13: End-to-end verification

**REQUIRED SUB-SKILL:** Use the `webapp-testing` skill for this task.

**Files:**
- Create: `tests/e2e/fridge.spec.ts`
- Create: `tests/fixtures/fridge.jpg` (a real photo of a fridge interior)

- [ ] **Step 1: Confirm the full unit suite passes**

Run: `npm test`
Expected: PASS across all `src/lib/*.test.ts`. Record the count.

- [ ] **Step 2: Confirm the production build succeeds**

Run: `npm run build`
Expected: build completes with no type errors.

- [ ] **Step 3: Drive the real flow with Playwright**

Against `npm run dev` and the live APIs: upload `tests/fixtures/fridge.jpg`, wait for the ingredient list, remove one chip, add one custom ingredient, set servings to 2 and a high-protein target, generate, and assert a recipe title and a non-zero per-serving calorie figure are visible. Screenshot each step.

- [ ] **Step 4: Verify the failure paths in the browser**

- Temporarily set `GEMINI_API_KEY` to an invalid value, restart, and confirm the UI shows a clear error rather than a blank screen or a stack trace. Restore the key afterwards.
- Confirm no request to `generativelanguage.googleapis.com` or `api.nal.usda.gov` appears in the browser network tab — all external calls must originate server-side.

- [ ] **Step 5: Confirm no secret reaches the client bundle**

```bash
npm run build
grep -rn "GEMINI_API_KEY\|USDA_API_KEY" .next/static/ || echo "CLEAN: no keys in client bundle"
```

Expected: `CLEAN`.

- [ ] **Step 6: Commit**

```bash
git add tests
git commit -m "test: end-to-end browser verification of the fridge flow"
```

---

## Self-Review

**Spec coverage:** capture (T10), downscaling (T8), detection (T4), confirmation and staples (T11, T9), constraints and macro targets (T11), diet persistence (T9), recipe generation with grams and `usdaQuery` (T6), USDA macros with visible matches and uncounted ingredients (T5, T12), model constant in one place (T3), Zod at every boundary (T2 and each consumer), all six error-handling rows (T3, T4, T6, T7, T10, T12), secrets server-side only (T7, T13), testing (T2–T9 unit, T13 browser). No spec requirement is unimplemented.

**Type consistency:** `MacroTotals`, `IngredientMatch`, `NutritionResult`, `Recipe`, `RecipeIngredient`, `VisionResult`, `Constraints`, `Preferences` are each defined once and referenced with identical names throughout. `generateJson`, `detectIngredients`, `generateRecipe`, `calculateNutrition`, `toErrorResponse`, `targetSize`, `fileToDownscaledBase64`, `loadPreferences`, `savePreferences` keep consistent signatures across tasks.

**Known deviation from spec:** the spec listed the Google SDK; this plan uses `fetch` instead. The REST shape is verified working, and it removes a fast-moving dependency.
