"use client";

import { FlipHorizontal, Video, VideoOff } from "lucide-react";
import { useEffect } from "react";
import { CameraDeviceSelect } from "@/components/camera-devices-select";
import { ModelSelect } from "@/components/model-select";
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
  const setSetting = useSettingsStore((s) => s.setSetting);

  const isModelLoading = useMoveNetStore((s) => s.isLoading);
  const status = useRecordingStore((s) => s.status);

  useEffect(() => {
    useMoveNetStore.getState().loadModel(moveNetModel ?? "lightning");
  }, [moveNetModel]);

  return (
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
  );
};
