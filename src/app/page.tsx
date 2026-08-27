"use client";

import { useEffect, useState } from "react";
import { CaptureStep } from "@/components/CaptureStep";
import { ConfirmStep } from "@/components/ConfirmStep";
import { ConstraintsStep } from "@/components/ConstraintsStep";
import { RecipeView } from "@/components/RecipeView";
import { loadPreferences } from "@/lib/preferences";
import type { NutritionResult } from "@/lib/nutrition";
import {
  DEFAULT_PREFERENCES,
  type Constraints,
  type Preferences,
  type Recipe,
  type VisionResult,
} from "@/lib/schema";

type Step = "capture" | "confirm" | "constraints" | "result";

interface Cooked {
  recipe: Recipe;
  nutrition: NutritionResult;
  target: Constraints["macroTarget"];
}

export default function Home() {
  const [step, setStep] = useState<Step>("capture");
  const [detected, setDetected] = useState<VisionResult | null>(null);
  const [ingredients, setIngredients] = useState<string[]>([]);
  const [cooked, setCooked] = useState<Cooked | null>(null);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [lastConstraints, setLastConstraints] = useState<Constraints | null>(null);

  // Reading localStorage during render (instead of after mount) would make the
  // client's first render diverge from the server-rendered HTML and trigger a
  // hydration mismatch, so this intentionally reads it in an effect instead.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setPreferences(loadPreferences()), []);

  async function requestRecipe(constraints: Constraints) {
    setLastConstraints(constraints);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredients, constraints }),
      });
      const payload = await res.json();

      if (!res.ok) {
        setError({
          message: payload.error ?? "The recipe could not be written.",
          retryable: Boolean(payload.retryable),
        });
        return;
      }

      setCooked({
        recipe: payload.recipe as Recipe,
        nutrition: payload.nutrition as NutritionResult,
        target: constraints.macroTarget,
      });
      setStep("result");
    } catch {
      setError({
        message: "Could not reach the server. Check your connection and try again.",
        retryable: true,
      });
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setDetected(null);
    setIngredients([]);
    setCooked(null);
    setError(null);
    setLastConstraints(null);
    setStep("capture");
  }

  if (step === "capture" || !detected) {
    return (
      <CaptureStep
        onDetected={(result) => {
          setDetected(result);
          setStep("confirm");
        }}
      />
    );
  }

  if (step === "confirm") {
    return (
      <ConfirmStep
        result={detected}
        staples={preferences.staples}
        onBack={() => setStep("capture")}
        onConfirm={(list) => {
          setIngredients(list);
          setStep("constraints");
        }}
      />
    );
  }

  if (step === "constraints" || !cooked) {
    return (
      <ConstraintsStep
        preferences={preferences}
        busy={busy}
        error={error}
        onBack={() => setStep("confirm")}
        onSubmit={requestRecipe}
        onRetry={() => lastConstraints && requestRecipe(lastConstraints)}
      />
    );
  }

  return (
    <RecipeView
      recipe={cooked.recipe}
      nutrition={cooked.nutrition}
      target={cooked.target}
      onStartOver={startOver}
    />
  );
}
