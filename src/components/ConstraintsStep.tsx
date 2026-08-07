"use client";

import { useState } from "react";
import {
  ConstraintsSchema,
  type Constraints,
  type Preferences,
} from "@/lib/schema";
import { savePreferences } from "@/lib/preferences";
import { ErrorNotice } from "./ErrorNotice";
import { Shell, PrimaryButton, accentFor } from "./Shell";

const TIME_BANDS: { value: Constraints["timeBand"]; label: string }[] = [
  { value: "under20", label: "Under 20 min" },
  { value: "20to45", label: "20–45 min" },
  { value: "any", label: "No limit" },
];

const MEALS: Constraints["mealType"][] = ["breakfast", "lunch", "dinner", "snack"];

const LEANS: { value: NonNullable<Constraints["macroTarget"]["lean"]>; label: string }[] = [
  { value: "highProtein", label: "High protein" },
  { value: "lowCarb", label: "Low carb" },
  { value: "lowCalorie", label: "Low calorie" },
];

function Choice({
  selected,
  onClick,
  children,
  accent,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  accent: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="min-h-12 rounded-xl border px-4 text-[0.9rem] font-medium transition-colors"
      style={{
        borderColor: selected ? accent : "#2b3542",
        color: selected ? accent : "#93a8b2",
        backgroundColor: selected ? "rgba(240,180,41,0.08)" : "transparent",
      }}
    >
      {children}
    </button>
  );
}

