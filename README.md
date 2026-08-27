# Cold Start

Photograph what's in your fridge. Confirm what it found. Get a recipe you can actually
cook, with per-serving macros calculated from a real nutrition database.

## How it works

1. **Photograph** your fridge, freezer or cupboard — up to 4 photos, downscaled in the
   browser before upload.
2. **Confirm** the detected ingredients. Vision models mislabel jars constantly, so this
   step is editable: remove wrong guesses, add what the camera missed. A staples list
   (salt, oil, rice, …) is remembered between visits.
3. **Set constraints** — servings, time available, meal type, a macro target, and any
   diet restrictions or allergies.
4. **Cook.** A recipe is generated for a real, named dish — not an invented combination
   of whatever was in the photo — with steps, quantities, and estimated macros per
   serving.

## Why the macros are trustworthy(ish)

Macros are never guessed by the language model. The recipe step reports each
ingredient's weight and a USDA-shaped search query; a separate lookup against
[USDA FoodData Central](https://fdc.nal.usda.gov/) does the actual arithmetic. If an
ingredient can't be matched, it's named explicitly as **not included** in the totals —
never silently dropped. Expand "Matched against" on any recipe to see exactly which
USDA entry each ingredient was priced against.

## Stack

- **Next.js 16** (App Router, TypeScript) — one process, server routes keep both API
  keys off the client entirely
- **Google Gemini** (`gemini-3.6-flash`) — ingredient detection from photos and recipe
  generation, called directly over `fetch` (no SDK)
- **USDA FoodData Central** — nutrition lookup
- **Zod** — every external response is validated before use
- **Tailwind CSS** — styling
- **Vitest** + **Playwright** — unit and end-to-end tests

No accounts, no database. Preferences and staples live in the browser's `localStorage`.

## Running it locally

You need two free API keys — neither requires a credit card:

- [Google AI Studio](https://aistudio.google.com/apikey) → `GEMINI_API_KEY`
- [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide) → `USDA_API_KEY`

```bash
cp .env.example .env.local   # then fill in the two keys
npm install
npm run dev
```

Open **http://localhost:3000**.

### Testing on a phone

The whole point is the camera, so run it bound to your network interface:

```bash
npm run dev -- -H 0.0.0.0
```

Find your machine's LAN IP (`ipconfig` on Windows, `ifconfig`/`ip addr` on Mac/Linux)
and open `http://<that-ip>:3000` on your phone, same wifi. Your router may hand out a
different IP after a restart — if the phone stops connecting, check the IP again.

`next.config.ts` allows local network origins (`192.168.*`, `10.*`, `172.16.*`) for dev
only; it has no effect on a production build.

## Testing

```bash
npm test              # unit tests (Vitest)
npm run lint           # ESLint
npx tsc --noEmit       # typecheck
npm run build           # production build
node tests/e2e.mjs      # full browser flow against a running dev server + live APIs
```

The end-to-end script drives a real browser through the entire flow — capture, confirm,
constraints, and recipe — against the live Gemini and USDA APIs, plus two mocked error
paths (an unmatched ingredient, a Gemini rate limit) to prove those are surfaced to the
user rather than failing silently. Start `npm run dev` first; screenshots land in
`tests/screenshots/` (gitignored).

## Known limits

- **Gemini's free tier** is roughly 10–15 requests/minute. A rate limit shows a clear,
  retryable error rather than crashing, but it's easy to hit with rapid back-to-back use.
- **USDA matching is fuzzy.** A recipe ingredient's search query is written by the model
  in USDA's own naming idiom specifically to avoid mismatches (e.g. "chicken, broiler,
  breast, meat only, raw" instead of "chicken breast", which matches sliced lunchmeat)
  — but it's still a text search, not a guarantee. Check the matched names shown in the
  UI if a number looks off.
- **Single user, no persistence beyond the browser.** Clearing site data loses saved
  preferences; nothing is backed up server-side by design.

## Project layout

```
src/lib/          Pure logic: Gemini client, vision, recipe generation, nutrition,
                   schemas, image downscaling, preferences. Each external dependency
                   (Gemini, USDA, localStorage) is owned by exactly one file.
src/app/api/      Thin route handlers — parse, call one lib function, return.
src/components/   UI, one step of the flow per component.
tests/            Playwright end-to-end script and its fixture image.
docs/superpowers/ Design spec and implementation plan this was built from.
```
