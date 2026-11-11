import { CloudLightning, Zap } from "lucide-react";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettingsStore } from "@/stores/useSettingsStore";

export function GraphicsTab() {
  const moveNetModel = useSettingsStore((state) => state.moveNetModel);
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
    </FieldGroup>
  );
}
