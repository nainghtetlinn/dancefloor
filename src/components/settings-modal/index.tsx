"use client";

import { Camera, Gauge, Music, SlidersHorizontal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AudioTab } from "./audio-tab";
import { GraphicsTab } from "./graphics-tab";
import { HardwareTab } from "./hardware-tab";

export function SettingsModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <Gauge data-icon="inline-start" />
            Settings
          </DialogTitle>
          <DialogDescription>
            Configure hardware, audio, graphics, and controls.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="hardware">
          <TabsList className="w-full">
            <TabsTrigger value="hardware">
              <Camera data-icon="inline-start" />
              Input
            </TabsTrigger>
            <TabsTrigger value="audio">
              <Music data-icon="inline-start" />
              Audio
            </TabsTrigger>
            <TabsTrigger value="graphics">
              <SlidersHorizontal data-icon="inline-start" />
              Graphics
            </TabsTrigger>
          </TabsList>

          <TabsContent value="hardware" className="pt-4">
            <HardwareTab />
          </TabsContent>
          <TabsContent value="audio" className="pt-4">
            <AudioTab />
          </TabsContent>
          <TabsContent value="graphics" className="pt-4">
            <GraphicsTab />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
