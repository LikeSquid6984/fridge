import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { detectIngredients } from "./vision";
import { GeminiRateLimitError } from "./gemini";

// These tests stub `fetch` rather than mocking the gemini module, so the real
// request-building and error-mapping code runs. Vitest 4 also reports any error
// thrown from a vi.mock factory as a test failure even when it is caught, which
// makes module mocking unusable for the rate-limit case.

function modelResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
  } as unknown as Response;
}

const IMAGES = [{ mimeType: "image/jpeg", dataBase64: "AAAA" }];

describe("detectIngredients", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the validated vision result", async () => {
    vi.mocked(fetch).mockResolvedValue(
      modelResponse({
        ingredients: [{ name: "milk", category: "dairy", confidence: "high" }],
        unidentified: [],
      }),
    );
    const result = await detectIngredients(IMAGES);
    expect(result.ingredients).toHaveLength(1);
    expect(result.ingredients[0].name).toBe("milk");
  });

  it("passes the images through to Gemini as inline_data", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse({ ingredients: [], unidentified: [] }));
    await detectIngredients(IMAGES);
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body));
    expect(body.contents[0].parts[0].inline_data).toEqual({
      mime_type: "image/jpeg",
      data: "AAAA",
    });
  });

  it("keeps unidentified items so the user can fill them in", async () => {
    vi.mocked(fetch).mockResolvedValue(
      modelResponse({ ingredients: [], unidentified: ["a foil-covered bowl"] }),
    );
    const result = await detectIngredients(IMAGES);
    expect(result.unidentified).toEqual(["a foil-covered bowl"]);
  });

  it("retries once when the first response fails validation", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(modelResponse({ ingredients: [{ name: "milk" }], unidentified: [] }))
      .mockResolvedValueOnce(modelResponse({ ingredients: [], unidentified: [] }));
    const result = await detectIngredients(IMAGES);
    expect(result.ingredients).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws when both attempts fail validation", async () => {
    vi.mocked(fetch).mockResolvedValue(modelResponse({ nonsense: true }));
    await expect(detectIngredients(IMAGES)).rejects.toThrow(/could not be read/i);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws immediately without retrying on a rate limit", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "rate limited",
    } as unknown as Response);
    await expect(detectIngredients(IMAGES)).rejects.toBeInstanceOf(GeminiRateLimitError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
