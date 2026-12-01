import type { Metadata } from "next";
import { StudioDashboard } from "./_components/studio-dashboard";

export const metadata: Metadata = {
  title: "Studio | Dancefloor",
  description: "Manage your Dancefloor Tracks and choreography.",
};

export default function StudioPage() {
  return <StudioDashboard />;
}
