import type { Metadata } from "next";
import { CreateTrackWorkspace } from "./_components/create-track-workspace";

export const metadata: Metadata = {
  title: "Create Track | Studio | Dancefloor",
  description:
    "Upload audio, record pose choreography, and publish a Dancefloor Track.",
};

export default function StudioCreatePage() {
  return <CreateTrackWorkspace />;
}
