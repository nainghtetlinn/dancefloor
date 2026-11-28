import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { createTrackSchema, type PublishedTrack } from "@/schemas/track";

export async function GET() {
  try {
    const publishedTracks: PublishedTrack[] = await db
      .select({
        id: tracks.id,
        title: tracks.title,
        artist: tracks.artist,
        description: tracks.description,
        duration: tracks.duration,
        keyPosesCount: tracks.keyPosesCount,
        audioUrl: tracks.audioUrl,
        choreographyUrl: tracks.choreographyUrl,
      })
      .from(tracks)
      .where(eq(tracks.status, "published"))
      .orderBy(desc(tracks.createdAt), desc(tracks.id));

    return Response.json({ tracks: publishedTracks }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch published tracks:", error);
    return Response.json(
      { error: "Failed to load published tracks" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createTrackSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          error: "Invalid track payload",
          details: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const [created] = await db
      .insert(tracks)
      .values({
        id: input.id,
        title: input.title,
        artist: input.artist,
        description: input.description,
        status: input.status,
        duration: input.duration,
        audioKey: input.audioKey,
        audioUrl: input.audioUrl,
        choreographyKey: input.choreographyKey,
        choreographyUrl: input.choreographyUrl,
        framesCount: input.framesCount,
        keyPosesCount: input.keyPosesCount,
        createdBy: session.user.id,
      })
      .returning();

    return Response.json({ track: created }, { status: 201 });
  } catch (error) {
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : null;
    console.error("Failed to create track:", error);
    return Response.json(
      {
        error:
          cause ??
          (error instanceof Error ? error.message : "Failed to save track"),
      },
      { status: 500 },
    );
  }
}
