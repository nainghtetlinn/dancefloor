import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { isAdminUser } from "@/lib/track-quota";
import {
  ADMIN_TRACKS_PAGE_SIZE,
  type AdminTrack,
  type AdminTrackCreator,
  type AdminTracksResponse,
  adminTracksQuerySchema,
} from "@/schemas/track";

const USER_PAGE_SIZE = 100;

type AdminUsersClient = {
  listUsers: (args?: {
    query?: { limit?: number; offset?: number };
  }) => Promise<{
    data: {
      users: Array<{
        id: string;
        name?: string | null;
        email?: string | null;
      }>;
      total: number;
    } | null;
    error: { message: string } | null;
  }>;
};

function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}

export async function GET(request: Request) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isAdminUser(session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    const url = new URL(request.url);
    const parsedQuery = adminTracksQuerySchema.safeParse({
      page: url.searchParams.get("page") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
    });

    if (!parsedQuery.success) {
      return Response.json(
        {
          error: "Invalid query parameters",
          details: z.flattenError(parsedQuery.error).fieldErrors,
        },
        { status: 400 },
      );
    }

    const { page, status, q } = parsedQuery.data;
    const conditions: SQL[] = [];
    if (status !== "all") {
      conditions.push(eq(tracks.status, status));
    }
    if (q.length > 0) {
      const pattern = `%${escapeLikePattern(q)}%`;
      const searchCondition = or(
        ilike(tracks.title, pattern),
        ilike(tracks.description, pattern),
        ilike(tracks.artist, pattern),
      );
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (page - 1) * ADMIN_TRACKS_PAGE_SIZE;

    const [rows, filteredCountRows, overallCountRows] = await Promise.all([
      db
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
        .where(whereClause)
        .orderBy(desc(tracks.createdAt), desc(tracks.id))
        .limit(ADMIN_TRACKS_PAGE_SIZE)
        .offset(offset),
      db.select({ count: count() }).from(tracks).where(whereClause),
      whereClause
        ? db.select({ count: count() }).from(tracks)
        : Promise.resolve(null),
    ]);

    const total = Number(filteredCountRows[0]?.count ?? 0);
    const overallTotal = overallCountRows
      ? Number(overallCountRows[0]?.count ?? 0)
      : total;
    const totalPages = Math.ceil(total / ADMIN_TRACKS_PAGE_SIZE);

    const remainingCreatorIds = new Set(rows.map((row) => row.createdBy));
    const creatorDirectory = new Map<string, Omit<AdminTrackCreator, "id">>();

    if (remainingCreatorIds.size > 0) {
      try {
        const adminAuth = auth.admin as AdminUsersClient;
        let userOffset = 0;
        while (remainingCreatorIds.size > 0) {
          const result = await adminAuth.listUsers({
            query: { limit: USER_PAGE_SIZE, offset: userOffset },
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

          const { users, total: totalUsers } = result.data;
          for (const user of users) {
            if (!remainingCreatorIds.has(user.id)) {
              continue;
            }
            creatorDirectory.set(user.id, {
              name: user.name?.trim() || null,
              email: user.email?.trim() || null,
            });
            remainingCreatorIds.delete(user.id);
            if (remainingCreatorIds.size === 0) {
              break;
            }
          }

          userOffset += users.length;
          if (
            remainingCreatorIds.size === 0 ||
            users.length === 0 ||
            users.length < USER_PAGE_SIZE ||
            userOffset >= totalUsers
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

    const payload: AdminTracksResponse = {
      tracks: adminTracks,
      page,
      pageSize: ADMIN_TRACKS_PAGE_SIZE,
      total,
      overallTotal,
      totalPages,
    };

    return Response.json(payload, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch admin tracks:", error);
    return Response.json(
      { error: "Failed to load admin tracks" },
      { status: 500 },
    );
  }
}
