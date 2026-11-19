"use client";

import { FlipHorizontal, Video, VideoOff } from "lucide-react";
import { useEffect } from "react";
import { CameraDeviceSelect } from "@/components/camera-devices-select";
import { ModelSelect } from "@/components/model-select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useMoveNetStore } from "@/stores/useMoveNetStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useRecordingStore } from "../../lib/useRecordingStore";

interface RecorderToolbarProps {
  isWebcamEnable: boolean;
  onToggleWebcam: (enabled: boolean) => void;
  onChangeDevice: (deviceId: string) => void;
}

export const RecorderToolbar = ({
  isWebcamEnable,
  onToggleWebcam,
  onChangeDevice,
}: RecorderToolbarProps) => {
  const cameraDeviceId = useSettingsStore((s) => s.cameraDeviceId);
  const mirrorCamera = useSettingsStore((s) => s.mirrorCamera);
  const moveNetModel = useSettingsStore((s) => s.moveNetModel);
  const threshold = useSettingsStore((s) => s.threshold);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const status = useRecordingStore((s) => s.status);

  useEffect(() => {
    useMoveNetStore.getState().loadModel(moveNetModel ?? "lightning");
  }, [moveNetModel]);

  return (
    <>
      <div className="flex items-center gap-2 py-2">
        <Toggle
          disabled={status !== "idle"}
          variant="outline"
          pressed={isWebcamEnable}
          onPressedChange={onToggleWebcam}
        >
          {isWebcamEnable ? <Video /> : <VideoOff />} Camera
        </Toggle>

        <Toggle
          disabled={status !== "idle"}
          variant="outline"
          pressed={mirrorCamera}
          onPressedChange={(val) => setSetting("mirrorCamera", val)}
        >
          <FlipHorizontal /> Flip / Mirror
        </Toggle>

        <CameraDeviceSelect
          disabled={status !== "idle"}
          deviceId={cameraDeviceId}
          onSelect={(deviceId) => {
            setSetting("cameraDeviceId", deviceId);
            onChangeDevice(deviceId);
          }}
          className="grow"
        />

        <ModelSelect
          disabled={isModelLoading || status !== "idle"}
          model={moveNetModel}
          onSelect={(model) => {
            setSetting("moveNetModel", model);
          }}
        />
      </div>

      <div className="flex items-center gap-3 py-2">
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
    </>
  );
};
