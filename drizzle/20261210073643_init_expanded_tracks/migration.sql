CREATE TYPE "track_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"title" text NOT NULL,
	"artist" text NOT NULL,
	"description" text NOT NULL,
	"status" "track_status" DEFAULT 'draft'::"track_status" NOT NULL,
	"duration" double precision NOT NULL,
	"video_key" text,
	"video_url" text,
	"audio_key" text,
	"audio_url" text,
	"choreography_key" text NOT NULL,
	"choreography_url" text NOT NULL,
	"frames_count" integer,
	"key_poses_count" integer NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
