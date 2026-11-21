"use client";

import { AudioUploadCard } from "./_components/audio-upload-card";
import { AudioWaveform } from "./_components/audio-waveform";
import { KeyPoseEditor } from "./_components/key-pose-editor";
import { Recorder } from "./_components/recorder/recorder";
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
    <div className="container mx-auto px-2 lg:px-4">
      <div className="flex h-screen flex-col gap-4 pt-12 pb-4">
        <section className="shrink-0">
          <AudioWaveform />
        </section>

        {selectedTakeId ? <KeyPoseEditor /> : <Recorder />}
      </div>
    </div>
  );
};

export default Page;
