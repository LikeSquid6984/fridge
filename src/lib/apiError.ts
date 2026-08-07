import { GeminiError, GeminiRateLimitError } from "./gemini";

export function toErrorResponse(err: unknown): Response {
  if (err instanceof GeminiRateLimitError) {
    return Response.json({ error: err.message, retryable: true }, { status: 429 });
  }
  if (err instanceof GeminiError) {
    return Response.json({ error: err.message, retryable: false }, { status: 502 });
  }
  console.error("Unhandled API error:", err);
  return Response.json(
    { error: "Something went wrong on the server.", retryable: false },
    { status: 500 },
  );
}
