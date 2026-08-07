export const MODEL = "gemini-3.6-flash";

const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export interface GeminiImage {
  mimeType: string;
  dataBase64: string;
}

export class GeminiError extends Error {}
export class GeminiRateLimitError extends GeminiError {}

interface GenerateJsonOptions {
  prompt: string;
  images?: GeminiImage[];
  responseSchema: unknown;
}

export async function generateJson({
  prompt,
  images = [],
  responseSchema,
}: GenerateJsonOptions): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("GEMINI_API_KEY is not set");

  const parts = [
    ...images.map((img) => ({
      inline_data: { mime_type: img.mimeType, data: img.dataBase64 },
    })),
    { text: prompt },
  ];

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (res.status === 429) {
    throw new GeminiRateLimitError(
      "Gemini free-tier rate limit reached. Wait a minute and try again.",
    );
  }
  if (!res.ok) {
    throw new GeminiError(`Gemini request failed (${res.status}): ${await res.text()}`);
  }

  const payload = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new GeminiError("Gemini returned no text content");

  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError("Gemini returned malformed JSON");
  }
}
