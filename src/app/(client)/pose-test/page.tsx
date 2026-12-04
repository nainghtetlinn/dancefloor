import type { Metadata } from "next";
import { PoseTestScreen } from "./_components/pose-test-screen";

export const metadata: Metadata = {
  title: "Pose Comparison Test | Dancefloor",
  description:
    "Capture a reference pose with countdown and compare live webcam pose similarity.",
};

export default function PoseTestPage() {
  return <PoseTestScreen />;
}
