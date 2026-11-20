"use client";

import { Slider } from "@/components/ui/slider";
import { useSettingsStore } from "@/stores/useSettingsStore";

export const ThresholdSlider = () => {
  const threshold = useSettingsStore((s) => s.threshold);
  const setSetting = useSettingsStore((s) => s.setSetting);
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="shrink-0 text-muted-foreground text-xs">Threshold</span>
      <Slider
        min={0}
        max={1}
        step={0.01}
        value={[threshold]}
        onValueChange={(val) =>
          setSetting("threshold", Array.isArray(val) ? val[0] : val)
        }
        className="flex-1"
        aria-label="Keypoint confidence threshold"
      />
      <span className="w-8 text-right font-mono text-muted-foreground text-xs tabular-nums">
        {threshold.toFixed(2)}
      </span>
    </div>
  );
};
