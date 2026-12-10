"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type ChoreographyExportV2,
  parseChoreographyExportV2,
} from "@/lib/choreography";

interface UseTrackAssetsOptions {
  choreographyUrl: string;
}

/**
 * Fetches and validates v2 Track choreography JSON (`keyPoses`-only).
 */
export function useTrackAssets({ choreographyUrl }: UseTrackAssetsOptions) {
  const choreographyAbortRef = useRef<AbortController | null>(null);

  const [choreography, setChoreography] = useState<ChoreographyExportV2 | null>(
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
      const parsed = parseChoreographyExportV2(json);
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
