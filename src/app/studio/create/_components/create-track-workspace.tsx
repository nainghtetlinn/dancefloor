"use client";

import { useEffect } from "react";
import { useWebcamStore } from "@/stores/useWebcamStore";
import { useAudioStore } from "../_lib/useAudioStore";
import { useEditingStore } from "../_lib/useEditingStore";
import { useRecordingStore } from "../_lib/useRecordingStore";
import { AudioUploadCard } from "./audio-upload-card";
import { Editor } from "./editor";
import { Preview } from "./preview";
import { Recorder } from "./recorder";
import { Waveform } from "./waveform";

function resetCreateTrackState() {
  useRecordingStore.getState().reset();
  useEditingStore.getState().reset();
  useAudioStore.getState().reset();
  useWebcamStore.getState().disableWebcam();
}

export function CreateTrackWorkspace() {
  const audio = useAudioStore((s) => s.audio);
  const recordedTake = useRecordingStore((s) => s.take);
  const stage = useRecordingStore((s) => s.stage);

  useEffect(() => {
    resetCreateTrackState();
    return () => {
      resetCreateTrackState();
    };
  }, []);

  if (!audio) {
    return (
      <div className="flex h-screen items-center justify-center">
        <AudioUploadCard />
      </div>
    );
  }

  return (
    <div className="mx-auto px-2 2xl:container lg:px-4">
      <div className="flex h-screen flex-col gap-2 pt-12 pb-4">
        <section className="shrink-0">
          <Waveform />
        </section>

        {!recordedTake ? (
          <section className="flex-1">
            <Recorder />
          </section>
        ) : stage === "preview" ? (
          <section className="pb-4">
            <Preview />
          </section>
        ) : (
          <section className="pb-4">
            <Editor />
          </section>
        )}
      </div>
    </div>
  );
}
