import { FlipHorizontal } from "lucide-react";
import { CameraDeviceSelect } from "@/components/camera-devices-select";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { CameraPreview } from "./camera-preview";

export function InputTab() {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const mirrorCamera = useSettingsStore((state) => state.mirrorCamera);
  const setSetting = useSettingsStore((state) => state.setSetting);

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldLabel htmlFor="camera-select">Camera Source</FieldLabel>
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

      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle id="mirror-label">
            <FlipHorizontal data-icon="inline-start" />
            Flip / Mirror Camera
          </FieldTitle>
          <FieldDescription>
            Raising your left hand should raise the left hand on screen.
          </FieldDescription>
        </FieldContent>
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
