import { useRecordingStore } from "../../lib/useRecordingStore";
import { PlaybackBar } from "./playback-bar";
import { Waveform } from "./waveform";

export const AudioDetails = () => {
  const status = useRecordingStore((s) => s.status);

  return (
    <div className="space-y-2">
      <Waveform />
      {status === "idle" && <PlaybackBar />}
    </div>
  );
};
