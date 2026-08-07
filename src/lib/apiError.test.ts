import { describe, it, expect, vi } from "vitest";
import { toErrorResponse } from "./apiError";
import { GeminiError, GeminiRateLimitError } from "./gemini";

describe("toErrorResponse", () => {
  it("maps a rate limit to HTTP 429 with a retryable flag", async () => {
    const res = toErrorResponse(new GeminiRateLimitError("limit reached"));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.retryable).toBe(true);
    expect(body.error).toMatch(/limit/i);
  });

  it("maps a Gemini error to HTTP 502", async () => {
    const res = toErrorResponse(new GeminiError("bad json"));
    expect(res.status).toBe(502);
    expect((await res.json()).retryable).toBe(false);
  });

  it("maps an unknown error to HTTP 500 without leaking the message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = toErrorResponse(new Error("ECONNREFUSED 10.0.0.1:5432 secret detail"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).not.toContain("10.0.0.1");
    expect(body.error).not.toContain("secret");
    vi.mocked(console.error).mockRestore();
  });
});
