import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { loadPreferences, savePreferences, STORAGE_KEY } from "./preferences";
import { DEFAULT_PREFERENCES } from "./schema";

function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

describe("preferences", () => {
  beforeEach(() => stubStorage());
  afterEach(() => vi.unstubAllGlobals());

  it("returns defaults when nothing is stored", () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("round-trips saved preferences", () => {
    const prefs = { ...DEFAULT_PREFERENCES, vegetarian: true, allergies: ["peanuts"] };
    savePreferences(prefs);
    expect(loadPreferences()).toEqual(prefs);
  });

  it("falls back to defaults when stored data is corrupt", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("falls back to defaults when stored data fails validation", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ vegetarian: "yes" }));
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("preserves a customised staples list", () => {
    const prefs = { ...DEFAULT_PREFERENCES, staples: ["soy sauce", "sesame oil"] };
    savePreferences(prefs);
    expect(loadPreferences().staples).toEqual(["soy sauce", "sesame oil"]);
  });
});
