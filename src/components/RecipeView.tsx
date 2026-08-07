"use client";

import type { NutritionResult } from "@/lib/nutrition";
import type { Constraints, Recipe } from "@/lib/schema";
import { MacroPanel } from "./MacroPanel";
import { Shell, PrimaryButton, accentFor } from "./Shell";

export function RecipeView({
  recipe,
  nutrition,
  target,
  onStartOver,
}: {
  recipe: Recipe;
  nutrition: NutritionResult;
  target: Constraints["macroTarget"];
  onStartOver: () => void;
}) {
  const accent = accentFor(3);
  const total = recipe.prepMinutes + recipe.cookMinutes;

  return (
    <Shell
      step={3}
      eyebrow={recipe.tradition}
      title={recipe.title}
      intro={recipe.description}
      footer={
        <PrimaryButton accent={accent} onClick={onStartOver}>
          Start over
        </PrimaryButton>
      }
    >
      <div className="space-y-8">
        <dl className="grid grid-cols-3 gap-3">
          <div>
            <dt className="plate mb-1 text-frost">Serves</dt>
            <dd className="readout text-lg text-fridgelight">{recipe.servings}</dd>
          </div>
          <div>
            <dt className="plate mb-1 text-frost">Prep</dt>
            <dd className="readout text-lg text-fridgelight">{recipe.prepMinutes} min</dd>
          </div>
          <div>
            <dt className="plate mb-1 text-frost">Total</dt>
            <dd className="readout text-lg text-fridgelight">{total} min</dd>
          </div>
        </dl>

        <MacroPanel nutrition={nutrition} target={target} />

        <section>
          <h2 className="plate mb-3 text-frost">You need</h2>
          <ul className="divide-y divide-edge border-y border-edge">
            {recipe.ingredients.map((ing, i) => (
              <li key={`${ing.name}-${i}`} className="flex items-baseline justify-between py-2.5">
                <span className="text-[0.95rem] text-fridgelight">{ing.name}</span>
                <span className="readout text-sm text-frost">{Math.round(ing.grams)}g</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="plate mb-4 text-frost">Method</h2>
          <ol className="space-y-5">
            {recipe.steps.map((step, i) => (
              <li key={i} className="flex gap-4">
                <span
                  className="readout shrink-0 pt-0.5 text-sm"
                  style={{ color: accent }}
                  aria-hidden="true"
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="text-[1.02rem] leading-relaxed text-fridgelight">{step}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Shell>
  );
}
