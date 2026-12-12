import type { Metadata } from "next";
import { CreateTrackWorkspace } from "./_components/create-track-workspace";

export const metadata: Metadata = {
  title: "Create Track | Studio | Dancefloor",
  description:
    "Upload a green-screen MP4 video, select and edit Key Poses, and publish a Dancefloor Track.",
};

export default function StudioCreatePage() {
  return <CreateTrackWorkspace />;
}
