"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const useWebcam = (width: number, height: number) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const deviceIdRef = useRef<string | undefined>(undefined);
  const requestIdRef = useRef<number>(0);

  const [isEnable, setIsEnable] = useState(false);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    video.width = width;
    video.height = height;
  }, [width, height]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const disable = useCallback(() => {
    requestIdRef.current += 1;
    stopStream();
    setIsEnable(false);
    setIsError(false);
  }, [stopStream]);

  const enable = useCallback(
    async (customDeviceId?: string): Promise<void> => {
      const currentRequestId = ++requestIdRef.current;
      stopStream();
      setIsEnable(false);
      setIsError(false);

      if (customDeviceId !== undefined) {
        deviceIdRef.current = customDeviceId;
      }

      const targetDeviceId = customDeviceId ?? deviceIdRef.current;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: width },
            height: { ideal: height },
            aspectRatio: { ideal: width / height },
            ...(targetDeviceId ? { deviceId: { exact: targetDeviceId } } : {}),
          },
        });

        if (currentRequestId !== requestIdRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;

        if (video) {
          video.srcObject = stream;
        }

        if (currentRequestId === requestIdRef.current) {
          setIsEnable(true);
          setIsError(false);
        }
      } catch (error) {
        console.error("Webcam access error:", error);
        if (currentRequestId === requestIdRef.current) {
          setIsEnable(false);
          setIsError(true);
        }
      }
    },
    [width, height, stopStream],
  );

  const changeDevice = useCallback(
    async (newDeviceId: string) => {
      deviceIdRef.current = newDeviceId;
      // If the webcam is currently active, switch the stream immediately
      if (streamRef.current) {
        await enable(newDeviceId);
      }
    },
    [enable],
  );

  return { videoRef, isEnable, isError, enable, disable, changeDevice };
};

export default useWebcam;
