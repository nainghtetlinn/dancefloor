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

export const createTrackSchema = z
  .object({
    id: trackIdSchema,
    ...trackMetadataFields,
    duration: z.number().positive("Duration must be greater than zero"),
    videoKey: z.string().trim().min(1).nullish(),
    videoUrl: z.url().nullish(),
    audioKey: z.string().trim().min(1).nullish(),
    audioUrl: z.url().nullish(),
    choreographyKey: z.string().trim().min(1),
    choreographyUrl: z.url(),
    framesCount: z.number().int().nonnegative().nullish(),
    keyPosesCount: z.number().int().nonnegative(),
  })
  .superRefine((data, ctx) => {
    const mediaPairs = [
      ["videoKey", "videoUrl"],
      ["audioKey", "audioUrl"],
    ] as const;

    for (const [keyField, urlField] of mediaPairs) {
      const hasKey = Boolean(data[keyField]);
      const hasUrl = Boolean(data[urlField]);
      if (hasKey !== hasUrl) {
        ctx.addIssue({
          code: "custom",
          path: [hasKey ? urlField : keyField],
          message: `${keyField} and ${urlField} must be provided together`,
        });
      }
    }

    const hasVideo = Boolean(data.videoKey && data.videoUrl);
    const hasAudio = Boolean(data.audioKey && data.audioUrl);
    if (!hasVideo && !hasAudio) {
      ctx.addIssue({
        code: "custom",
        path: ["videoUrl"],
        message: "Either video or audio media fields are required",
      });
    }
  });

export const presignVideoUploadSchema = z.object({
  videoFileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((name) => /\.mp4$/i.test(name), "Video file must be an .mp4"),
  videoContentType: z
    .string()
    .trim()
    .transform((value) => value.toLowerCase())
    .pipe(z.literal("video/mp4")),
});

export const presignAudioUploadSchema = z.object({
  audioFileName: z.string().trim().min(1).max(255),
  audioContentType: z.string().trim().min(1).max(120),
});

export const presignTrackUploadSchema = z.union([
  presignVideoUploadSchema,
  presignAudioUploadSchema,
]);

export const presignTrackAssetSchema = z.object({
  key: z.string().trim().min(1),
  uploadUrl: z.url(),
  publicUrl: z.url(),
});

export const presignTrackUploadResponseSchema = z.object({
  trackId: trackIdSchema,
  video: presignTrackAssetSchema.optional(),
  audio: presignTrackAssetSchema.optional(),
  choreography: presignTrackAssetSchema,
});

export const publishedTrackSchema = z.object({
  id: trackIdSchema,
  title: z.string(),
  artist: z.string(),
  description: z.string(),
  duration: z.number(),
  keyPosesCount: z.number().int().nonnegative(),
  videoUrl: z.url().nullable(),
  audioUrl: z.url().nullable(),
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

export const browseTrackSchema = publishedTrackSchema;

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

export const updateTrackStatusSchema = z.object({
  status: z.enum(trackStatusEnum.enumValues),
});

export const studioTracksResponseSchema = z.object({
  tracks: z.array(studioTrackSchema),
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
export type UpdateTrackStatusInput = z.infer<typeof updateTrackStatusSchema>;
export type StudioTracksResponse = z.infer<typeof studioTracksResponseSchema>;
