import { Upload } from "lucide-react";
import { useState } from "react";
import Dropzone from "react-dropzone";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AudioMiniWaveForm } from "./audio-mini-waveform";

export const AudioDropzone = ({
  onDrop,
  onRemove,
}: {
  onDrop: (val: { audio: File }) => void;
  onRemove: () => void;
}) => {
  const [fileLoading, setFileLoading] = useState<boolean>(false);
  const [fileLocalUrl, setFileLocalUrl] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");

  const handleDrop = async (acceptedFiles: File[]) => {
    setFileLoading(true);
    const audio = acceptedFiles[0];
    setFileLocalUrl(URL.createObjectURL(audio));
    setFileName(audio.name);
    setFileLoading(false);
    onDrop({ audio });
  };

  const handleRemove = () => {
    if (fileLocalUrl) {
      URL.revokeObjectURL(fileLocalUrl);
    }
    setFileLocalUrl("");
    onRemove();
  };

  if (fileLoading) return <Skeleton className="h-[150px] w-full" />;

  if (fileLocalUrl)
    return (
      <AudioMiniWaveForm
        name={fileName}
        url={fileLocalUrl}
        onRemove={handleRemove}
      />
    );

  return (
    <Dropzone onDrop={handleDrop}>
      {({ getRootProps, getInputProps, isDragActive }) => (
        <div {...getRootProps()}>
          <input {...getInputProps()} accept="audio/*" />
          <div
            className={cn(
              "flex h-[150px] w-full cursor-pointer items-center justify-center rounded-2xl border-2 border-primary border-dashed bg-background",
              isDragActive && "bg-primary/30",
            )}
          >
            <div>
              <Upload size={40} className="mx-auto" />
              <p className="text-center font-bold">
                Drag & drop to upload song
              </p>
              <p className="text-center text-primary text-sm">or browse</p>
            </div>
          </div>
        </div>
      )}
    </Dropzone>
  );
};
