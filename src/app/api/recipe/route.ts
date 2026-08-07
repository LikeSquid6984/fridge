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
