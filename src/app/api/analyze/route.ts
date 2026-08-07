import { z } from "zod";
import { detectIngredients } from "@/lib/vision";
import { toErrorResponse } from "@/lib/apiError";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGES = 4;
const MAX_BASE64_CHARS = 4_000_000; // ~3MB per image after downscaling

const BodySchema = z.object({
  images: z
    .array(
      z.object({
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        dataBase64: z.string().min(1).max(MAX_BASE64_CHARS),
      }),
    )
    .min(1)
    .max(MAX_IMAGES),
});

export async function POST(request: Request) {
  try {
    const body = BodySchema.safeParse(await request.json());
    if (!body.success) {
      return Response.json(
        { error: "Send between 1 and 4 JPEG, PNG or WebP images.", retryable: false },
        { status: 400 },
      );
    }
    return Response.json(await detectIngredients(body.data.images));
  } catch (err) {
    return toErrorResponse(err);
  }
}
