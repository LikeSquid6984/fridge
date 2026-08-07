# Fridge → Recipe App — Design

**Date:** 2026-08-07 · **Status:** Approved

Photograph your fridge, confirm what it found, get a recipe with per-serving macros.

## Scope

**In:** photo capture, ingredient detection, ingredient confirmation, meal constraints,
diet preferences, macro targets, recipe generation, macro calculation.

**Out:** accounts, login, database, saved history, shopping lists, expiry tracking.
State lives in the browser (`localStorage` for preferences, React state for the session).

**Done means:** a real fridge photo taken on a phone yields, in about a minute, a recipe
using ingredients actually present, with macros in a sane range and visibly sourced.

## Stack

Next.js (TypeScript, App Router) · Tailwind · Zod · Vitest · Playwright.

A server is required because the API keys must never reach the browser. Next.js keeps
it to one process. Runs locally; accessed from a phone over the LAN.

## External services

### Gemini — `gemini-3.6-flash`

Free tier: ~10–15 req/min. Key in `x-goog-api-key` header. Images as `inline_data`
base64 parts. Structured output via `generationConfig.responseMimeType` +
`responseSchema`.

Verified live 2026-08-07: image input and `responseSchema` both work.

- `gemini-2.5-flash` — **404, "no longer available to new users"**. Listed but dead. Do
  not use.
- `gemini-2.0-flash` — 429 during testing. Free-tier limits are real and per-model.
- Fallbacks that returned 200: `gemini-3.5-flash`, `gemini-flash-latest`.

**The model name lives in one constant in `lib/gemini.ts`.** Google retires models fast;
this must stay a single-line edit.

`responseSchema` is enforced server-side, so malformed JSON is unlikely — but Zod
validation stays, since a schema does not make content semantically correct.

### USDA FoodData Central

Free, 1,000 req/hour. Searches restricted to `Foundation` and `SR Legacy` data types
(`Branded` is full of near-duplicate commercial products and matches badly).

## Macros

Macros are **not** asked of the model. The model reports quantities; code does the
arithmetic against USDA.

The recipe step already decides how much of each ingredient to use, so it emits that as
`{name, grams, usdaQuery}`. `nutrition.ts` looks up each `usdaQuery` (USDA gives
nutrients per 100g), multiplies, sums, divides by servings.

*Rejected:* model-estimated macros (unverifiable arithmetic, wastes vision quota);
Edamam and Nutritionix (Edamam's nutrition API is marked retired, Nutritionix's free
tier has narrowed; USDA is government-run and stable).

### Fuzzy matching — confirmed problem

Tested 2026-08-07: `"chicken breast"` restricted to Foundation/SR Legacy returned 438
hits, top result **`"Lunchmeat, chicken breast, sliced"`**. Naive top-hit matching gives
deli-meat macros silently.

Mitigations:

1. Gemini emits `usdaQuery` in USDA's idiom — `"chicken, broiler, breast, meat only,
   raw"`, not `"chicken breast"`. Fixes it at the source; no extra request.
2. Take the top hit for that query
3. **Show the matched USDA food name in the UI** so a wrong match is visible
4. Cache lookups by query string for the session

A unit test pins the chicken-breast case specifically. Macros are labelled estimates.

## Flow

1. **Capture** — multiple photos (fridge, freezer, cupboard). Camera opens directly on
   mobile. Downscaled to 1024px long edge **in the browser** before upload — matters for
   mobile upload speed and token cost.
2. **Analyse** — images POSTed to a server route → Gemini → ingredient list with name,
   category, confidence. Model also reports items it can see but cannot identify.
3. **Confirm** — editable list; remove wrong guesses, add what the camera missed. A
   staples list (salt, oil, rice…) persists in `localStorage`. This step matters most
   for recipe quality — vision models mislabel jars constantly.
4. **Constrain** — servings, time band, meal type, macro target (qualitative or numeric).
   Diet, allergies and dislikes are asked once and remembered.
5. **Generate** — Gemini returns title, description, ingredients with grams and
   `usdaQuery`, numbered steps, prep/cook time, servings.
6. **Macros** — USDA lookup, summed per serving, shown with matched source names. If the
   target was numeric, achieved values are shown against it.

## Modules

Each is the only file knowing its dependency, so any can be swapped in isolation.

| Module | Responsibility |
|---|---|
| `lib/gemini.ts` | Only file importing the Google SDK. Prompt + images → raw text. |
| `lib/vision.ts` | Images → validated ingredient list. Owns the detection prompt. |
| `lib/recipe.ts` | Ingredients + constraints → validated recipe. Owns the generation prompt. |
| `lib/nutrition.ts` | Only file knowing USDA. Ingredients + grams → macros and matched names. |
| `lib/schema.ts` | Zod schemas for every external response. |
| `lib/image.ts` | Browser-side downscaling. |

Server routes are thin: parse, call one module, return. No logic in route handlers.

## Error handling

| Condition | Behaviour |
|---|---|
| Gemini 429 | Explicit "free tier limit" message + retry. Expected in normal use. |
| Malformed / schema-invalid response | One retry, then fail visibly. Never proceed on partial data. |
| USDA no match | Ingredient marked **not counted**; totals labelled incomplete and name the gaps. |
| USDA down | Recipe still shows; macros section shows unavailable. |
| No food recognised | Say so, offer manual entry. |
| File too large / wrong format | Rejected client-side with a reason. |

Governing rule: **an incomplete answer is stated as incomplete.** No silent drops.

## Testing

- **Vitest:** schema validation against well-formed and malformed responses; macro
  arithmetic against fixtures with known totals; the not-counted path; the
  chicken-breast matching case.
- **Playwright (`webapp-testing`):** full flow on a real fridge photo, with screenshots.
- Failure paths tested, not just the happy path: malformed JSON, USDA miss, 429.

No completion reported without observed output.

## Secrets

`GEMINI_API_KEY` and `USDA_API_KEY` in `.env.local`, gitignored, server-side only, never
`NEXT_PUBLIC_`. All external calls in server routes. `.env.example` documents the names.

## Status

Both keys supplied and verified live on 2026-08-07. No access blockers.

Keys were pasted into a chat transcript — rotate both once active development ends.

`d:\fridge` is not a git repository; this document is uncommitted. `git init` needs the
user's go-ahead. `.gitignore` already excludes `.env.local`.
