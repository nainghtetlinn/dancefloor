import type { Metadata } from "next";
import { TracksScreen } from "./_components/tracks-screen";

export const metadata: Metadata = {
  title: "Select Track | Dancefloor",
  description: "Browse published Tracks, preview audio, and hit the floor.",
};

export default function TracksPage() {
  return <TracksScreen />;
}
