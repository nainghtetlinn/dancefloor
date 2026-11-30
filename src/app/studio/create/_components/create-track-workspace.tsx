"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import {
  fetchStudioTracks,
  STUDIO_TRACKS_QUERY_KEY,
} from "@/app/studio/_lib/studio-tracks";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: STUDIO_TRACKS_QUERY_KEY,
    queryFn: fetchStudioTracks,
  });

  useEffect(() => {
    resetCreateTrackState();
    return () => {
      resetCreateTrackState();
    };
  }, []);

  if (!audio) {
    if (isLoading) {
      return (
        <div
          role="status"
          aria-label="Checking Track quota"
          className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8"
        >
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading Studio...</span>
          </div>
        </div>
      );
    }

    if (isError) {
      return (
        <div className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8">
          <Alert variant="destructive" className="max-w-md">
            <AlertCircle className="size-4" />
            <AlertTitle>Could not verify your Track quota</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <span>Please check your connection and try again.</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
                <Button
                  nativeButton={false}
                  variant="ghost"
                  size="sm"
                  render={<Link href="/studio" />}
                >
                  <ArrowLeft data-icon="inline-start" className="size-4" />
                  Back to Studio
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        </div>
      );
    }

    const quota = data?.quota;
    if (quota && !quota.canCreate && quota.limit !== null) {
      return (
        <div className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8">
          <Card className="w-full max-w-md">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Track limit reached</CardTitle>
                <Badge
                  variant="destructive"
                  className="font-mono text-xs tabular-nums"
                >
                  {quota.count} / {quota.limit} Tracks
                </Badge>
              </div>
              <CardDescription>
                Non-admin Creators can store up to {quota.limit} Tracks (draft
                and published combined).
              </CardDescription>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              Delete an existing Track in Studio to free a slot before creating
              a new one.
            </CardContent>
            <CardFooter>
              <Button
                nativeButton={false}
                className="w-full"
                render={<Link href="/studio" />}
              >
                <ArrowLeft data-icon="inline-start" className="size-4" />
                Back to Studio
              </Button>
            </CardFooter>
          </Card>
        </div>
      );
    }

    return (
      <div className="flex min-h-[calc(100vh-3rem)] items-center justify-center px-4 py-8">
        <AudioUploadCard />
      </div>
    );
  }

  return (
    <div className="mx-auto px-2 2xl:container lg:px-4">
      <div className="flex min-h-[calc(100vh-3rem)] flex-col gap-2 py-2 pb-4">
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
