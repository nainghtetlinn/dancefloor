import { useRecordingStore } from "../../lib/useRecordingStore";
import { PlaybackBar } from "./playback-bar";
import { Waveform } from "./waveform";

export const AudioDetails = () => {
  const status = useRecordingStore((s) => s.status);
  const selectedTakeId = useRecordingStore((s) => s.selectedTakeId);

  return (
    <div className="space-y-2">
      <Waveform />
      {status === "idle" && !selectedTakeId && <PlaybackBar />}
    </div>
  );
};
