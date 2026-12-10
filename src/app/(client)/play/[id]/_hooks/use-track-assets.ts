"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type ChoreographyExport,
  type ChoreographyExportV2,
  parseAnyChoreographyExport,
} from "@/lib/choreography";

interface UseTrackAssetsOptions {
  choreographyUrl: string;
}

export type LoadedChoreography = ChoreographyExport | ChoreographyExportV2;

/**
 * Fetches and validates Track choreography JSON (`keyPoses` v2 or legacy v1).
 */
export function useTrackAssets({ choreographyUrl }: UseTrackAssetsOptions) {
  const choreographyAbortRef = useRef<AbortController | null>(null);

  const [choreography, setChoreography] = useState<LoadedChoreography | null>(
    null,
  );
  const [choreographyLoading, setChoreographyLoading] = useState(true);
  const [choreographyError, setChoreographyError] = useState<string | null>(
    null,
  );

  const loadChoreography = useCallback(async () => {
    choreographyAbortRef.current?.abort();
    const controller = new AbortController();
    choreographyAbortRef.current = controller;

    setChoreographyLoading(true);
    setChoreographyError(null);

    try {
      const response = await fetch(choreographyUrl, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load choreography (${response.status} ${response.statusText})`,
        );
      }
      const json: unknown = await response.json();
      const parsed = parseAnyChoreographyExport(json);
      if (!controller.signal.aborted) {
        setChoreography(parsed);
        setChoreographyLoading(false);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setChoreography(null);
      setChoreographyLoading(false);
      setChoreographyError(
        error instanceof Error
          ? error.message
          : "Unable to load choreography data.",
      );
    }
  }, [choreographyUrl]);

  useEffect(() => {
    void loadChoreography();
    return () => {
      choreographyAbortRef.current?.abort();
    };
  }, [loadChoreography]);

  // Reset asset state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      setChoreography(null);
      setChoreographyLoading(true);
      setChoreographyError(null);
    };
  }, []);

  return {
    choreography,
    choreographyLoading,
    choreographyError,
    reloadChoreography: loadChoreography,
  };
}
