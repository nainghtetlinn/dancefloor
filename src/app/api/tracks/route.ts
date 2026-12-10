import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { isAdminUser } from "@/lib/auth/admin";
import { auth } from "@/lib/auth/server";
import {
  BROWSE_TRACKS_PAGE_SIZE,
  type BrowseTrack,
  type BrowseTracksResponse,
  browseTracksQuerySchema,
  createTrackSchema,
} from "@/schemas/track";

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

    const [publishedTracks, filteredCountRows, overallCountRows] =
      await Promise.all([
        db
          .select({
            id: tracks.id,
            title: tracks.title,
            artist: tracks.artist,
            description: tracks.description,
            duration: tracks.duration,
            keyPosesCount: tracks.keyPosesCount,
            videoUrl: tracks.videoUrl,
            audioUrl: tracks.audioUrl,
            choreographyUrl: tracks.choreographyUrl,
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

    const payload: BrowseTracksResponse = {
      tracks: publishedTracks satisfies BrowseTrack[],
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
    if (!isAdminUser(session.user)) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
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
      videoKey: input.videoKey ?? null,
      videoUrl: input.videoUrl ?? null,
      audioKey: input.audioKey ?? null,
      audioUrl: input.audioUrl ?? null,
      choreographyKey: input.choreographyKey,
      choreographyUrl: input.choreographyUrl,
      framesCount: input.framesCount ?? null,
      keyPosesCount: input.keyPosesCount,
      createdBy: session.user.id,
    };

    const [created] = await db.insert(tracks).values(values).returning();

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
