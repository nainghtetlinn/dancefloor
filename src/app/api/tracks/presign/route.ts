import { z } from "zod";
import { isAdminUser } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import { storage } from "@/lib/storage";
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
    if (!isAdminUser(session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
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

    const data = parsed.data;
    if (
      !("videoFileName" in data) &&
      !data.audioContentType.startsWith("audio/")
    ) {
      return Response.json(
        { error: "Audio content type must be an audio/* MIME type" },
        { status: 400 },
      );
    }

    const trackId = crypto.randomUUID();
    const isVideo = "videoFileName" in data;
    const mediaField = isVideo ? "video" : "audio";
    const mediaKey = isVideo
      ? `tracks/${trackId}/video.mp4`
      : `tracks/${trackId}/audio.${sanitizeAudioExtension(data.audioFileName)}`;
    const mediaContentType = isVideo
      ? data.videoContentType
      : data.audioContentType;
    const choreographyKey = `tracks/${trackId}/choreography.json`;

    const [mediaPresign, choreographyPresign] = await Promise.all([
      storage.createPresignedPutUrl({
        key: mediaKey,
        contentType: mediaContentType,
      }),
      storage.createPresignedPutUrl({
        key: choreographyKey,
        contentType: "application/json",
      }),
    ]);

    return Response.json({
      trackId,
      [mediaField]: {
        key: mediaKey,
        uploadUrl: mediaPresign.uploadUrl,
        publicUrl: mediaPresign.publicUrl,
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
