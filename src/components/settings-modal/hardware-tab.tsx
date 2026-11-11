import { FlipHorizontal } from "lucide-react";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { CameraDeviceSelect } from "../camera-devices-select";
import { CameraPreview } from "./camera-preview";

export function HardwareTab() {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldLabel htmlFor="camera-select">Camera Device</FieldLabel>
        <CameraDeviceSelect
          deviceId={cameraDeviceId}
          onSelect={(deviceId) => {
            setSetting("cameraDeviceId", deviceId);
          }}
        />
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
