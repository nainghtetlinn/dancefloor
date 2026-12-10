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
  parseChoreographyExport,
} from "@/lib/choreography";

interface UseTrackAssetsOptions {
  choreographyUrl: string;
  audioUrl: string | null;
}

/**
 * Fetches and validates Track choreography JSON and decodes Track audio into an AudioBuffer.
 */
export function useTrackAssets({
  choreographyUrl,
  audioUrl,
}: UseTrackAssetsOptions) {
  const choreographyAbortRef = useRef<AbortController | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);

  const [choreography, setChoreography] = useState<ChoreographyExport | null>(
    null,
  );
  const [choreographyLoading, setChoreographyLoading] = useState(true);
  const [choreographyError, setChoreographyError] = useState<string | null>(
    null,
  );

  const [decodedAudio, setDecodedAudio] = useState<AudioBuffer | null>(null);
  const [audioFetchError, setAudioFetchError] = useState<string | null>(null);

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
      const parsed = parseChoreographyExport(json);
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

  const loadAudio = useCallback(async () => {
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;

    setDecodedAudio(null);
    setAudioFetchError(null);

    if (!audioUrl) {
      setAudioFetchError("Track audio is missing.");
      return;
    }

    try {
      const response = await fetch(audioUrl, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(
          `Failed to load Track audio (${response.status} ${response.statusText})`,
        );
      }
      const arrayBuffer = await response.arrayBuffer();
      if (controller.signal.aborted) return;

      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextCtor) {
        throw new Error("Web Audio API is not supported in this browser.");
      }

      const audioCtx = new AudioContextCtor();
      try {
        const decoded = await audioCtx.decodeAudioData(arrayBuffer);
        if (!controller.signal.aborted) {
          setDecodedAudio(decoded);
        }
      } finally {
        void audioCtx.close().catch(() => {});
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setDecodedAudio(null);
      setAudioFetchError(
        error instanceof Error ? error.message : "Failed to load Track audio.",
      );
    }
  }, [audioUrl]);

  useEffect(() => {
    void loadAudio();
    return () => {
      audioAbortRef.current?.abort();
    };
  }, [loadAudio]);

  // Reset asset state synchronously before Next.js <Activity> hides the route
  useLayoutEffect(() => {
    return () => {
      setChoreography(null);
      setChoreographyLoading(true);
      setChoreographyError(null);
      setDecodedAudio(null);
      setAudioFetchError(null);
    };
  }, []);

  return {
    choreography,
    choreographyLoading,
    choreographyError,
    decodedAudio,
    audioFetchError,
    reloadChoreography: loadChoreography,
    reloadAudio: loadAudio,
  };
}
