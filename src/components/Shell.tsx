"use client";

import type { ReactNode } from "react";

export const STEPS = ["Photograph", "Confirm", "Constraints", "Cook"] as const;
export type StepIndex = 0 | 1 | 2 | 3;

/*
  The accent warms as the user moves from cold storage to a cooked meal.
  This is the page's signature: progress is a temperature, not a percentage.
*/
const ACCENTS = ["#e8f4f2", "#a9cfc4", "#f0b429", "#e2703a"] as const;

export function accentFor(step: StepIndex) {
  return ACCENTS[step];
}

export function Shell({
  step,
  eyebrow,
  title,
  intro,
  children,
  footer,
  onBack,
}: {
  step: StepIndex;
  eyebrow: string;
  title: string;
  intro?: string;
  children: ReactNode;
  footer?: ReactNode;
  onBack?: () => void;
}) {
  const accent = accentFor(step);

  return (
    <div
      className="mx-auto flex min-h-dvh w-full max-w-[34rem] flex-col px-5 pb-32 pt-7"
      style={{ ["--step-accent" as string]: accent }}
    >
      <header className="mb-8">
        <div className="mb-6 flex items-baseline justify-between">
          <span className="plate text-frost">Cold Start</span>
          <span className="readout text-[0.6875rem] text-frost">
            {step + 1}/{STEPS.length}
          </span>
        </div>

        {/* Temperature bar: each segment carries its own step's colour. */}
        <div className="flex gap-1.5" aria-hidden="true">
          {STEPS.map((label, i) => (
            <div
              key={label}
              className="h-[3px] flex-1 rounded-full transition-colors duration-500"
              style={{
                backgroundColor: i <= step ? ACCENTS[i] : "#2b3542",
              }}
            />
          ))}
        </div>

        <div className="mt-7">
          <p className="plate mb-2" style={{ color: accent }}>
            {eyebrow}
          </p>
          <h1 className="display text-[2rem] text-fridgelight">{title}</h1>
          {intro && <p className="mt-3 text-[0.95rem] leading-relaxed text-frost">{intro}</p>}
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {(footer || onBack) && (
        <div className="fixed inset-x-0 bottom-0 border-t border-edge bg-night/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[34rem] items-center gap-3 px-5 py-4">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-12 rounded-xl border border-edge px-4 text-sm font-medium text-frost transition-colors hover:text-fridgelight"
              >
                Back
              </button>
            )}
            <div className="flex-1">{footer}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PrimaryButton({
  children,
  disabled,
  onClick,
  accent,
  type = "button",
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  accent: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="min-h-12 w-full rounded-xl px-5 text-[0.95rem] font-semibold text-night transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
      style={{ backgroundColor: accent }}
    >
      {children}
    </button>
  );
}
