"use client";

import { useEffect, useRef, useState } from "react";
import { fileToDownscaledBase64 } from "@/lib/image";
import type { VisionResult } from "@/lib/schema";
import { ErrorNotice } from "./ErrorNotice";
import { Shell, PrimaryButton, accentFor } from "./Shell";

const MAX_PHOTOS = 4;

interface Shot {
  file: File;
  previewUrl: string;
}

export function CaptureStep({ onDetected }: { onDetected: (result: VisionResult) => void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const accent = accentFor(0);

  useEffect(() => {
    return () => shots.forEach((s) => URL.revokeObjectURL(s.previewUrl));
    // Cleanup only on unmount; individual removals revoke their own URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    setError(null);

    const incoming = Array.from(fileList);
    const room = MAX_PHOTOS - shots.length;

    if (incoming.length > room) {
      setError({
        message: `You can send ${MAX_PHOTOS} photos at a time. Remove one to add another.`,
        retryable: false,
      });
    }

    const accepted = incoming.slice(0, Math.max(0, room)).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setShots((prev) => [...prev, ...accepted]);
    if (inputRef.current) inputRef.current.value = "";
  }

  function removeShot(index: number) {
    setShots((prev) => {
      URL.revokeObjectURL(prev[index].previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  async function analyse() {
    setBusy(true);
    setError(null);
    try {
      const images = await Promise.all(shots.map((s) => fileToDownscaledBase64(s.file)));
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setError({
          message: payload.error ?? "The photos could not be read.",
          retryable: Boolean(payload.retryable),
        });
        return;
      }
      onDetected(payload as VisionResult);
    } catch {
      setError({
        message: "Could not reach the server. Check your connection and try again.",
        retryable: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      step={0}
      eyebrow="Open the door"
      title="What's in there?"
      intro="Photograph your fridge, freezer or cupboard. More angles find more food."
      footer={
        <PrimaryButton accent={accent} disabled={shots.length === 0 || busy} onClick={analyse}>
          {busy ? "Reading your fridge…" : `Read ${shots.length || ""} photo${shots.length === 1 ? "" : "s"}`.trim()}
        </PrimaryButton>
      }
    >
      <div className="space-y-4">
        <label className="lit flex min-h-[9rem] cursor-pointer flex-col items-center justify-center rounded-2xl p-6 text-center">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            onChange={(e) => addFiles(e.target.files)}
          />
          <span className="display text-lg text-fridgelight">Take a photo</span>
          <span className="mt-1.5 text-sm text-frost">
            {shots.length === 0
              ? "or choose from your library"
              : `${shots.length} of ${MAX_PHOTOS} added — tap to add more`}
          </span>
        </label>

        {shots.length > 0 && (
          <ul className="grid grid-cols-2 gap-3">
            {shots.map((shot, i) => (
              <li key={shot.previewUrl} className="relative overflow-hidden rounded-xl border border-edge">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shot.previewUrl}
                  alt={`Fridge photo ${i + 1}`}
                  className="aspect-[4/3] w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeShot(i)}
                  className="absolute right-2 top-2 min-h-9 min-w-9 rounded-lg bg-night/85 px-2 text-sm font-medium text-fridgelight"
                  aria-label={`Remove photo ${i + 1}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <ErrorNotice
            message={error.message}
            onRetry={error.retryable ? analyse : undefined}
          />
        )}
      </div>
    </Shell>
  );
}
