"use client";

import {
  ArrowLeft,
  FlipHorizontal,
  Music,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { click8bitSound } from "@/lib/sound/click-8bit";
import { playSound } from "@/lib/sound/sound-engine";
import { useSettingsStore } from "@/stores/useSettingsStore";

interface MenuDialogProps {
  open: boolean;
  isPaused: boolean;
  title: string;
  artist: string;
  onClose: () => void;
  onResume: () => void;
  onRestart: () => void;
}

/**
 * Play Stage menu dialog. Exposes Resume and Restart while paused,
 * plus instant Audio and Mirror Camera controls and Back to Tracks.
 */
export function MenuDialog({
  open,
  isPaused,
  title,
  artist,
  onClose,
  onResume,
  onRestart,
}: MenuDialogProps) {
  const musicVolume = useSettingsStore((state) => state.musicVolume);
  const sfxVolume = useSettingsStore((state) => state.sfxVolume);
  const muted = useSettingsStore((state) => state.muted);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          if (isPaused) {
            onResume();
          } else {
            onClose();
          }
        }
      }}
    >
      <DialogContent className="dark max-h-[90vh] gap-5 overflow-y-auto rounded-none border border-accent/25 bg-[#111329]/95 p-6 text-foreground shadow-[0_0_40px_rgba(9,9,13,0.9),0_0_24px_rgba(34,211,238,0.12)] ring-0 backdrop-blur-md sm:max-w-sm">
        <DialogHeader className="gap-1.5 text-center">
          <DialogTitle className="font-extrabold text-2xl text-white uppercase tracking-[0.14em]">
            {isPaused ? "Paused" : "Menu"}
          </DialogTitle>
          <DialogDescription className="truncate text-white/70 text-xs">
            {title} &mdash; {artist}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          {isPaused && (
            <div className="flex flex-col gap-2.5">
              <Button
                type="button"
                onClick={onResume}
                className="h-10 w-full rounded-none bg-primary font-mono text-primary-foreground text-xs uppercase tracking-[0.14em] shadow-[0_0_18px_rgba(217,70,239,0.28)] hover:bg-primary/90"
              >
                <Play className="size-3.5 fill-current" />
                <span>Resume</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={onRestart}
                className="h-10 w-full rounded-none border-white/20 bg-white/[0.04] font-mono text-white text-xs uppercase tracking-[0.14em] hover:border-accent/60 hover:bg-accent/15 hover:text-white"
              >
                <RotateCcw className="size-3.5" />
                <span>Restart</span>
              </Button>
            </div>
          )}

          <FieldGroup className="gap-4 border-white/10 border-y py-4">
            <Field>
              <FieldTitle id="menu-music-vol-label" className="text-white/90">
                <Music data-icon="inline-start" />
                Music Volume
              </FieldTitle>
              <div className="flex items-center gap-3">
                <Slider
                  value={musicVolume}
                  onValueChange={(v: number | readonly number[]) =>
                    setSetting("musicVolume", typeof v === "number" ? v : v[0])
                  }
                  onValueCommitted={async (v) => {
                    const val = typeof v === "number" ? v : v[0];
                    await playSound(click8bitSound.dataUri, {
                      volume: val / 100,
                    });
                  }}
                  max={100}
                  step={1}
                  aria-labelledby="menu-music-vol-label"
                />
                <span className="w-8 text-right text-white/70 text-xs tabular-nums">
                  {musicVolume}
                </span>
              </div>
            </Field>

            <Field>
              <FieldTitle id="menu-sfx-vol-label" className="text-white/90">
                <Volume2 data-icon="inline-start" />
                UI Sound Effects
              </FieldTitle>
              <div className="flex items-center gap-3">
                <Slider
                  value={sfxVolume}
                  onValueChange={(v: number | readonly number[]) =>
                    setSetting("sfxVolume", typeof v === "number" ? v : v[0])
                  }
                  onValueCommitted={async (v) => {
                    const val = typeof v === "number" ? v : v[0];
                    await playSound(click8bitSound.dataUri, {
                      volume: val / 100,
                    });
                  }}
                  max={100}
                  step={1}
                  aria-labelledby="menu-sfx-vol-label"
                />
                <span className="w-8 text-right text-white/70 text-xs tabular-nums">
                  {sfxVolume}
                </span>
              </div>
            </Field>

            <Field orientation="horizontal">
              <FieldTitle id="menu-mute-label" className="text-white/90">
                <VolumeX data-icon="inline-start" />
                Mute
              </FieldTitle>
              <Switch
                checked={muted}
                onCheckedChange={(checked: boolean) =>
                  setSetting("muted", checked)
                }
                aria-labelledby="menu-mute-label"
              />
            </Field>

            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle id="menu-mirror-label" className="text-white/90">
                  <FlipHorizontal data-icon="inline-start" />
                  Mirror Camera
                </FieldTitle>
                <FieldDescription className="text-white/65">
                  Raising your left hand should raise the left hand on screen.
                </FieldDescription>
              </FieldContent>
              <Switch
                checked={mirrorCamera}
                onCheckedChange={(checked: boolean) =>
                  setSetting("mirrorCamera", checked)
                }
                aria-labelledby="menu-mirror-label"
              />
            </Field>
          </FieldGroup>

          <Link
            href="/tracks"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-transparent px-4 font-mono text-white/85 text-xs uppercase tracking-[0.14em] transition-colors hover:border-white/35 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Tracks</span>
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
