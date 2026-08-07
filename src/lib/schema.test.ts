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
    tradition: "French",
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
