import { Music, SlidersHorizontal, Volume2 } from "lucide-react";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";

import { click8bitSound } from "@/lib/click-8bit";
import { playSound } from "@/lib/sound-engine";
import { useSettingsStore } from "@/stores/useSettingsStore";

export function AudioTab() {
  const musicVolume = useSettingsStore((state) => state.musicVolume);
  const sfxVolume = useSettingsStore((state) => state.sfxVolume);
  const avLatencyOffset = useSettingsStore((state) => state.avLatencyOffset);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldTitle id="music-vol-label">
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
              await playSound(click8bitSound.dataUri, { volume: val / 100 });
            }}
            max={100}
            step={1}
            aria-labelledby="music-vol-label"
          />
          <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">
            {musicVolume}
          </span>
        </div>
      </Field>

      <Field>
        <FieldTitle id="sfx-vol-label">
          <Volume2 data-icon="inline-start" />
          UI Sound Effects
        </FieldTitle>
        <div className="flex items-center gap-3">
          <Slider
            value={sfxVolume}
            onValueChange={(v) =>
              setSetting("sfxVolume", typeof v === "number" ? v : v[0])
            }
            onValueCommitted={async (v) => {
              const val = typeof v === "number" ? v : v[0];
              await playSound(click8bitSound.dataUri, { volume: val / 100 });
            }}
            max={100}
            step={1}
            aria-labelledby="sfx-vol-label"
          />
          <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">
            {sfxVolume}
          </span>
        </div>
      </Field>

      <Separator />

      <Field>
        <FieldTitle id="latency-label">
          <SlidersHorizontal data-icon="inline-start" />
          Audio-Video Latency
        </FieldTitle>
        <FieldDescription>
          Adjust if audio and video feel out of sync. Negative values delay
          video, positive values delay audio.
        </FieldDescription>
        <div className="flex items-center gap-3">
          <Slider
            value={avLatencyOffset}
            onValueChange={(v: number | readonly number[]) =>
              setSetting("avLatencyOffset", typeof v === "number" ? v : v[0])
            }
            min={-200}
            max={200}
            step={5}
            aria-labelledby="latency-label"
          />
          <span className="w-14 text-right text-xs tabular-nums text-muted-foreground">
            {avLatencyOffset > 0 ? `+${avLatencyOffset}` : avLatencyOffset}
            ms
          </span>
        </div>
      </Field>
    </FieldGroup>
  );
}
