import { desc } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { isAdminUser } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import type { StudioTrack } from "@/schemas/track";

export async function GET() {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isAdminUser(session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    const studioTracks: StudioTrack[] = await db
      .select({
        id: tracks.id,
        title: tracks.title,
        artist: tracks.artist,
        description: tracks.description,
        status: tracks.status,
        duration: tracks.duration,
        keyPosesCount: tracks.keyPosesCount,
        videoUrl: tracks.videoUrl,
        audioUrl: tracks.audioUrl,
        choreographyUrl: tracks.choreographyUrl,
      })
      .from(tracks)
      .orderBy(desc(tracks.createdAt), desc(tracks.id));

    return Response.json({ tracks: studioTracks }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch studio tracks:", error);
    return Response.json(
      { error: "Failed to load studio tracks" },
      { status: 500 },
    );
  }
}
