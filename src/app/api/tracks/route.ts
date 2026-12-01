import { desc, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import {
  CREATOR_TRACK_LIMIT,
  isAdminUser,
  TRACK_LIMIT_REACHED_MESSAGE,
} from "@/lib/track-quota";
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
    const values = {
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
    };

    const [created] = isAdminUser(session.user)
      ? await db.insert(tracks).values(values).returning()
      : await db
          .insert(tracks)
          .select((qb) =>
            qb
              .select({
                id: sql<string>`${values.id}::uuid`.as("id"),
                title: sql<string>`${values.title}`.as("title"),
                artist: sql<string>`${values.artist}`.as("artist"),
                description: sql<string>`${values.description}`.as(
                  "description",
                ),
                status: sql<
                  typeof values.status
                >`${values.status}::track_status`.as("status"),
                duration: sql<number>`${values.duration}::double precision`.as(
                  "duration",
                ),
                audioKey: sql<string>`${values.audioKey}`.as("audio_key"),
                audioUrl: sql<string>`${values.audioUrl}`.as("audio_url"),
                choreographyKey: sql<string>`${values.choreographyKey}`.as(
                  "choreography_key",
                ),
                choreographyUrl: sql<string>`${values.choreographyUrl}`.as(
                  "choreography_url",
                ),
                framesCount: sql<number>`${values.framesCount}::integer`.as(
                  "frames_count",
                ),
                keyPosesCount: sql<number>`${values.keyPosesCount}::integer`.as(
                  "key_poses_count",
                ),
                createdBy: sql<string>`${values.createdBy}`.as("created_by"),
              })
              .from(
                sql`(SELECT pg_advisory_xact_lock(hashtext(${session.user.id}))) AS _quota_lock`,
              )
              .where(
                lt(
                  sql<number>`(SELECT count(*) FROM ${tracks} WHERE ${eq(tracks.createdBy, session.user.id)})`,
                  CREATOR_TRACK_LIMIT,
                ),
              ),
          )
          .returning();

    if (!created) {
      return Response.json(
        { error: TRACK_LIMIT_REACHED_MESSAGE },
        { status: 403 },
      );
    }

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
