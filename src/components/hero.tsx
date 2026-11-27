"use client";

import { Camera, Play } from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

interface DancefloorHeroProps {
  onOpenSettings?: () => void;
}

export function DancefloorHero({ onOpenSettings }: DancefloorHeroProps) {
  const [driftX, setDriftX] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const x = (e.clientX / window.innerWidth - 0.5) * 36;
    setDriftX(x);
  };

  const playButtonClasses = cn(
    "h-12 rounded-full border border-primary/40 bg-primary px-9 text-primary-foreground",
    "font-bold text-sm uppercase tracking-wider md:text-base",
    "shadow-lg shadow-primary/35 transition-all duration-200 hover:scale-105 hover:bg-primary/90 hover:shadow-primary/60 active:scale-95",
    "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100",
  );

  return (
    <div
      onPointerMove={handlePointerMove}
      className="relative isolate flex h-dvh w-full select-none flex-col items-center justify-center overflow-hidden bg-background text-foreground"
      style={{
        background:
          "radial-gradient(ellipse at 50% 66%, #301044 0%, #10122c 42%, var(--background) 83%)",
      }}
    >
      {/* Ambient Spotlight Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-[18%] -left-[15%] z-0 h-[72%] w-[36vw] -rotate-[25deg] animate-pulse bg-primary opacity-25 blur-[70px] motion-reduce:animate-none"
        style={{ animationDuration: "3.75s" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-[18%] -right-[15%] z-0 h-[72%] w-[36vw] rotate-[25deg] animate-pulse bg-accent opacity-25 blur-[70px] motion-reduce:animate-none"
        style={{ animationDuration: "3.75s", animationDelay: "0.5s" }}
      />

      {/* Cyberpunk Grid Plane */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[51%] -left-[55%] z-0 h-[105%] w-[210%] origin-top animate-[gridPan_2.8s_linear_infinite] transition-transform duration-150 ease-out motion-reduce:animate-none motion-reduce:transition-none"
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

      {/* Content Container */}
      <div className="relative z-10 flex flex-col items-center px-4 pt-16 pb-6 text-center">
        {/* Eyebrow */}
        <p className="mb-2 font-mono text-[11px] text-accent uppercase tracking-[0.24em] drop-shadow-[0_0_8px_var(--accent)] sm:mb-3 md:text-[13px]">
          Find your beat. Own the floor.
        </p>

        {/* Dancefloor Title */}
        <div className="relative mt-1 mb-6 max-w-full sm:mt-2 sm:mb-9">
          <h1
            className="font-black text-[clamp(52px,11vw,160px)] text-foreground leading-[0.95] tracking-[-0.07em]"
            style={{
              textShadow:
                "5px 5px 0 #f52da4c0, -5px -3px 0 #30eaf0b0, 0 0 60px #f12d9ecc",
            }}
          >
            DANCEFLOOR
          </h1>
        </div>

        {/* Actions */}
        <div className="flex flex-col items-center gap-3 sm:gap-4">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href="/tracks" />}
            className={playButtonClasses}
          >
            <Play className="mr-2 size-4 fill-current" />
            Play
          </Button>

          {onOpenSettings && (
            <Button
              type="button"
              variant="ghost"
              onClick={onOpenSettings}
              className="h-9 rounded-none border border-white/10 bg-white/[0.03] px-4 font-mono text-muted-foreground text-xs uppercase tracking-[0.16em] transition-colors hover:border-white/25 hover:bg-white/10 hover:text-foreground focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <Camera data-icon="inline-start" className="size-3.5" />
              Camera &amp; Settings
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
