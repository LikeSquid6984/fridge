import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generateJson, GeminiRateLimitError, GeminiError, MODEL } from "./gemini";

function okResponse(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
  } as unknown as Response;
}

describe("generateJson", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns parsed JSON from the model response", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse('{"ingredients":[]}'));
    const result = await generateJson({ prompt: "hi", responseSchema: { type: "OBJECT" } });
    expect(result).toEqual({ ingredients: [] });
  });

  it("sends the key in the x-goog-api-key header and not the URL", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("{}"));
    await generateJson({ prompt: "hi", responseSchema: { type: "OBJECT" } });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain(MODEL);
    expect(String(url)).not.toContain("test-key");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
  });

  it("includes images as inline_data parts", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("{}"));
    await generateJson({
      prompt: "hi",
      images: [{ mimeType: "image/jpeg", dataBase64: "AAAA" }],
      responseSchema: { type: "OBJECT" },
    });
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body));
    expect(body.contents[0].parts[0].inline_data).toEqual({
      mime_type: "image/jpeg",
      data: "AAAA",
    });
  });

  it("throws GeminiRateLimitError on HTTP 429", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "rate limited",
    } as unknown as Response);
    await expect(generateJson({ prompt: "hi", responseSchema: {} })).rejects.toBeInstanceOf(
      GeminiRateLimitError,
    );
  });

  it("throws GeminiError on other HTTP failures", async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "boom",
    } as unknown as Response);
    await expect(generateJson({ prompt: "hi", responseSchema: {} })).rejects.toBeInstanceOf(
      GeminiError,
    );
  });

  it("throws GeminiError when the response text is not valid JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(okResponse("not json at all"));
    await expect(generateJson({ prompt: "hi", responseSchema: {} })).rejects.toBeInstanceOf(
      GeminiError,
    );
  });

  it("throws GeminiError when the key is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateJson({ prompt: "hi", responseSchema: {} })).rejects.toBeInstanceOf(
      GeminiError,
    );
  });
});
