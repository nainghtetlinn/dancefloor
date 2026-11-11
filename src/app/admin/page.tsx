"use client";

import { AudioUpload } from "./_components/audio-upload";
import { Controller } from "./_components/controller";
import { Recorder } from "./_components/recorder";
import { useStudioStore } from "./lib/useStudio";

const Page = () => {
  const audio = useStudioStore((state) => state.audio);
  const uploadAudio = useStudioStore((state) => state.uploadAudio);

  if (!audio)
    return (
      <div className="flex h-screen items-center justify-center">
        <AudioUpload onUpload={uploadAudio} />
      </div>
    );

  return (
    <div className="container mx-auto min-h-screen px-2 pt-20 lg:px-4">
      <section className="flex gap-2 lg:gap-4">
        <aside>
          <Recorder />
        </aside>
        <aside>
          <Controller />
        </aside>
      </section>
    </div>
  );
};

export default Page;
