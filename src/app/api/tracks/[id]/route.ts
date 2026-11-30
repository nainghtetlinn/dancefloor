import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { storage } from "@/lib/storage";
import { isAdminUser } from "@/lib/track-quota";
import { trackIdSchema, updateTrackStatusSchema } from "@/schemas/track";

function canManageTrack(
  createdBy: string,
  user: { id: string; role?: string | null },
): boolean {
  return createdBy === user.id || isAdminUser(user);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const parsedId = trackIdSchema.safeParse(id);
    if (!parsedId.success) {
      return Response.json({ error: "Invalid track ID" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsedBody = updateTrackStatusSchema.safeParse(body);
    if (!parsedBody.success) {
      return Response.json(
        {
          error: "Invalid track status payload",
          details: z.flattenError(parsedBody.error).fieldErrors,
        },
        { status: 400 },
      );
    }

    const [existing] = await db
      .select({
        id: tracks.id,
        createdBy: tracks.createdBy,
      })
      .from(tracks)
      .where(eq(tracks.id, parsedId.data))
      .limit(1);

    if (!existing) {
      return Response.json({ error: "Track not found" }, { status: 404 });
    }

    if (!canManageTrack(existing.createdBy, session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    const [updated] = await db
      .update(tracks)
      .set({ status: parsedBody.data.status })
      .where(eq(tracks.id, parsedId.data))
      .returning({
        id: tracks.id,
        title: tracks.title,
        artist: tracks.artist,
        description: tracks.description,
        status: tracks.status,
        duration: tracks.duration,
        keyPosesCount: tracks.keyPosesCount,
        audioUrl: tracks.audioUrl,
        choreographyUrl: tracks.choreographyUrl,
      });

    if (!updated) {
      return Response.json({ error: "Track not found" }, { status: 404 });
    }

    return Response.json({ track: updated }, { status: 200 });
  } catch (error) {
    console.error("Failed to update track status:", error);
    return Response.json(
      { error: "Failed to update track status" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const parsedId = trackIdSchema.safeParse(id);
    if (!parsedId.success) {
      return Response.json({ error: "Invalid track ID" }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: tracks.id,
        createdBy: tracks.createdBy,
        audioKey: tracks.audioKey,
        choreographyKey: tracks.choreographyKey,
      })
      .from(tracks)
      .where(eq(tracks.id, parsedId.data))
      .limit(1);

    if (!existing) {
      return Response.json({ error: "Track not found" }, { status: 404 });
    }

    if (!canManageTrack(existing.createdBy, session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    await storage.deleteTrackObjects({
      audioKey: existing.audioKey,
      choreographyKey: existing.choreographyKey,
    });

    const [deleted] = await db
      .delete(tracks)
      .where(eq(tracks.id, parsedId.data))
      .returning({ id: tracks.id });

    if (!deleted) {
      return Response.json({ error: "Track not found" }, { status: 404 });
    }

    return Response.json({ deletedId: deleted.id }, { status: 200 });
  } catch (error) {
    console.error("Failed to delete track:", error);
    return Response.json({ error: "Failed to delete track" }, { status: 500 });
  }
}
