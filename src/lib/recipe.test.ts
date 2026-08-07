import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateRecipe, stripStepNumber } from "./recipe";
import { GeminiRateLimitError } from "./gemini";
import { DEFAULT_PREFERENCES, type Constraints } from "./schema";

// Stubs `fetch` rather than mocking the gemini module — see the note in
// vision.test.ts for why module mocking is unusable for error cases here.

function modelResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
  } as unknown as Response;
}

function promptOf(callIndex: number): string {
  const body = JSON.parse(String(vi.mocked(fetch).mock.calls[callIndex][1]!.body));
  const parts = body.contents[0].parts as { text?: string }[];
  return parts.map((p) => p.text ?? "").join("\n");
}

const constraints: Constraints = {
  servings: 2,
  timeBand: "under20",
  mealType: "dinner",
  macroTarget: { mode: "lean", lean: "highProtein" },
  preferences: { ...DEFAULT_PREFERENCES, vegetarian: true, allergies: ["peanuts"] },
};

const validRecipe = {
  title: "Omelette",
  tradition: "French",
  description: "Fast eggs.",
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 10,
  ingredients: [{ name: "eggs", grams: 200, usdaQuery: "egg, whole, raw, fresh" }],
  steps: ["Beat the eggs.", "Cook them."],
};

describe("stripStepNumber", () => {
  it.each([
    ["1. Peel the onion.", "Peel the onion."],
    ["2) Heat the oil.", "Heat the oil."],
    ["Step 3: Season well.", "Season well."],
    ["10 - Rest the meat.", "Rest the meat."],
    ["- Chop the garlic.", "Chop the garlic."],
    ["Add 2 tablespoons of oil.", "Add 2 tablespoons of oil."],
    ["Simmer for 15 minutes.", "Simmer for 15 minutes."],
  ])("%s -> %s", (input, expected) => {
    expect(stripStepNumber(input)).toBe(expected);
  });
});

describe("generateRecipe", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the validated recipe", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    const recipe = await generateRecipe(["eggs", "butter"], constraints);
    expect(recipe.title).toBe("Omelette");
    expect(recipe.ingredients[0].usdaQuery).toBe("egg, whole, raw, fresh");
  });

  it("puts the ingredients and constraints in the prompt", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["eggs", "butter"], constraints);
    const prompt = promptOf(0);
    expect(prompt).toContain("eggs");
    expect(prompt).toContain("butter");
    expect(prompt).toContain("vegetarian");
    expect(prompt).toContain("peanuts");
    expect(prompt).toContain("20 minutes");
  });

  it("tells the model to write USDA-shaped queries", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["chicken"], constraints);
    expect(promptOf(0)).toContain("usdaQuery");
    expect(promptOf(0)).toMatch(/lunchmeat/i);
  });

  it("sends no images", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["eggs"], constraints);
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body));
    const parts = body.contents[0].parts as Record<string, unknown>[];
    expect(parts.some((p) => "inline_data" in p)).toBe(false);
  });

  it("retries once on invalid shape then succeeds", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(modelResponse({ title: "Broken" }))
      .mockResolvedValueOnce(modelResponse(validRecipe));
    const recipe = await generateRecipe(["eggs"], constraints);
    expect(recipe.title).toBe("Omelette");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws after two invalid responses", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse({ title: "Broken" }));
    await expect(generateRecipe(["eggs"], constraints)).rejects.toThrow(/recipe/i);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry on a rate limit", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "rate limited",
    } as unknown as Response);
    await expect(generateRecipe(["eggs"], constraints)).rejects.toBeInstanceOf(
      GeminiRateLimitError,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("states a numeric macro target in the prompt", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["eggs"], {
      ...constraints,
      macroTarget: { mode: "numeric", calories: 600, protein: 40 },
    });
    const prompt = promptOf(0);
    expect(prompt).toContain("600");
    expect(prompt).toContain("40");
  });

  it("asks for a real dish from a named tradition", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["potato", "beetroot"], constraints);
    const prompt = promptOf(0);
    expect(prompt).toMatch(/established dish/i);
    expect(prompt).toMatch(/tradition/i);
    expect(prompt).toMatch(/Sauté/); // the banned invented-title example
  });

  it("strips model-added step numbering so the UI does not double-number", async () => {
    vi.mocked(fetch).mockResolvedValue(
      modelResponse({
        ...validRecipe,
        steps: ["1. Peel the onion.", "2) Heat the oil.", "Step 3: Season well."],
      }),
    );
    const recipe = await generateRecipe(["eggs"], constraints);
    expect(recipe.steps).toEqual(["Peel the onion.", "Heat the oil.", "Season well."]);
  });

  it("states vegan rather than vegetarian when vegan is set", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse(validRecipe));
    await generateRecipe(["eggs"], {
      ...constraints,
      preferences: { ...constraints.preferences, vegan: true },
    });
    expect(promptOf(0)).toContain("vegan");
  });
});
