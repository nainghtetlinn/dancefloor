import { CloudLightning, Zap } from "lucide-react";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettingsStore } from "@/stores/useSettingsStore";

export function GraphicsTab() {
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
  const fpsLimit = useSettingsStore((state) => state.fpsLimit);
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
          value={[moveNetModel]}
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

      <Separator />

      <Field>
        <FieldTitle id="fps-label">FPS Limiter</FieldTitle>
        <ToggleGroup
          value={[String(fpsLimit)]}
          onValueChange={(v: string[]) => {
            if (v[0]) setSetting("fpsLimit", Number(v[0]) as 30 | 60);
          }}
          spacing={0}
          aria-labelledby="fps-label"
        >
          <ToggleGroupItem value="30" variant="outline">
            30 FPS
          </ToggleGroupItem>
          <ToggleGroupItem value="60" variant="outline">
            60 FPS
          </ToggleGroupItem>
        </ToggleGroup>
      </Field>
    </FieldGroup>
  );
}
