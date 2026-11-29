import { Loader2 } from "lucide-react";

const DEFAULT_LOADING_MESSAGE = "Preparing Play Stage...";

interface StageLoadingOverlayProps {
  message?: string;
}

/**
 * Full-viewport centered loading overlay shared by SSR Suspense fallback and stage preparation.
 */
export function StageLoadingOverlay({
  message = DEFAULT_LOADING_MESSAGE,
}: StageLoadingOverlayProps) {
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
    </div>
  );
}
