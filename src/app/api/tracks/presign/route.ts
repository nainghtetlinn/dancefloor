import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { storage } from "@/lib/storage";
import {
  CREATOR_TRACK_LIMIT,
  isAdminUser,
  TRACK_LIMIT_REACHED_MESSAGE,
} from "@/lib/track-quota";
import { presignTrackUploadSchema } from "@/schemas/track";

function sanitizeAudioExtension(fileName: string): string {
  const match = fileName.toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  if (!match) return "mp3";
  return match[1];
}

export async function POST(request: Request) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = presignTrackUploadSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        {
          error: "Invalid presign payload",
          details: z.flattenError(parsed.error).fieldErrors,
        },
        { status: 400 },
      );
    }

    const { audioFileName, audioContentType } = parsed.data;
    if (!audioContentType.startsWith("audio/")) {
      return Response.json(
        { error: "Audio content type must be an audio/* MIME type" },
        { status: 400 },
      );
    }

    if (!isAdminUser(session.user)) {
      const [row] = await db
        .select({ count: count() })
        .from(tracks)
        .where(eq(tracks.createdBy, session.user.id));

      if ((row?.count ?? 0) >= CREATOR_TRACK_LIMIT) {
        return Response.json(
          { error: TRACK_LIMIT_REACHED_MESSAGE },
          { status: 403 },
        );
      }
    }

    const trackId = crypto.randomUUID();
    const ext = sanitizeAudioExtension(audioFileName);
    const audioKey = `tracks/${trackId}/audio.${ext}`;
    const choreographyKey = `tracks/${trackId}/choreography.json`;

    const [audioPresign, choreographyPresign] = await Promise.all([
      storage.createPresignedPutUrl({
        key: audioKey,
        contentType: audioContentType,
      }),
      storage.createPresignedPutUrl({
        key: choreographyKey,
        contentType: "application/json",
      }),
    ]);

    return Response.json({
      trackId,
      audio: {
        key: audioKey,
        uploadUrl: audioPresign.uploadUrl,
        publicUrl: audioPresign.publicUrl,
      },
      choreography: {
        key: choreographyKey,
        uploadUrl: choreographyPresign.uploadUrl,
        publicUrl: choreographyPresign.publicUrl,
      },
    });
  } catch (error) {
    console.error("Failed to generate presigned upload URLs:", error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to prepare storage upload",
      },
      { status: 500 },
    );
  }
}
