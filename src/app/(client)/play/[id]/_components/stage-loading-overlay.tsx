import { Loader2 } from "lucide-react";

const DEFAULT_LOADING_MESSAGE = "Preparing Play Stage...";

interface StageLoadingOverlayProps {
  message?: string;
  progress?: number | null;
}

/**
 * Full-viewport centered loading overlay shared by SSR Suspense fallback and stage preparation.
 */
export function StageLoadingOverlay({
  message = DEFAULT_LOADING_MESSAGE,
  progress = null,
}: StageLoadingOverlayProps) {
  const showProgress =
    typeof progress === "number" && Number.isFinite(progress);
  const clampedProgress = showProgress
    ? Math.min(100, Math.max(0, Math.round(progress)))
    : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#09090d]/70 backdrop-blur-sm"
    >
      <Loader2 className="size-8 animate-spin text-accent" />
      <p className="font-mono text-foreground text-xs uppercase tracking-[0.2em]">
        {message}
      </p>
      {showProgress && (
        <div className="flex w-56 flex-col items-center gap-1.5">
          <div
            role="progressbar"
            aria-label="Downloading Track video"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clampedProgress}
            className="h-1.5 w-full overflow-hidden bg-white/10"
          >
            <div
              className="h-full bg-accent transition-[width] duration-150 ease-out"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
          <span className="font-mono text-[11px] text-white/65 tabular-nums tracking-[0.14em]">
            Downloading Video {clampedProgress}%
          </span>
        </div>
      )}
    </div>
  );
}
