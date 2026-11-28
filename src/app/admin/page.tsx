"use client";

import { AudioUploadCard } from "./_components/audio-upload-card";
import { Editor } from "./_components/editor";
import { Preview } from "./_components/preview";
import { Recorder } from "./_components/recorder";
import { Waveform } from "./_components/waveform";
import { useAudioStore } from "./_lib/useAudioStore";
import { useRecordingStore } from "./_lib/useRecordingStore";

const Page = () => {
  const audio = useAudioStore((s) => s.audio);
  const recordedTake = useRecordingStore((s) => s.take);
  const stage = useRecordingStore((s) => s.stage);

  if (!audio)
    return (
      <div className="flex h-screen items-center justify-center">
        <AudioUploadCard />
      </div>
    );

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
};

export default Page;
