import { Play } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Nav } from "./_components/nav";
import { StageBackdrop } from "./_components/stage-backdrop";

const playButtonClasses = cn(
  "h-12 rounded-full border border-primary/40 bg-primary px-9 text-primary-foreground",
  "font-bold text-sm uppercase tracking-wider md:text-base",
  "shadow-lg shadow-primary/35 transition-all duration-200 hover:scale-105 hover:bg-primary/90 hover:shadow-primary/60 active:scale-95",
  "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100",
);

export default function Home() {
  return (
    <main className="dark relative h-dvh overflow-hidden bg-background text-foreground">
      <Nav />

      <StageBackdrop
        enablePointerDrift
        className="flex h-dvh select-none flex-col items-center justify-center overflow-hidden"
      >
        {/* Content Container */}
        <div className="flex flex-col items-center px-4 pt-16 pb-6 text-center">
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
          </div>
        </div>
      </StageBackdrop>
    </main>
  );
}
