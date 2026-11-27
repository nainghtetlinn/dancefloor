import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { createGetTracksHandler } from "@/lib/tracks";

export const GET = createGetTracksHandler(async () => {
  return db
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
    .where(eq(tracks.status, "published"))
    .orderBy(desc(tracks.createdAt), desc(tracks.id));
});

const createTrackSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "Title is required").max(160),
  artist: z.string().trim().min(1, "Artist is required").max(160),
  description: z.string().trim().min(1, "Description is required").max(2000),
  status: z.enum(["draft", "published"]),
  duration: z.number().positive("Duration must be greater than zero"),
  audioKey: z.string().trim().min(1),
  audioUrl: z.string().url(),
  choreographyKey: z.string().trim().min(1),
  choreographyUrl: z.string().url(),
  framesCount: z.number().int().nonnegative(),
  keyPosesCount: z.number().int().nonnegative(),
});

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
          details: parsed.error.flatten().fieldErrors,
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
