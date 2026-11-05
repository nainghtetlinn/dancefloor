"use client";

import { Settings, Volume2, VolumeX } from "lucide-react";
import { useState } from "react";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { SettingsModal } from "./settings-modal";
import { Button } from "./ui/button";

export const Nav = () => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const muted = useSettingsStore((state) => state.muted);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <nav className="container mx-auto fixed z-50 top-0 inset-x-0 px-2 lg:px-4 py-4 lg:py-6">
      <div className="w-full flex items-center justify-between">
        <h4 className="flex items-center gap-1 text-lg font-bold uppercase">
          <span>Dance</span>
          <span className="block w-3 h-3 rounded-full bg-primary" />
          <span>floor</span>
        </h4>

        <div className="flex items-center gap-1">
          <Button
            size={"icon-lg"}
            variant="ghost"
            onClick={() => {
              setSetting("muted", !muted);
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button
            size={"icon-lg"}
            variant="ghost"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
          >
            <Settings />
          </Button>
        </div>
      </div>

      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
    </nav>
  );
};
