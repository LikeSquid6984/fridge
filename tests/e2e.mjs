// End-to-end run of the whole flow against a live dev server and the live
// Gemini and USDA APIs. Screenshots land in tests/screenshots/.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000";
const SHOTS = path.join(import.meta.dirname, "screenshots");
const FIXTURE = path.join(import.meta.dirname, "fixtures", "fridge.png");

fs.mkdirSync(SHOTS, { recursive: true });

const externalCalls = [];
const consoleErrors = [];
let failed = false;

function check(label, condition, detail = "") {
  const mark = condition ? "PASS" : "FAIL";
  if (!condition) failed = true;
  console.log(`${mark}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });

page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("request", (r) => {
  const host = new URL(r.url()).host;
  if (!host.startsWith("localhost")) externalCalls.push(host);
});

try {
  // --- Step 1: capture -----------------------------------------------------
  await page.goto(BASE);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(SHOTS, "1-capture.png"), fullPage: true });

  check("capture screen renders", await page.getByText("What's in there?").isVisible());

  const readButton = page.getByRole("button", { name: /^Read/ });
  check("read button starts disabled", await readButton.isDisabled());

  await page.locator('input[type="file"]').setInputFiles(FIXTURE);
  await page.waitForTimeout(400);
  check("thumbnail appears after choosing a photo", await page.locator("img[alt^='Fridge photo']").count() === 1);
  check("read button enables once a photo is added", await readButton.isEnabled());
  await page.screenshot({ path: path.join(SHOTS, "2-photo-added.png"), fullPage: true });

  // --- Step 2: analyse (live Gemini) ---------------------------------------
  await readButton.click();
  await page.getByText("Did I get it right?").waitFor({ timeout: 90_000 });
  await page.screenshot({ path: path.join(SHOTS, "3-confirm.png"), fullPage: true });
  check("analyse returns and confirm screen renders", true);

  const detectedCount = await page.locator("section:has-text('Found in your photos') li button").count();
  console.log(`INFO  model detected ${detectedCount} ingredient(s) from the synthetic fixture`);

  // --- Step 3: confirm -----------------------------------------------------
  const addField = page.getByLabel("Add an ingredient");
  for (const item of ["chicken breast", "rice", "broccoli", "garlic"]) {
    await addField.fill(item);
    await addField.press("Enter");
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, "4-confirm-edited.png"), fullPage: true });

  const useButton = page.getByRole("button", { name: /^Use \d+ ingredient/ });
  check("continue button reflects the ingredient count", await useButton.isVisible());

  // Duplicate entries must be ignored.
  const before = await useButton.textContent();
  await addField.fill("rice");
  await addField.press("Enter");
  await page.waitForTimeout(150);
  check("duplicate ingredient is ignored", (await useButton.textContent()) === before,
    `${before} -> ${await useButton.textContent()}`);

  await useButton.click();

  // --- Step 4: constraints -------------------------------------------------
  await page.getByText("How are we cooking?").waitFor({ timeout: 10_000 });
  await page.getByRole("button", { name: "One more serving" }).click();
  await page.getByRole("button", { name: "Lean", exact: true }).click();
  await page.getByRole("button", { name: "High protein" }).click();
  await page.screenshot({ path: path.join(SHOTS, "5-constraints.png"), fullPage: true });
  check("constraints screen renders and accepts input", true);

  // --- Step 5: recipe (live Gemini + live USDA) ----------------------------
  await page.getByRole("button", { name: "Write the recipe" }).click();
  await page.getByText("Estimated macros per serving").waitFor({ timeout: 120_000 });
  await page.screenshot({ path: path.join(SHOTS, "6-recipe.png"), fullPage: true });

  const kcalText = await page.locator("section:has-text('Estimated macros') .readout").first().textContent();
  const kcal = Number((kcalText ?? "").replace(/\D/g, ""));
  check("per-serving calories are present and non-zero", kcal > 0, `${kcal} kcal`);

  const stepCount = await page.locator("section:has-text('Method') ol li").count();
  check("method has numbered steps", stepCount > 0, `${stepCount} steps`);

  const ingredientRows = await page.locator("section:has-text('You need') ul li").count();
  check("ingredient list has rows with weights", ingredientRows > 0, `${ingredientRows} rows`);

  // Expand the USDA matches so a bad match would be visible to the user.
  await page.getByRole("button", { name: /Matched against/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, "7-matches.png"), fullPage: true });
  const matchText = await page.locator("section:has-text('Estimated macros')").textContent();
  check("USDA match names are shown to the user", /,/.test(matchText ?? ""));
  check("chicken did not match lunchmeat", !/lunchmeat/i.test(matchText ?? ""));

  // --- Security / hygiene --------------------------------------------------
  check("browser made no direct calls to Gemini or USDA",
    !externalCalls.some((h) => /googleapis|nal\.usda\.gov/.test(h)),
    externalCalls.length ? `saw: ${[...new Set(externalCalls)].join(", ")}` : "no external hosts");
  check("no console errors", consoleErrors.length === 0, consoleErrors.join(" | "));
} catch (err) {
  failed = true;
  console.log("FAIL  run threw:", err.message);
  await page.screenshot({ path: path.join(SHOTS, "error.png"), fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

console.log(failed ? "\nRESULT: FAILURES PRESENT" : "\nRESULT: ALL CHECKS PASSED");
process.exit(failed ? 1 : 0);
