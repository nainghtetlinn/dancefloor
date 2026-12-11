"use client";

import { Camera, HardDrive, Music, SlidersHorizontal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AudioTab } from "./audio-tab";
import { CacheTab } from "./cache-tab";
import { InputTab } from "./input-tab";
import { PerformanceTab } from "./performance-tab";

export function SettingsModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Configure camera, audio, graphics, controls, and cached tracks.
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
            <TabsTrigger value="performance">
              <SlidersHorizontal data-icon="inline-start" />
              Performance
            </TabsTrigger>
            <TabsTrigger value="cache">
              <HardDrive data-icon="inline-start" />
              Cache
            </TabsTrigger>
          </TabsList>

          <TabsContent value="hardware" className="pt-4">
            <InputTab />
          </TabsContent>
          <TabsContent value="audio" className="pt-4">
            <AudioTab />
          </TabsContent>
          <TabsContent value="performance" className="pt-4">
            <PerformanceTab />
          </TabsContent>
          <TabsContent value="cache" className="pt-4">
            <CacheTab open={open} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
