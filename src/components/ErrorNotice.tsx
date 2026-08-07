"use client";

export function ErrorNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-alarm/40 bg-alarm/10 p-4 text-[0.9rem] leading-relaxed text-alarm"
    >
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-11 rounded-lg border border-alarm/50 px-4 text-sm font-medium text-alarm"
        >
          Try again
        </button>
      )}
    </div>
  );
}
