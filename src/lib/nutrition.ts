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
