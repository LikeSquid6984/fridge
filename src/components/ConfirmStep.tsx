"use client";

import { useMemo, useState } from "react";
import type { VisionResult } from "@/lib/schema";
import { Shell, PrimaryButton, accentFor } from "./Shell";

function normalise(name: string) {
  return name.trim().toLowerCase();
}

export function ConfirmStep({
  result,
  staples,
  onConfirm,
  onBack,
}: {
  result: VisionResult;
  staples: string[];
  onConfirm: (ingredients: string[]) => void;
  onBack: () => void;
}) {
  const accent = accentFor(1);

  const initial = useMemo(() => {
    const seen = new Set<string>();
    return result.ingredients.filter((i) => {
      const key = normalise(i.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [result.ingredients]);

  const [items, setItems] = useState(initial);
  const [extras, setExtras] = useState<string[]>([]);
  const [usedStaples, setUsedStaples] = useState<string[]>(staples);
  const [draft, setDraft] = useState("");

  const all = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const name of [...items.map((i) => i.name), ...extras, ...usedStaples]) {
      const key = normalise(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(key);
    }
    return out;
  }, [items, extras, usedStaples]);

  function addDraft() {
    const key = normalise(draft);
    if (!key || all.includes(key)) {
      setDraft("");
      return;
    }
    setExtras((prev) => [...prev, key]);
    setDraft("");
  }

  return (
    <Shell
      step={1}
      eyebrow="Check the shelves"
      title="Did I get it right?"
      intro="Cameras misread jars. Remove anything wrong and add what I couldn't see."
      onBack={onBack}
      footer={
        <PrimaryButton accent={accent} disabled={all.length === 0} onClick={() => onConfirm(all)}>
          Use {all.length} ingredient{all.length === 1 ? "" : "s"}
        </PrimaryButton>
      }
    >
      <div className="space-y-7">
        <section>
          <h2 className="plate mb-3 text-frost">Found in your photos</h2>
          {items.length === 0 ? (
            <p className="text-sm text-frost">
              Nothing left from the photos. Add ingredients by hand below.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {items.map((item, i) => (
                <li key={`${item.name}-${i}`}>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
                    className="lit flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-[0.9rem] text-fridgelight"
                  >
                    <span>{item.name}</span>
                    {item.confidence === "low" && (
                      <span className="readout text-[0.65rem] text-amber">not sure</span>
                    )}
                    <span aria-hidden="true" className="text-frost">
                      ×
                    </span>
                    <span className="sr-only">Remove {item.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {result.unidentified.length > 0 && (
          <section>
            <h2 className="plate mb-3 text-frost">I couldn&apos;t identify these</h2>
            <ul className="space-y-1.5 text-sm text-frost">
              {result.unidentified.map((note, i) => (
                <li key={i} className="border-l-2 border-edge pl-3">
                  {note}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-frost">Add them below if you know what they are.</p>
          </section>
        )}

        <section>
          <h2 className="plate mb-3 text-frost">Add anything else</h2>
          <div className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDraft();
                }
              }}
              placeholder="tinned tomatoes"
              aria-label="Add an ingredient"
              className="lit min-h-12 flex-1 rounded-xl px-4 text-[0.95rem] text-fridgelight placeholder:text-frost/60"
            />
            <button
              type="button"
              onClick={addDraft}
              className="min-h-12 rounded-xl border border-edge px-4 text-sm font-medium text-fridgelight"
            >
              Add
            </button>
          </div>

          {extras.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {extras.map((name, i) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => setExtras((prev) => prev.filter((_, j) => j !== i))}
                    className="flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-[0.9rem]"
                    style={{ borderColor: accent, color: accent }}
                  >
                    {name}
                    <span aria-hidden="true">×</span>
                    <span className="sr-only">Remove {name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {staples.length > 0 && (
          <section>
            <h2 className="plate mb-3 text-frost">Always in your kitchen</h2>
            <ul className="flex flex-wrap gap-2">
              {staples.map((name) => {
                const on = usedStaples.includes(name);
                return (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() =>
                        setUsedStaples((prev) =>
                          on ? prev.filter((s) => s !== name) : [...prev, name],
                        )
                      }
                      aria-pressed={on}
                      className="min-h-11 rounded-xl border px-3.5 text-[0.9rem] transition-colors"
                      style={{
                        borderColor: on ? accent : "#2b3542",
                        color: on ? accent : "#93a8b2",
                      }}
                    >
                      {name}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Shell>
  );
}
