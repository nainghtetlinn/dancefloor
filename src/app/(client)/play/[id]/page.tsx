import { and, eq } from "drizzle-orm";
import { ArrowLeft, Disc3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/app/(client)/_components/nav";
import { StageBackdrop } from "@/components/stage-backdrop";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { getPublishedTrackById, type PublishedTrack } from "@/lib/tracks";
import { PlayStage } from "./_components/play-stage";

async function loadTrackById(id: string): Promise<PublishedTrack | null> {
  return getPublishedTrackById(id, async (trackId) => {
    const [row] = await db
      .select({
        id: tracks.id,
        title: tracks.title,
        artist: tracks.artist,
        description: tracks.description,
        status: tracks.status,
        duration: tracks.duration,
        keyPosesCount: tracks.keyPosesCount,
        audioUrl: tracks.audioUrl,
        choreographyUrl: tracks.choreographyUrl,
      })
      .from(tracks)
      .where(and(eq(tracks.id, trackId), eq(tracks.status, "published")))
      .limit(1);

    return row ?? null;
  });
}

export const metadata: Metadata = {
  title: "Play Track | Dancefloor",
  description: "Track details and gameplay entry on Dancefloor.",
};

function PlayTrackSkeleton() {
  return (
    <section
      aria-label="Loading track"
      className="mx-auto max-w-2xl rounded-none border border-white/10 bg-[#141633]/80 p-6 backdrop-blur-md sm:p-8"
    >
      <Skeleton className="h-3.5 w-24 rounded-none bg-accent/25" />
      <Skeleton className="mt-3 h-9 w-2/3 rounded-none bg-white/15" />
      <Skeleton className="mt-2 h-5 w-1/3 rounded-none bg-white/10" />
      <div className="mt-5 flex items-center gap-3">
        <Skeleton className="h-7 w-16 rounded-none bg-accent/20" />
        <Skeleton className="h-7 w-28 rounded-none bg-white/10" />
      </div>
      <Skeleton className="mt-5 h-4 w-full rounded-none bg-white/10" />
      <Skeleton className="mt-2 h-4 w-4/5 rounded-none bg-white/10" />
    </section>
  );
}

interface PlayPageProps {
  params: Promise<{ id: string }>;
}

async function PlayTrackDetails({ params }: PlayPageProps) {
  const { id } = await params;
  const track = await loadTrackById(id);

  if (!track) {
    return (
      <section
        aria-labelledby="play-not-found-title"
        className="mx-auto max-w-md rounded-none border border-white/10 bg-[#141633]/80 p-10 text-center backdrop-blur-md"
      >
        <Disc3
          aria-hidden="true"
          className="mx-auto mb-3 size-9 text-accent/80"
        />
        <p className="font-mono text-accent text-xs uppercase tracking-[0.2em]">
          Signal Lost
        </p>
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
    );
  }

  return <PlayStage track={track} />;
}

export default function PlayPage({ params }: PlayPageProps) {
  return (
    <StageBackdrop>
      <Nav />

      <main className="container mx-auto px-4 pt-20 pb-10 sm:px-6 lg:px-8 lg:pt-24">
        <div className="mx-auto mb-3 max-w-5xl">
          <Link
            href="/tracks"
            className="inline-flex items-center gap-2 rounded-none border border-white/10 bg-[#141633]/80 px-3 py-1.5 font-mono text-muted-foreground text-xs uppercase tracking-wider backdrop-blur-md transition-colors hover:border-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Tracks</span>
          </Link>
        </div>

        <Suspense fallback={<PlayTrackSkeleton />}>
          <PlayTrackDetails params={params} />
        </Suspense>
      </main>
    </StageBackdrop>
  );
}
