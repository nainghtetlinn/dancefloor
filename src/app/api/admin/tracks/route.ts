import { desc } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/track-quota";
import type { AdminTrack, AdminTrackCreator } from "@/schemas/track";

const USER_PAGE_SIZE = 100;

export async function GET() {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isAdminUser(session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    const rows = await db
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
        createdBy: tracks.createdBy,
        createdAt: tracks.createdAt,
      })
      .from(tracks)
      .orderBy(desc(tracks.createdAt), desc(tracks.id));

    const creatorDirectory = new Map<string, Omit<AdminTrackCreator, "id">>();
    if (rows.length > 0) {
      try {
        let offset = 0;
        while (true) {
          const result = await auth.admin.listUsers({
            query: { limit: USER_PAGE_SIZE, offset },
          });

          if (result.error || !result.data?.users) {
            if (result.error) {
              console.warn(
                "Failed to resolve Creator directory from auth:",
                result.error.message,
              );
            }
            break;
          }

          const { users, total } = result.data;
          for (const user of users) {
            creatorDirectory.set(user.id, {
              name: user.name?.trim() || null,
              email: user.email?.trim() || null,
            });
          }

          offset += users.length;
          if (
            users.length === 0 ||
            users.length < USER_PAGE_SIZE ||
            offset >= total
          ) {
            break;
          }
        }
      } catch (error) {
        console.warn("Failed to resolve Creator directory from auth:", error);
      }
    }

    const adminTracks: AdminTrack[] = rows.map((row) => {
      const creatorInfo = creatorDirectory.get(row.createdBy);
      return {
        id: row.id,
        title: row.title,
        artist: row.artist,
        description: row.description,
        status: row.status,
        duration: row.duration,
        keyPosesCount: row.keyPosesCount,
        audioUrl: row.audioUrl,
        choreographyUrl: row.choreographyUrl,
        createdBy: row.createdBy,
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
        creator: {
          id: row.createdBy,
          name: creatorInfo?.name ?? null,
          email: creatorInfo?.email ?? null,
        },
      };
    });

    return Response.json({ tracks: adminTracks }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch admin tracks:", error);
    return Response.json(
      { error: "Failed to load admin tracks" },
      { status: 500 },
    );
  }
}
