"use client";

import { AudioDetails } from "./_components/audio-details";
import { AudioUploadCard } from "./_components/audio-upload-card";
import { KeyPoseEditor } from "./_components/key-pose-editor";
import { Recorder } from "./_components/recorder";
import { useAudioStore } from "./lib/useAudioStore";
import { useRecordingStore } from "./lib/useRecordingStore";

const Page = () => {
  const audio = useAudioStore((s) => s.audio);
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);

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
          <AudioDetails />
        </section>

        {!selectedTakeId ? (
          <section className="flex-1">
            <Recorder />
          </section>
        ) : (
          <section>
            <KeyPoseEditor />
          </section>
        )}
      </div>
    </div>
  );
};

export default Page;
