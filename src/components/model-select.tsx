"use client";

import { BotIcon } from "lucide-react";
import { useEffect } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ModelVariant = "lightning" | "thunder";

const models = [
  { label: "Lightning", value: "lightning" },
  { label: "Thunder", value: "thunder" },
];

interface ModelSelectProps {
  model: ModelVariant | null;
  onSelect: (model: ModelVariant) => void;
  disabled?: boolean;
  className?: string;
}

export const ModelSelect = ({
  model,
  onSelect,
  disabled = false,
  className = "w-[160px]",
}: ModelSelectProps) => {
  useEffect(() => {
    if (!model) onSelect("lightning");
  }, [model, onSelect]);

  return (
    <Select
      items={models}
      value={model}
      onValueChange={(val) => val && onSelect(val)}
      disabled={disabled}
    >
      <SelectTrigger className={className}>
        <BotIcon />
        <SelectValue placeholder={"Select a model"} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} side="bottom">
        <SelectGroup>
          {models.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};
