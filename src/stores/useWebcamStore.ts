"use client";

import { create } from "zustand";

interface WebcamState {
  stream: MediaStream | null;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string | null;
  isEnabled: boolean;
  isLoading: boolean;
  isDevicesLoading: boolean;
  error: string | null;
}

interface WebcamActions {
  refreshDevices: () => Promise<void>;
  enableWebcam: (deviceId?: string) => Promise<void>;
  disableWebcam: () => void;
  toggleWebcam: () => Promise<void>;
  changeDevice: (deviceId: string) => Promise<void>;
}

type WebcamStore = WebcamState & WebcamActions;

export const DEFAULT_VALUES: WebcamState = {
  stream: null,
  devices: [],
  selectedDeviceId: null,
  isEnabled: false,
  isLoading: false,
  isDevicesLoading: false,
  error: null,
};

export const useWebcamStore = create<WebcamStore>((set, get) => ({
  ...DEFAULT_VALUES,

  refreshDevices: async () => {
    set({ isDevicesLoading: true, error: null });

    try {
      let allDevices = await navigator.mediaDevices.enumerateDevices();
      let videoDevices = allDevices.filter(
        (d) => d.kind === "videoinput" && Boolean(d.deviceId),
      );

      // If no deviceIds are exposed yet, request temporary permission to unlock them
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
          set({
            error: "User denied permission or no camera hardware exists",
            isDevicesLoading: false,
          });
          return;
        }
      }

      set((state) => ({
        devices: videoDevices,
        selectedDeviceId:
          state.selectedDeviceId &&
          videoDevices.some((d) => d.deviceId === state.selectedDeviceId)
            ? state.selectedDeviceId
            : videoDevices[0]?.deviceId || null,
      }));
    } catch (err) {
      console.error("Failed to enumerate camera devices:", err);
      set({
        error:
          err instanceof Error
            ? err.message
            : "Failed to enumerate camera devices",
      });
    } finally {
      set({ isDevicesLoading: false });
    }
  },

  enableWebcam: async (deviceId?: string) => {
    const { stream: currentStream, selectedDeviceId } = get();
    const targetDeviceId = deviceId ?? selectedDeviceId;

    set({ isLoading: true, error: null });

    try {
      if (currentStream) {
        currentStream.getTracks().forEach((track) => track.stop());
      }

      const width = 640;
      const height = 480;

      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: width },
          height: { ideal: height },
          aspectRatio: { ideal: width / height },
          ...(targetDeviceId ? { deviceId: { exact: targetDeviceId } } : {}),
        },
        audio: false,
      });

      const activeTrack = newStream.getVideoTracks()[0];
      const activeDeviceId =
        activeTrack?.getSettings().deviceId || targetDeviceId;

      set({
        stream: newStream,
        selectedDeviceId: activeDeviceId,
        isEnabled: true,
        isLoading: false,
      });
    } catch (err) {
      console.error("Webcam failed:", err);
      set({
        stream: null,
        isEnabled: false,
        isLoading: false,
        error: err instanceof Error ? err.message : "Failed to access webcam",
      });
    }
  },

  disableWebcam: () => {
    const { stream } = get();
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    set({
      stream: null,
      isEnabled: false,
      error: null,
    });
  },

  toggleWebcam: async () => {
    const { isEnabled, enableWebcam, disableWebcam } = get();
    if (isEnabled) {
      disableWebcam();
    } else {
      await enableWebcam();
    }
  },

  changeDevice: async (deviceId: string) => {
    const { isEnabled, enableWebcam } = get();
    set({ selectedDeviceId: deviceId });

    if (isEnabled) {
      await enableWebcam(deviceId);
    }
  },
}));
