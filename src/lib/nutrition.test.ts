import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { calculateNutrition } from "./nutrition";

function usdaFood(
  description: string,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
) {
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
      [
        {
          name: "chicken breast",
          grams: 200,
          usdaQuery: "chicken, broiler, breast, meat only, raw",
        },
      ],
      1,
    );
    expect(result.total.calories).toBeCloseTo(240, 1);
    expect(result.total.protein).toBeCloseTo(45, 1);
    expect(result.complete).toBe(true);
  });

  it("divides totals by servings", async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockSearch([usdaFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5)]),
    );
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
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.searchParams.get("dataType")).toBe("Foundation,SR Legacy");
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
      [
        {
          name: "chicken breast",
          grams: 100,
          usdaQuery: "chicken, broiler, breast, meat only, raw",
        },
      ],
      1,
    );
    expect(result.matches[0].matchedDescription).toBe(
      "Chicken, broiler, breast, meat only, raw",
    );
    expect(result.matches[0].matchedDescription).not.toMatch(/lunchmeat/i);
  });

  it("caches repeated queries so USDA is called once per distinct query", async () => {
    vi.mocked(fetch).mockResolvedValue(
      mockSearch([usdaFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5)]),
    );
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
    vi.mocked(fetch).mockImplementation(() => Promise.reject(new Error("network down")));
    const result = await calculateNutrition(
      [{ name: "eggs", grams: 100, usdaQuery: "egg, whole, raw" }],
      1,
    );
    expect(result.complete).toBe(false);
    expect(result.uncounted).toEqual(["eggs"]);
  });
});
