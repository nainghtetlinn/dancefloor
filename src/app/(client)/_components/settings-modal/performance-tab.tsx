import { CloudLightning, Zap } from "lucide-react";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { PoseCameraPreview } from "./pose-camera-preview";

const FPS_OPTIONS = [30, 60] as const;

export function PerformanceTab() {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const threshold = useSettingsStore((state) => state.threshold);
  const targetFps = useSettingsStore((state) => state.targetFps);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldLabel>Live Skeleton Preview</FieldLabel>
        <PoseCameraPreview
          deviceId={cameraDeviceId}
          mirror={mirrorCamera}
          moveNetModel={moveNetModel}
          threshold={threshold}
          targetFps={targetFps}
        />
      </Field>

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
        <FieldTitle id="threshold-label">Threshold</FieldTitle>
        <FieldDescription>
          Minimum confidence required for MoveNet keypoints.
        </FieldDescription>
        <div className="flex items-center gap-3">
          <Slider
            value={threshold}
            onValueChange={(v: number | readonly number[]) =>
              setSetting("threshold", typeof v === "number" ? v : v[0])
            }
            min={0}
            max={1}
            step={0.01}
            aria-labelledby="threshold-label"
          />
          <span className="w-10 text-right text-muted-foreground text-xs tabular-nums">
            {threshold.toFixed(2)}
          </span>
        </div>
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
