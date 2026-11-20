"use client";

import { AudioUploadCard } from "./_components/audio-upload-card";
import { AudioWaveform } from "./_components/audio-waveform";
import { ChoreographyStrip } from "./_components/choreography-strip";
import { KeypointCorrectionModal } from "./_components/keypoint-correction-modal";
import { PlaybackBar } from "./_components/playback-bar";
import { Recorder } from "./_components/recorder/recorder";
import { ThresholdSlider } from "./_components/threshold-slider";
import { useAudioStore } from "./lib/useAudioStore";

const Page = () => {
  const audio = useAudioStore((s) => s.audio);

  if (!audio)
    return (
      <div className="flex h-screen items-center justify-center">
        <AudioUploadCard />
      </div>
    );

  return (
    <div className="container relative mx-auto min-h-screen px-2 pt-20 lg:px-4">
      <section className="mb-4">
        <AudioWaveform />
      </section>

      <section className="flex gap-2 lg:gap-4">
        <aside>
          <ThresholdSlider />
          <Recorder />
        </aside>
        <aside className="flex flex-1 flex-col gap-3">
          <PlaybackBar />
          <ChoreographyStrip />
        </aside>
      </section>

      <KeypointCorrectionModal />
    </div>
  );
};

export default Page;
