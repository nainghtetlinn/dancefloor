"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  canEnterStudioStep,
  resolveActiveStudioStep,
  STUDIO_CREATE_STEPS,
  type StudioCreateStep,
} from "../_lib/studio-create-flow";
import { useVideoTrackStore } from "../_lib/useVideoTrackStore";
import { VideoKeyposeEditor } from "./video-editor";
import { VideoPreviewStep } from "./video-preview";
import { VideoUploadStep } from "./video-upload";

export function CreateTrackWorkspace() {
  const videoUrl = useVideoTrackStore((s) => s.videoUrl);
  const keyPoses = useVideoTrackStore((s) => s.keyPoses);
  const [requestedStep, setRequestedStep] =
    useState<StudioCreateStep>("upload");
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    useVideoTrackStore.getState().reset();
    return () => {
      useVideoTrackStore.getState().reset();
    };
  }, []);

  const hasVideo = Boolean(videoUrl);
  const activeStep = resolveActiveStudioStep({
    requestedStep,
    hasVideo,
    keyPoses,
  });

  return (
    <div className="mx-auto px-2 2xl:container lg:px-4">
      <div className="flex min-h-screen flex-col gap-4 pt-16 pb-8">
        {/* Three-Step Authoring Progress Nav */}
        <nav
          aria-label="Track authoring steps"
          className="flex flex-wrap items-center justify-center gap-2 border-border/60 border-b pb-3"
        >
          {STUDIO_CREATE_STEPS.map((step) => {
            const isActive = activeStep === step.id;
            const isAllowed =
              !isUploading &&
              canEnterStudioStep({
                targetStep: step.id,
                hasVideo,
                keyPoses,
              });
            return (
              <button
                key={step.id}
                type="button"
                disabled={!isAllowed}
                onClick={() => setRequestedStep(step.id)}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1 font-medium text-xs transition-colors",
                  isActive
                    ? "border-primary bg-primary/15 text-foreground"
                    : isAllowed
                      ? "cursor-pointer border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
                      : "cursor-not-allowed border-border/50 bg-muted/20 text-muted-foreground/50",
                )}
              >
                <span
                  className={cn(
                    "inline-flex size-5 items-center justify-center rounded-full font-mono text-[11px]",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {step.stepNumber}
                </span>
                <span>{step.label}</span>
              </button>
            );
          })}
        </nav>

        {activeStep === "upload" && (
          <div className="flex flex-1 items-center justify-center">
            <VideoUploadStep onContinue={() => setRequestedStep("editor")} />
          </div>
        )}

        {activeStep === "editor" && (
          <VideoKeyposeEditor
            onBackToUpload={() => setRequestedStep("upload")}
            onContinueToPreview={() => setRequestedStep("preview")}
          />
        )}

        {activeStep === "preview" && (
          <VideoPreviewStep
            onBackToEditor={() => setRequestedStep("editor")}
            onUploadingChange={setIsUploading}
          />
        )}
      </div>
    </div>
  );
}
