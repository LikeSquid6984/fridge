"use client";

import { useState } from "react";
import type { NutritionResult } from "@/lib/nutrition";
import type { Constraints } from "@/lib/schema";

function round(n: number) {
  return Math.round(n);
}

function Figure({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <div>
      <p className="plate mb-1 text-frost">{label}</p>
      <p className="readout text-xl text-fridgelight">
        {round(value)}
        <span className="ml-0.5 text-xs text-frost">{unit}</span>
      </p>
    </div>
  );
}

export function MacroPanel({
  nutrition,
  target,
}: {
  nutrition: NutritionResult;
  target: Constraints["macroTarget"];
}) {
  const [showMatches, setShowMatches] = useState(false);
  const { perServing, uncounted, complete, matches } = nutrition;

  return (
    <section className="lit rounded-2xl p-5">
      <h2 className="plate mb-4 text-frost">Estimated macros per serving</h2>

      <div className="grid grid-cols-4 gap-3">
        <Figure label="kcal" value={perServing.calories} unit="" />
        <Figure label="protein" value={perServing.protein} unit="g" />
        <Figure label="carbs" value={perServing.carbs} unit="g" />
        <Figure label="fat" value={perServing.fat} unit="g" />
      </div>

      {target.mode === "numeric" && (
        <div className="mt-4 space-y-1 border-t border-edge pt-4">
          {target.calories && (
            <p className="readout text-sm text-frost">
              calories {round(perServing.calories)} of {target.calories} target
            </p>
          )}
          {target.protein && (
            <p className="readout text-sm text-frost">
              protein {round(perServing.protein)}g of {target.protein}g target
            </p>
          )}
        </div>
      )}

      {!complete && (
        <p
          role="status"
          className="mt-4 rounded-xl border border-amber/40 bg-amber/10 p-3 text-sm leading-relaxed text-amber"
        >
          Not included in these totals: {uncounted.join(", ")}. No nutrition data was found for
          them, so the real figures are higher.
        </p>
      )}

      <button
        type="button"
        onClick={() => setShowMatches((s) => !s)}
        aria-expanded={showMatches}
        className="plate mt-4 flex min-h-11 w-full items-center justify-between text-frost"
      >
        Matched against
        <span aria-hidden="true">{showMatches ? "−" : "+"}</span>
      </button>

      {showMatches && (
        <ul className="mt-2 space-y-2.5 border-t border-edge pt-3">
          {matches.map((m, i) => (
            <li key={`${m.name}-${i}`} className="text-sm">
              <span className="text-fridgelight">{m.name}</span>
              <span className="readout ml-2 text-xs text-frost">{round(m.grams)}g</span>
              <p className={m.matchedDescription ? "text-frost" : "text-amber"}>
                {m.matchedDescription ?? "no nutrition data found"}
              </p>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-xs leading-relaxed text-frost">
        Figures come from the USDA FoodData Central database, scaled by weight. Check the matches
        above if a number looks wrong.
      </p>
    </section>
  );
}
