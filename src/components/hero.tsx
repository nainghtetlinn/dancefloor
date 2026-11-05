"use client";

import { Play } from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

interface DancefloorHeroProps {
  onPlay?: () => void;
}

export function DancefloorHero({ onPlay }: DancefloorHeroProps) {
  const [driftX, setDriftX] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window === "undefined") return;
    const x = (e.clientX / window.innerWidth - 0.5) * 36;
    setDriftX(x);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      className="relative isolate min-h-screen w-full overflow-hidden bg-background text-foreground flex flex-col items-center justify-center select-none"
      style={{
        background:
          "radial-gradient(ellipse at 50% 66%, #301044 0%, #10122c 42%, var(--background) 83%)",
      }}
    >
      {/* Ambient Spotlight Glows */}
      <div
        className="pointer-events-none absolute -left-[15%] -top-[18%] z-0 h-[72%] w-[36vw] -rotate-[25deg] bg-primary opacity-25 blur-[70px] animate-pulse"
        style={{ animationDuration: "3.75s" }}
      />
      <div
        className="pointer-events-none absolute -right-[15%] -top-[18%] z-0 h-[72%] w-[36vw] rotate-[25deg] bg-accent opacity-25 blur-[70px] animate-pulse"
        style={{ animationDuration: "3.75s", animationDelay: "0.5s" }}
      />

      {/* Cyberpunk Grid Plane */}
      <div
        className="pointer-events-none absolute -bottom-[51%] -left-[55%] z-0 h-[105%] w-[210%] origin-top transition-transform duration-150 ease-out animate-[gridPan_2.8s_linear_infinite]"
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
      <div className="relative z-10 flex flex-col items-center text-center px-4">
        {/* Eyebrow */}
        <p className="font-mono text-[11px] md:text-[13px] tracking-[0.24em] uppercase text-accent drop-shadow-[0_0_8px_var(--accent)] mb-3">
          Find your beat. Own the floor.
        </p>

        {/* Dancefloor Title */}
        <div className="relative mt-2 mb-10 max-w-full">
          <h1
            className="font-black tracking-[-0.07em] text-foreground text-[clamp(52px,11vw,160px)] leading-[0.95]"
            style={{
              textShadow:
                "5px 5px 0 #f52da4c0, -5px -3px 0 #30eaf0b0, 0 0 60px #f12d9ecc",
            }}
          >
            DANCEFLOOR
          </h1>
        </div>

        {/* Play Button */}
        <Button
          size="lg"
          onClick={onPlay}
          className={cn(
            "h-12 px-9 rounded-full bg-primary hover:bg-primary/90 text-primary-foreground",
            "font-bold uppercase tracking-wider text-sm md:text-base",
            "shadow-lg shadow-primary/35 hover:shadow-primary/60",
            "border border-primary/40 transition-all duration-200",
            "hover:scale-105 active:scale-95",
            "focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          )}
        >
          <Play className="w-4 h-4 fill-current mr-2 transition-transform duration-200 group-hover:scale-110" />
          Play
        </Button>
      </div>
    </div>
  );
}
