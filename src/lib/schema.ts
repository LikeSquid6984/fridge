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
  tradition: z.string().min(1),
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
