import type { Metadata } from "next";
import { Suspense } from "react";
import { TracksScreen } from "./_components/tracks-screen";
import { TracksScreenFallback } from "./_components/tracks-shell";

export const metadata: Metadata = {
  title: "Select Track | Dancefloor",
  description: "Browse published Tracks, preview audio, and hit the floor.",
};

export default function TracksPage() {
  return (
    <Suspense fallback={<TracksScreenFallback />}>
      <TracksScreen />
    </Suspense>
  );
}
