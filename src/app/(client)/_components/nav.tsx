"use client";

import { Settings, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  useHydratedSetting,
  useSettingsStore,
} from "@/stores/useSettingsStore";
import { SettingsModal } from "./settings-modal";

export const Nav = () => {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const muted = useHydratedSetting((state) => state.muted, false);
  const setSetting = useSettingsStore((state) => state.setSetting);

  const iconButtonClass =
    "text-foreground/90 hover:bg-white/10 hover:text-foreground focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  return (
    <nav aria-label="Primary" className="fixed inset-x-0 top-0 z-50">
      <div className="mx-auto flex w-full items-center justify-between px-4 py-4 2xl:container sm:px-6 lg:px-8 lg:py-6">
        <Link
          href="/"
          className="flex items-center gap-1.5 rounded-xs font-bold text-base text-foreground uppercase tracking-wider transition-colors hover:text-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:text-lg"
        >
          <span>Dance</span>
          <span
            aria-hidden="true"
            className="block size-2.5 rounded-full bg-primary sm:size-3"
          />
          <span>floor</span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            nativeButton={false}
            size="sm"
            variant="ghost"
            render={<Link href="/studio" />}
            className="h-9 rounded-none border border-white/15 bg-[#141633]/60 px-3 font-mono text-foreground/90 text-xs uppercase tracking-wider backdrop-blur-md transition-colors hover:border-accent/60 hover:bg-accent/10 hover:text-foreground focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Studio
          </Button>
          <Button
            type="button"
            size="icon-lg"
            variant="ghost"
            onClick={() => {
              setSetting("muted", !muted);
            }}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            aria-pressed={muted}
            className={iconButtonClass}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button
            type="button"
            size="icon-lg"
            variant="ghost"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className={iconButtonClass}
          >
            <Settings />
          </Button>
        </div>
      </div>

      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
    </nav>
  );
};
