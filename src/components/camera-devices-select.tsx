"use client";

import { CameraIcon } from "lucide-react";
import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCameraDevices } from "@/hooks/use-camera-devices";

interface CameraDeviceSelectProps {
  deviceId: string | null;
  onSelect: (deviceId: string) => void;
  disabled?: boolean;
  className?: string;
}

export const CameraDeviceSelect = ({
  deviceId,
  onSelect,
  disabled = false,
  className = "w-[260px]",
}: CameraDeviceSelectProps) => {
  const { devices, isError, refreshDevices } = useCameraDevices({
    onError: toast.error,
  });

  useEffect(() => {
    if (devices.length > 0 && !deviceId) {
      onSelect(devices[0].deviceId);
    }
  }, [devices, deviceId, onSelect]);

  const cameraItems = useMemo(() => {
    return devices.map((c, index) => ({
      label: c.label || `Camera ${index + 1}`,
      value: c.deviceId,
    }));
  }, [devices]);

  return (
    <Select
      items={cameraItems}
      value={devices.length > 0 ? deviceId : null}
      onValueChange={(val) => val && onSelect(val)}
      onOpenChange={(open) => {
        if (open) refreshDevices();
      }}
      disabled={disabled}
    >
      <SelectTrigger className={className} aria-invalid={isError}>
        <CameraIcon />
        <SelectValue
          placeholder={
            devices.length === 0 ? "No camera found" : "Select a camera"
          }
        />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} side="bottom">
        <SelectGroup>
          {cameraItems.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};
