import { z } from "zod";
import { trackStatusEnum } from "@/db/schema";

export const trackIdSchema = z.uuid();

const trackMetadataFields = {
  title: z.string().trim().min(1, "Title is required").max(160),
  artist: z.string().trim().min(1, "Artist is required").max(160),
  description: z.string().trim().min(1, "Description is required").max(2000),
  status: z.enum(trackStatusEnum.enumValues),
};

export const publishTrackSchema = z.object(trackMetadataFields);

export const createTrackSchema = z.object({
  id: trackIdSchema,
  ...trackMetadataFields,
  duration: z.number().positive("Duration must be greater than zero"),
  audioKey: z.string().trim().min(1),
  audioUrl: z.url(),
  choreographyKey: z.string().trim().min(1),
  choreographyUrl: z.url(),
  framesCount: z.number().int().nonnegative(),
  keyPosesCount: z.number().int().nonnegative(),
});

export const presignTrackUploadSchema = z.object({
  audioFileName: z.string().trim().min(1).max(255),
  audioContentType: z.string().trim().min(1).max(120),
});

export const presignTrackAssetSchema = z.object({
  key: z.string().trim().min(1),
  uploadUrl: z.url(),
  publicUrl: z.url(),
});

export const presignTrackUploadResponseSchema = z.object({
  trackId: trackIdSchema,
  audio: presignTrackAssetSchema,
  choreography: presignTrackAssetSchema,
});

export const publishedTrackSchema = z.object({
  id: trackIdSchema,
  title: z.string(),
  artist: z.string(),
  description: z.string(),
  duration: z.number(),
  keyPosesCount: z.number().int().nonnegative(),
  audioUrl: z.url(),
  choreographyUrl: z.url(),
});

export const BROWSE_TRACKS_PAGE_SIZE = 12;

const positiveIntQueryParamSchema = z.preprocess((value) => {
  if (value === undefined) return 1;
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^[1-9]\d*$/.test(trimmed)) return Number.NaN;
    return Number(trimmed);
  }
  return Number.NaN;
}, z.number().int().positive().max(Number.MAX_SAFE_INTEGER));

export const browseTrackSchema = publishedTrackSchema.extend({
  creatorName: z.string().nullable(),
});

export const browseTracksQuerySchema = z.object({
  page: positiveIntQueryParamSchema,
  q: z.string().trim().default(""),
});

const paginatedTracksResponseFields = {
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  overallTotal: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
};

export const browseTracksResponseSchema = z.object({
  tracks: z.array(browseTrackSchema),
  ...paginatedTracksResponseFields,
  pageSize: z.literal(BROWSE_TRACKS_PAGE_SIZE),
});

export const studioTrackSchema = publishedTrackSchema.extend({
  status: z.enum(trackStatusEnum.enumValues),
});

export const adminTrackCreatorSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  email: z.string().nullable(),
});

export const adminTrackSchema = studioTrackSchema.extend({
  createdBy: z.string(),
  createdAt: z.string(),
  creator: adminTrackCreatorSchema,
});

export const ADMIN_TRACKS_PAGE_SIZE = 12;

export const adminTrackStatusFilterSchema = z.enum([
  "all",
  ...trackStatusEnum.enumValues,
]);

export const adminTracksQuerySchema = z.object({
  page: positiveIntQueryParamSchema,
  status: adminTrackStatusFilterSchema.default("all"),
  q: z.string().trim().default(""),
});

export const adminTracksResponseSchema = z.object({
  tracks: z.array(adminTrackSchema),
  ...paginatedTracksResponseFields,
});

export const updateTrackStatusSchema = z.object({
  status: z.enum(trackStatusEnum.enumValues),
});

export const trackQuotaSchema = z.object({
  count: z.number().int().nonnegative(),
  limit: z.number().int().positive().nullable(),
  canCreate: z.boolean(),
});

export const studioTracksResponseSchema = z.object({
  tracks: z.array(studioTrackSchema),
  quota: trackQuotaSchema,
});

export type PublishTrackInput = z.infer<typeof publishTrackSchema>;
export type CreateTrackInput = z.infer<typeof createTrackSchema>;
export type PresignTrackUploadInput = z.infer<typeof presignTrackUploadSchema>;
export type PresignTrackUploadResponse = z.infer<
  typeof presignTrackUploadResponseSchema
>;
export type PublishedTrack = z.infer<typeof publishedTrackSchema>;
export type BrowseTrack = z.infer<typeof browseTrackSchema>;
export type BrowseTracksQuery = z.infer<typeof browseTracksQuerySchema>;
export type BrowseTracksResponse = z.infer<typeof browseTracksResponseSchema>;
export type StudioTrack = z.infer<typeof studioTrackSchema>;
export type AdminTrackCreator = z.infer<typeof adminTrackCreatorSchema>;
export type AdminTrack = z.infer<typeof adminTrackSchema>;
export type AdminTrackStatusFilter = z.infer<
  typeof adminTrackStatusFilterSchema
>;
export type AdminTracksQuery = z.infer<typeof adminTracksQuerySchema>;
export type AdminTracksResponse = z.infer<typeof adminTracksResponseSchema>;
export type UpdateTrackStatusInput = z.infer<typeof updateTrackStatusSchema>;
export type TrackQuota = z.infer<typeof trackQuotaSchema>;
export type StudioTracksResponse = z.infer<typeof studioTracksResponseSchema>;
