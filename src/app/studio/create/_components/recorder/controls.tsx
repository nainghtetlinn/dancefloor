import { FlipHorizontal, Video, VideoOff } from "lucide-react";
import { CameraDeviceSelect } from "@/components/camera-devices-select";
import { ModelSelect } from "@/components/model-select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useWebcamStore } from "@/stores/useWebcamStore";

export const Controls = () => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);
  const threshold = useSettingsStore((s) => s.threshold);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const isWebcamEnable = useWebcamStore((s) => s.isEnabled);
  const isWebcamLoading = useWebcamStore((s) => s.isLoading);
  const selectedDeviceId = useWebcamStore((s) => s.selectedDeviceId);
  const enableWebcam = useWebcamStore((s) => s.enableWebcam);
  const disableWebcam = useWebcamStore((s) => s.disableWebcam);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);

  return (
    <div className="w-full max-w-[640px]">
      <div className="flex flex-wrap items-center gap-2 py-2">
        <Toggle
          disabled={isWebcamLoading}
          variant="outline"
          pressed={isWebcamEnable}
          onPressedChange={(e) =>
            e ? enableWebcam(selectedDeviceId ?? undefined) : disableWebcam()
          }
        >
          {isWebcamEnable ? <Video /> : <VideoOff />} Camera
        </Toggle>

        <Toggle
          variant="outline"
          pressed={mirrorCamera}
          onPressedChange={(val) => setSetting("mirrorCamera", val)}
        >
          <FlipHorizontal /> Flip / Mirror
        </Toggle>

        <CameraDeviceSelect
          disabled={isWebcamLoading}
          deviceId={cameraDeviceId}
          onSelect={(deviceId) => {
            setSetting("cameraDeviceId", deviceId);
          }}
          className="grow"
        />

        <ModelSelect
          disabled={isModelLoading}
          model={moveNetModel}
          onSelect={(model) => {
            setSetting("moveNetModel", model);
          }}
        />
      </div>

      <div className="flex w-full max-w-[640px] items-center gap-3 py-2">
        <span className="shrink-0 text-muted-foreground text-xs">
          Threshold
        </span>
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
    </div>
  );
};
