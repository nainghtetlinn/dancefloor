"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface StageBackdropProps {
  children: React.ReactNode;
  className?: string;
  enablePointerDrift?: boolean;
}

/**
 * Shared dark-first cyberpunk stage backdrop with radial spotlights,
 * animated perspective grid, and `prefers-reduced-motion` support.
 */
export function StageBackdrop({
  children,
  className,
  enablePointerDrift = false,
}: StageBackdropProps) {
  const [driftX, setDriftX] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enablePointerDrift || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const x = (e.clientX / window.innerWidth - 0.5) * 36;
    setDriftX(x);
  };

  return (
    <div
      onPointerMove={enablePointerDrift ? handlePointerMove : undefined}
      className={cn(
        "dark relative isolate min-h-dvh w-full bg-background text-foreground",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse at 50% 66%, #301044 0%, #10122c 42%, var(--background) 83%)",
        }}
      >
        {/* Ambient Spotlight Glows */}
        <div
          className="pointer-events-none absolute -top-[18%] -left-[15%] h-[72%] w-[36vw] -rotate-[25deg] animate-pulse bg-primary opacity-25 blur-[70px] motion-reduce:animate-none"
          style={{ animationDuration: "3.75s" }}
        />
        <div
          className="pointer-events-none absolute -top-[18%] -right-[15%] h-[72%] w-[36vw] rotate-[25deg] animate-pulse bg-accent opacity-25 blur-[70px] motion-reduce:animate-none"
          style={{ animationDuration: "3.75s", animationDelay: "0.5s" }}
        />

        {/* Cyberpunk Grid Plane */}
        <div
          className="pointer-events-none absolute -bottom-[51%] -left-[55%] h-[105%] w-[210%] origin-top animate-[gridPan_2.8s_linear_infinite] transition-transform duration-150 ease-out motion-reduce:animate-none motion-reduce:transition-none"
          style={{
            transform: `perspective(450px) rotateX(64deg) translateX(${mounted ? driftX.toFixed(1) : 0}px)`,
            backgroundImage:
              "linear-gradient(#fe54bc37 1px, transparent 1px), linear-gradient(90deg, #55eeff30 1px, transparent 1px)",
            backgroundSize: "70px 70px",
            maskImage:
              "linear-gradient(transparent 0%, black 30%, black 72%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(transparent 0%, black 30%, black 72%, transparent 100%)",
          }}
        />
      </div>

      <div className="relative z-10">{children}</div>
    </div>
  );
}
