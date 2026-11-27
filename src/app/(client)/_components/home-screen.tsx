"use client";

import { useState } from "react";
import { DancefloorHero } from "@/components/hero";
import { Nav } from "@/components/nav";

export function HomeScreen() {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <main className="dark relative h-dvh overflow-hidden bg-background text-foreground">
      <Nav settingsOpen={settingsOpen} onSettingsOpenChange={setSettingsOpen} />
      <DancefloorHero onOpenSettings={() => setSettingsOpen(true)} />
    </main>
  );
}
