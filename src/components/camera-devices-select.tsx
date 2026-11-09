"use client";

import { Camera as CameraIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSettingsStore } from "@/stores/useSettingsStore";

interface CameraDeviceSelectProps {
  disabled?: boolean;
  className?: string;
}

export const CameraDeviceSelect = ({
  disabled = false,
  className = "w-[260px]",
}: CameraDeviceSelectProps) => {
  const cameraDeviceId = useSettingsStore((state) => state.cameraDeviceId);
  const setSetting = useSettingsStore((state) => state.setSetting);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [isError, setIsError] = useState(false);

  const handleValueChange = (deviceId: string | null) => {
    if (deviceId) setSetting("cameraDeviceId", deviceId);
  };

  const getDevices = useCallback(async () => {
    setIsError(false);

    if (!navigator.mediaDevices?.enumerateDevices) return;

    try {
      let allDevices = await navigator.mediaDevices.enumerateDevices();
      // Filter for video inputs with a valid non-empty deviceId
      let videoDevices = allDevices.filter(
        (device) => device.kind === "videoinput" && Boolean(device.deviceId),
      );

      // If no valid deviceIds are found, request permission briefly to unlock device info
      if (videoDevices.length === 0) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({
            video: true,
          });
          tempStream.getTracks().forEach((track) => track.stop());

          // Re-enumerate now that permission is granted
          allDevices = await navigator.mediaDevices.enumerateDevices();
          videoDevices = allDevices.filter(
            (device) =>
              device.kind === "videoinput" && Boolean(device.deviceId),
          );
        } catch {
          console.error("User denied permission or no camera hardware exists");
          toast.error("User denied permission or no camera hardware exists");
          setIsError(true);
        }
      }

      setDevices(videoDevices);
    } catch (error) {
      console.error("Failed to enumerate camera devices:", error);
      toast.error("Failed to enumerate camera devices");
      setIsError(true);
    }
  }, []);

  useEffect(() => {
    getDevices();

    // Listen for plugged/unplugged cameras
    navigator.mediaDevices?.addEventListener("devicechange", getDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", getDevices);
    };
  }, [getDevices]);

  const cameraItems = useMemo(() => {
    return devices.map((c) => ({ label: c.label, value: c.deviceId }));
  }, [devices]);

  return (
    <Select
      items={cameraItems}
      value={devices.length > 0 ? cameraDeviceId : null}
      onValueChange={handleValueChange}
      onOpenChange={(open) => {
        // Re-fetch when opening dropdown in case camera permissions were just granted
        if (open) getDevices();
      }}
      disabled={disabled}
    >
      <SelectTrigger className={className} aria-invalid={isError}>
        <div className="flex items-center gap-2 truncate">
          <CameraIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <SelectValue
            placeholder={
              devices.length === 0 ? "No camera found" : "Select a camera"
            }
          />
        </div>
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
