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
import { Spinner } from "@/components/ui/spinner";
import { useWebcamStore } from "@/stores/useWebcamStore";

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
  const devices = useWebcamStore((s) => s.devices);
  const isLoading = useWebcamStore((s) => s.isDevicesLoading);
  const error = useWebcamStore((s) => s.error);
  const refreshDevices = useWebcamStore((s) => s.refreshDevices);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  useEffect(() => {
    useWebcamStore.getState().refreshDevices();
  }, []);

  useEffect(() => {
    if (deviceId) useWebcamStore.getState().changeDevice(deviceId);
  }, [deviceId]);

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
      disabled={disabled || isLoading}
    >
      <SelectTrigger className={className} aria-invalid={!!error}>
        {isLoading ? <Spinner /> : <CameraIcon />}
        <SelectValue
          placeholder={
            isLoading
              ? "Loading camera ..."
              : devices.length === 0
                ? "No camera found"
                : "Default camera"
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
