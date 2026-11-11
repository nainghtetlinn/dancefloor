"use client";

import { useCallback, useEffect, useState } from "react";

export const useCameraDevices = ({
  onError,
}: {
  onError?: (err: string) => void;
} = {}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);

  const refreshDevices = useCallback(async () => {
    setIsLoading(true);
    setIsError(false);

    if (!navigator.mediaDevices?.enumerateDevices) {
      setIsLoading(false);
      return;
    }

    try {
      let allDevices = await navigator.mediaDevices.enumerateDevices();
      let videoDevices = allDevices.filter(
        (d) => d.kind === "videoinput" && Boolean(d.deviceId),
      );

      if (videoDevices.length === 0) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          tempStream.getTracks().forEach((track) => track.stop());

          allDevices = await navigator.mediaDevices.enumerateDevices();
          videoDevices = allDevices.filter(
            (d) => d.kind === "videoinput" && Boolean(d.deviceId),
          );
        } catch {
          console.error("User denied permission or no camera hardware exists");
          onError?.("User denied permission or no camera hardware exists");
          setIsError(true);
        }
      }

      setDevices(videoDevices);
    } catch (error) {
      console.error("Failed to enumerate camera devices:", error);
      onError?.("Failed to enumerate camera devices");
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener("devicechange", refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener(
        "devicechange",
        refreshDevices,
      );
    };
  }, [refreshDevices]);

  return { devices, isLoading, isError, refreshDevices };
};
