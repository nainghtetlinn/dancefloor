import { z } from "zod";
import { isAdminUser } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import { storage } from "@/lib/storage";
import { presignTrackUploadSchema } from "@/schemas/track";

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
    const trackId = crypto.randomUUID();
    const videoKey = `tracks/${trackId}/video.mp4`;
    const choreographyKey = `tracks/${trackId}/choreography.json`;

    const [videoPresign, choreographyPresign] = await Promise.all([
      storage.createPresignedPutUrl({
        key: videoKey,
        contentType: data.videoContentType,
      }),
      storage.createPresignedPutUrl({
        key: choreographyKey,
        contentType: "application/json",
      }),
    ]);

    return Response.json({
      trackId,
      video: {
        key: videoKey,
        uploadUrl: videoPresign.uploadUrl,
        publicUrl: videoPresign.publicUrl,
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