export function ConstraintsStep({
  preferences,
  busy,
  error,
  onSubmit,
  onBack,
  onRetry,
}: {
  preferences: Preferences;
  busy: boolean;
  error: { message: string; retryable: boolean } | null;
  onSubmit: (constraints: Constraints) => void;
  onBack: () => void;
  onRetry?: () => void;
}) {
  const accent = accentFor(2);

  const [servings, setServings] = useState(2);
  const [timeBand, setTimeBand] = useState<Constraints["timeBand"]>("20to45");
  const [mealType, setMealType] = useState<Constraints["mealType"]>("dinner");
  const [mode, setMode] = useState<Constraints["macroTarget"]["mode"]>("none");
  const [lean, setLean] = useState<NonNullable<Constraints["macroTarget"]["lean"]>>("highProtein");
  const [calories, setCalories] = useState("600");
  const [protein, setProtein] = useState("40");
  const [prefs, setPrefs] = useState<Preferences>(preferences);
  const [showPrefs, setShowPrefs] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);

  function submit() {
    const macroTarget: Constraints["macroTarget"] =
      mode === "lean"
        ? { mode, lean }
        : mode === "numeric"
          ? {
              mode,
              calories: Number(calories) || undefined,
              protein: Number(protein) || undefined,
            }
          : { mode: "none" };

    const candidate = { servings, timeBand, mealType, macroTarget, preferences: prefs };
    const parsed = ConstraintsSchema.safeParse(candidate);

    if (!parsed.success) {
      setInvalid("Check the servings and any calorie or protein numbers — they must be above zero.");
      return;
    }

    setInvalid(null);
    savePreferences(prefs);
    onSubmit(parsed.data);
  }

  return (
    <Shell
      step={2}
      eyebrow="Set the terms"
      title="How are we cooking?"
      onBack={onBack}
      footer={
        <PrimaryButton accent={accent} disabled={busy} onClick={submit}>
          {busy ? "Writing your recipe…" : "Write the recipe"}
        </PrimaryButton>
      }
    >
      <div className="space-y-8">
        <section>
          <h2 className="plate mb-3 text-frost">Servings</h2>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setServings((s) => Math.max(1, s - 1))}
              className="min-h-12 min-w-12 rounded-xl border border-edge text-xl text-fridgelight"
              aria-label="One fewer serving"
            >
              −
            </button>
            <span className="readout w-10 text-center text-2xl text-fridgelight">{servings}</span>
            <button
              type="button"
              onClick={() => setServings((s) => Math.min(12, s + 1))}
              className="min-h-12 min-w-12 rounded-xl border border-edge text-xl text-fridgelight"
              aria-label="One more serving"
            >
              +
            </button>
          </div>
        </section>

        <section>
          <h2 className="plate mb-3 text-frost">Time</h2>
          <div className="grid grid-cols-3 gap-2">
            {TIME_BANDS.map((band) => (
              <Choice
                key={band.value}
                accent={accent}
                selected={timeBand === band.value}
                onClick={() => setTimeBand(band.value)}
              >
                {band.label}
              </Choice>
            ))}
          </div>
        </section>

        <section>
          <h2 className="plate mb-3 text-frost">Meal</h2>
          <div className="grid grid-cols-4 gap-2">
            {MEALS.map((meal) => (
              <Choice
                key={meal}
                accent={accent}
                selected={mealType === meal}
                onClick={() => setMealType(meal)}
              >
                <span className="capitalize">{meal}</span>
              </Choice>
            ))}
          </div>
        </section>

        <section>
          <h2 className="plate mb-3 text-frost">Macro target</h2>
          <div className="grid grid-cols-3 gap-2">
            <Choice accent={accent} selected={mode === "none"} onClick={() => setMode("none")}>
              None
            </Choice>
            <Choice accent={accent} selected={mode === "lean"} onClick={() => setMode("lean")}>
              Lean
            </Choice>
            <Choice accent={accent} selected={mode === "numeric"} onClick={() => setMode("numeric")}>
              Numbers
            </Choice>
          </div>

          {mode === "lean" && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              {LEANS.map((l) => (
                <Choice
                  key={l.value}
                  accent={accent}
                  selected={lean === l.value}
                  onClick={() => setLean(l.value)}
                >
                  {l.label}
                </Choice>
              ))}
            </div>
          )}

          {mode === "numeric" && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="lit rounded-xl p-3">
                <span className="plate block text-frost">kcal / serving</span>
                <input
                  type="number"
                  min={1}
                  value={calories}
                  onChange={(e) => setCalories(e.target.value)}
                  className="readout mt-1 w-full bg-transparent text-lg text-fridgelight"
                />
              </label>
              <label className="lit rounded-xl p-3">
                <span className="plate block text-frost">protein g / serving</span>
                <input
                  type="number"
                  min={1}
                  value={protein}
                  onChange={(e) => setProtein(e.target.value)}
                  className="readout mt-1 w-full bg-transparent text-lg text-fridgelight"
                />
              </label>
            </div>
          )}
        </section>

        <section>
          <button
            type="button"
            onClick={() => setShowPrefs((s) => !s)}
            aria-expanded={showPrefs}
            className="plate flex min-h-11 w-full items-center justify-between text-frost"
          >
            Diet &amp; preferences
            <span aria-hidden="true">{showPrefs ? "−" : "+"}</span>
          </button>

          {showPrefs && (
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Choice
                  accent={accent}
                  selected={prefs.vegetarian}
                  onClick={() =>
                    setPrefs((p) => ({
                      ...p,
                      vegetarian: !p.vegetarian,
                      vegan: !p.vegetarian ? p.vegan : false,
                    }))
                  }
                >
                  Vegetarian
                </Choice>
                <Choice
                  accent={accent}
                  selected={prefs.vegan}
                  onClick={() =>
                    setPrefs((p) => {
                      const vegan = !p.vegan;
                      return { ...p, vegan, vegetarian: vegan ? true : p.vegetarian };
                    })
                  }
                >
                  Vegan
                </Choice>
              </div>

              <label className="block">
                <span className="plate mb-1.5 block text-frost">Allergies</span>
                <input
                  value={prefs.allergies.join(", ")}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      allergies: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  placeholder="peanuts, shellfish"
                  className="lit min-h-12 w-full rounded-xl px-4 text-[0.95rem] text-fridgelight placeholder:text-frost/60"
                />
              </label>

              <label className="block">
                <span className="plate mb-1.5 block text-frost">Dislikes</span>
                <input
                  value={prefs.dislikes.join(", ")}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      dislikes: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                  placeholder="olives, coriander"
                  className="lit min-h-12 w-full rounded-xl px-4 text-[0.95rem] text-fridgelight placeholder:text-frost/60"
                />
              </label>

              <label className="block">
                <span className="plate mb-1.5 block text-frost">Cuisine leaning</span>
                <input
                  value={prefs.cuisine}
                  onChange={(e) => setPrefs((p) => ({ ...p, cuisine: e.target.value }))}
                  placeholder="north indian"
                  className="lit min-h-12 w-full rounded-xl px-4 text-[0.95rem] text-fridgelight placeholder:text-frost/60"
                />
              </label>
            </div>
          )}
        </section>

        {invalid && <ErrorNotice message={invalid} />}
        {error && (
          <ErrorNotice message={error.message} onRetry={error.retryable ? onRetry : undefined} />
        )}
      </div>
    </Shell>
  );
}
