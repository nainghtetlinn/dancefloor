import { CloudLightning, Zap } from "lucide-react";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettingsStore } from "@/stores/useSettingsStore";

const FPS_OPTIONS = [30, 60] as const;

export function PerformanceTab() {
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const targetFps = useSettingsStore((state) => state.targetFps);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldTitle id="movenet-label">MoveNet Quality</FieldTitle>
        <FieldDescription>
          Lightning is faster but less accurate. Thunder is slower but more
          precise.
        </FieldDescription>
        <ToggleGroup
          value={[moveNetModel ?? "lightning"]}
          onValueChange={(v: string[]) => {
            if (v[0])
              setSetting("moveNetModel", v[0] as "lightning" | "thunder");
          }}
          spacing={0}
          aria-labelledby="movenet-label"
        >
          <ToggleGroupItem value="lightning" variant="outline">
            <Zap /> Lightning
          </ToggleGroupItem>
          <ToggleGroupItem value="thunder" variant="outline">
            <CloudLightning /> Thunder
          </ToggleGroupItem>
        </ToggleGroup>
      </Field>

      <Field>
        <FieldTitle id="target-fps-label">Target FPS</FieldTitle>
        <FieldDescription>
          Higher frame rates produce smoother tracking but use more CPU/GPU.
        </FieldDescription>
        <ToggleGroup
          value={[String(targetFps ?? 30)]}
          onValueChange={(v: string[]) => {
            if (v[0]) setSetting("targetFps", Number(v[0]));
          }}
          spacing={0}
          aria-labelledby="target-fps-label"
        >
          {FPS_OPTIONS.map((fps) => (
            <ToggleGroupItem key={fps} value={String(fps)} variant="outline">
              {fps} FPS
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
    </FieldGroup>
  );
}
