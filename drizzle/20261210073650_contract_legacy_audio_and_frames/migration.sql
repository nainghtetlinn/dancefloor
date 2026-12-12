DELETE FROM "tracks" WHERE "video_key" IS NULL OR "video_url" IS NULL;--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "audio_key";--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "audio_url";--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "frames_count";--> statement-breakpoint
ALTER TABLE "tracks" ALTER COLUMN "video_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ALTER COLUMN "video_url" SET NOT NULL;