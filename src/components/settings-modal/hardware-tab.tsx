import { FlipHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { click8bitSound } from "@/lib/click-8bit";
import { playSound } from "@/lib/sound-engine";
import { toggle002Sound } from "@/lib/toggle-002";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { CameraPreview } from "./camera-preview";

interface CameraDevice {
  deviceId: string;
  label: string;
}

export function HardwareTab() {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);
  const setSetting = useSettingsStore((state) => state.setSetting);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);

  useEffect(() => {
    async function enumerate() {
      try {
        // Request permission first so labels are populated
        await navigator.mediaDevices.getUserMedia({ video: true });
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices
          .filter((d) => d.kind === "videoinput")
          .map((d) => ({
            deviceId: d.deviceId,
            label: d.label || `Camera ${d.deviceId.slice(0, 6)}`,
          }));
        setCameras(videoDevices);

        // Auto-select first camera if none selected
        if (!cameraDeviceId && videoDevices.length > 0) {
          setSetting("cameraDeviceId", videoDevices[0].deviceId);
        }
      } catch {
        // Permission denied
      }
    }
    enumerate();
  }, [cameraDeviceId, setSetting]);

  const cameraItems = [
    { label: "Select a camera", value: null },
    ...cameras.map((c) => ({ label: c.label, value: c.deviceId })),
  ];

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldLabel htmlFor="camera-select">Camera Device</FieldLabel>
        <Select
          items={cameraItems}
          value={cameraDeviceId || null}
          onOpenChange={(open) => console.log(open)}
          onValueChange={(value: string | null) => {
            const sfxVolume = useSettingsStore.getState().sfxVolume;
            const muted = useSettingsStore.getState().muted;

            if (sfxVolume > 0 && !muted) {
              void playSound(toggle002Sound.dataUri, {
                volume: sfxVolume / 100,
              });
            }

            setSetting("cameraDeviceId", value ?? "");
          }}
        >
          <SelectTrigger className="w-full" id="camera-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} side="bottom">
            <SelectGroup>
              {cameraItems.map((item) => (
                <SelectItem
                  key={item.value ?? "placeholder"}
                  value={item.value}
                >
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>

      <Field>
        <FieldLabel>Live Preview</FieldLabel>
        <CameraPreview deviceId={cameraDeviceId} mirror={mirrorCamera} />
      </Field>

      <Separator />

      <Field orientation="horizontal">
        <FieldTitle id="mirror-label">
          <FlipHorizontal data-icon="inline-start" />
          Flip / Mirror Camera
        </FieldTitle>
        <Switch
          checked={mirrorCamera}
          onCheckedChange={(checked: boolean) =>
            setSetting("mirrorCamera", checked)
          }
          aria-labelledby="mirror-label"
        />
      </Field>
    </FieldGroup>
  );
}
