import { Music, Volume2, VolumeX } from "lucide-react";
import { Field, FieldGroup, FieldTitle } from "@/components/ui/field";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

import { click8bitSound } from "@/lib/sound/click-8bit";
import { playSound } from "@/lib/sound/sound-engine";
import { useSettingsStore } from "@/stores/useSettingsStore";

export function AudioTab() {
  const musicVolume = useSettingsStore((state) => state.musicVolume);
  const sfxVolume = useSettingsStore((state) => state.sfxVolume);
  const muted = useSettingsStore((state) => state.muted);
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
          <span className="w-8 text-right text-muted-foreground text-xs tabular-nums">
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
          <span className="w-8 text-right text-muted-foreground text-xs tabular-nums">
            {sfxVolume}
          </span>
        </div>
      </Field>

      <Field orientation="horizontal">
        <FieldTitle id="mute-label">
          <VolumeX data-icon="inline-start" />
          Mute
        </FieldTitle>
        <Switch
          checked={muted}
          onCheckedChange={(checked: boolean) => setSetting("muted", checked)}
          aria-labelledby="mute-label"
        />
      </Field>
    </FieldGroup>
  );
}
