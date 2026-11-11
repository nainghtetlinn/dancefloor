"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface SettingsData {
  // Hardware & Input
  cameraDeviceId: string | null;
  mirrorCamera: boolean;

  // Audio & Calibration
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  avLatencyOffset: number;

  // Graphics / Performance
  moveNetModel: "lightning" | "thunder" | null;
  threshold: number;
}

export interface SettingsActions {
  /** Update a single setting with strict key-value safety */
  setSetting: <K extends keyof SettingsData>(
    key: K,
    value: SettingsData[K],
  ) => void;
  /** Batch update multiple settings at once */
  updateSettings: (patch: Partial<SettingsData>) => void;
  /** Reset all settings back to default values */
  resetSettings: () => void;
}

export type SettingsStore = SettingsData & SettingsActions;

export const DEFAULT_SETTINGS: Readonly<SettingsData> = {
  cameraDeviceId: null,
  mirrorCamera: true,
  musicVolume: 80,
  sfxVolume: 60,
  muted: false,
  avLatencyOffset: 0,
  moveNetModel: null,
  threshold: 0.3,
};

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,

      setSetting: (key, value) => set((state) => ({ ...state, [key]: value })),

      updateSettings: (patch) => set((state) => ({ ...state, ...patch })),

      resetSettings: () => set(() => ({ ...DEFAULT_SETTINGS })),
    }),
    {
      name: "dancefloor-settings",
      version: 1, // Future-proof: increment when schema changes and write a migrate() step
      storage: createJSONStorage(() => localStorage),

      // Persist only settings values, stripping out action methods
      partialize: (state) => {
        return {
          cameraDeviceId: state.cameraDeviceId,
          mirrorCamera: state.mirrorCamera,
          musicVolume: state.musicVolume,
          sfxVolume: state.sfxVolume,
          muted: state.muted,
          avLatencyOffset: state.avLatencyOffset,
          moveNetModel: state.moveNetModel,
        } as Partial<SettingsData>;
      },
    },
  ),
);

/* -------------------------------------------------------------------------- */
/*                           SSR / Hydration Helper                           */
/* -------------------------------------------------------------------------- */

/**
 * Hydration-safe hook for Next.js / SSR client components.
 * Returns `defaultValue` on the server / initial render to prevent hydration mismatches,
 * then switches to the persisted client state once mounted.
 */
export function useHydratedSetting<T>(
  selector: (state: SettingsStore) => T,
  defaultValue: T,
): T {
  const storeValue = useSettingsStore(selector);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return hydrated ? storeValue : defaultValue;
}
