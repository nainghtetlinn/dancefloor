import { and, eq } from "drizzle-orm";
import { Disc3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StageBackdrop } from "@/components/stage-backdrop";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { type PublishedTrack, trackIdSchema } from "@/schemas/track";
import { PlayStage } from "./_components/play-stage";
import { StageLoadingOverlay } from "./_components/stage-loading-overlay";

async function loadTrackById(id: string): Promise<PublishedTrack | null> {
  const parsedId = trackIdSchema.safeParse(id);
  if (!parsedId.success) {
    return null;
  }

  const [row] = await db
    .select({
      id: tracks.id,
      title: tracks.title,
      artist: tracks.artist,
      description: tracks.description,
      duration: tracks.duration,
      keyPosesCount: tracks.keyPosesCount,
      videoUrl: tracks.videoUrl,
      choreographyUrl: tracks.choreographyUrl,
    })
    .from(tracks)
    .where(and(eq(tracks.id, parsedId.data), eq(tracks.status, "published")))
    .limit(1);

  return row ?? null;
}

export const metadata: Metadata = {
  title: "Play Track | Dancefloor",
  description: "Track details and gameplay entry on Dancefloor.",
};

interface PlayPageProps {
  params: Promise<{ id: string }>;
}

async function PlayTrackDetails({ params }: PlayPageProps) {
  const { id } = await params;
  const track = await loadTrackById(id);

  if (!track) {
    return (
      <StageBackdrop>
        <div className="flex h-dvh w-full items-center justify-center p-4">
          <section
            aria-labelledby="play-not-found-title"
            className="w-full max-w-md rounded-none border border-white/10 bg-[#141633]/80 p-10 text-center backdrop-blur-md"
          >
            <Disc3
              aria-hidden="true"
              className="mx-auto mb-3 size-9 text-accent/80"
            />
            <h1
              id="play-not-found-title"
              className="mt-2 font-bold text-foreground text-xl"
            >
              Track Not Found
            </h1>
            <p className="mt-2 text-muted-foreground text-sm">
              This Track does not exist or is not currently published.
            </p>
            <div className="mt-6">
              <Link
                href="/tracks"
                className="inline-flex h-9 items-center justify-center rounded-none border border-white/20 bg-white/[0.04] px-5 font-mono text-foreground text-xs uppercase tracking-wider transition-colors hover:border-accent/60 hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Back to Tracks
              </Link>
            </div>
          </section>
        </div>
      </StageBackdrop>
    );
  }

  return <PlayStage key={track.id} track={track} />;
}

export default function PlayPage({ params }: PlayPageProps) {
  return (
    <div className="dark relative isolate h-dvh w-full overflow-hidden bg-[#050614] text-foreground">
      <main className="h-dvh w-full overflow-hidden">
        <Suspense
          fallback={
            <StageBackdrop>
              <StageLoadingOverlay message="Loading Track..." />
            </StageBackdrop>
          }
        >
          <PlayTrackDetails params={params} />
        </Suspense>
      </main>
    </div>
  );
}
