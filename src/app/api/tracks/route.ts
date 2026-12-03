import { and, count, desc, eq, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { pgSchema, text } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import {
  CREATOR_TRACK_LIMIT,
  isAdminUser,
  TRACK_LIMIT_REACHED_MESSAGE,
} from "@/lib/track-quota";
import {
  BROWSE_TRACKS_PAGE_SIZE,
  type BrowseTrack,
  type BrowseTracksResponse,
  browseTracksQuerySchema,
  createTrackSchema,
} from "@/schemas/track";

// Read-only table reference for Neon Auth's Postgres user table (per ADR-0001).
const neonAuthSchema = pgSchema("neon_auth");
const neonAuthUser = neonAuthSchema.table("user", {
  id: text("id").primaryKey(),
  name: text("name"),
});

function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const parsedQuery = browseTracksQuerySchema.safeParse({
      page: url.searchParams.get("page") ?? undefined,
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

    const { page, q } = parsedQuery.data;
    const publishedCondition = eq(tracks.status, "published");
    const pattern = q.length > 0 ? `%${escapeLikePattern(q)}%` : null;
    const searchCondition = pattern
      ? or(ilike(tracks.title, pattern), ilike(tracks.artist, pattern))
      : undefined;
    const whereClause = searchCondition
      ? and(publishedCondition, searchCondition)
      : publishedCondition;
    const offset = (page - 1) * BROWSE_TRACKS_PAGE_SIZE;

    const [rows, filteredCountRows, overallCountRows] = await Promise.all([
      db
        .select({
          id: tracks.id,
          title: tracks.title,
          artist: tracks.artist,
          description: tracks.description,
          duration: tracks.duration,
          keyPosesCount: tracks.keyPosesCount,
          audioUrl: tracks.audioUrl,
          choreographyUrl: tracks.choreographyUrl,
          createdBy: tracks.createdBy,
        })
        .from(tracks)
        .where(whereClause)
        .orderBy(desc(tracks.createdAt), desc(tracks.id))
        .limit(BROWSE_TRACKS_PAGE_SIZE)
        .offset(offset),
      db.select({ count: count() }).from(tracks).where(whereClause),
      searchCondition
        ? db.select({ count: count() }).from(tracks).where(publishedCondition)
        : Promise.resolve(null),
    ]);

    const total = Number(filteredCountRows[0]?.count ?? 0);
    const overallTotal = overallCountRows
      ? Number(overallCountRows[0]?.count ?? 0)
      : total;
    const totalPages = Math.ceil(total / BROWSE_TRACKS_PAGE_SIZE);

    const creatorNames = new Map<string, string | null>();
    if (rows.length > 0) {
      const creatorIds = [...new Set(rows.map((row) => row.createdBy))];
      try {
        const users = await db
          .select({
            id: neonAuthUser.id,
            name: neonAuthUser.name,
          })
          .from(neonAuthUser)
          .where(inArray(neonAuthUser.id, creatorIds));

        for (const user of users) {
          creatorNames.set(user.id, user.name?.trim() || null);
        }
      } catch (error) {
        console.warn("Failed to resolve Creator names from neon_auth:", error);
      }
    }

    const publishedTracks: BrowseTrack[] = rows.map((row) => ({
      id: row.id,
      title: row.title,
      artist: row.artist,
      description: row.description,
      duration: row.duration,
      keyPosesCount: row.keyPosesCount,
      audioUrl: row.audioUrl,
      choreographyUrl: row.choreographyUrl,
      creatorName: creatorNames.get(row.createdBy) ?? null,
    }));

    const payload: BrowseTracksResponse = {
      tracks: publishedTracks,
      page,
      pageSize: BROWSE_TRACKS_PAGE_SIZE,
      total,
      overallTotal,
      totalPages,
    };

    return Response.json(payload, { status: 200 });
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
