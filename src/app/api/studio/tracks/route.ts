import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { deriveTrackQuota, isAdminUser } from "@/lib/track-quota";
import type { StudioTrack } from "@/schemas/track";

export async function GET() {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ownedTracks: StudioTrack[] = await db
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
      .where(eq(tracks.createdBy, session.user.id))
      .orderBy(desc(tracks.createdAt), desc(tracks.id));

    const quota = deriveTrackQuota(
      ownedTracks.length,
      isAdminUser(session.user),
    );

    return Response.json({ tracks: ownedTracks, quota }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch studio tracks:", error);
    return Response.json(
      { error: "Failed to load studio tracks" },
      { status: 500 },
    );
  }
}
