import {
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const trackStatusEnum = pgEnum("track_status", ["draft", "published"]);

export const tracks = pgTable("tracks", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  artist: text("artist").notNull(),
  description: text("description").notNull(),
  status: trackStatusEnum("status").notNull().default("draft"),
  duration: doublePrecision("duration").notNull(),
  videoKey: text("video_key"),
  videoUrl: text("video_url"),
  audioKey: text("audio_key"),
  audioUrl: text("audio_url"),
  choreographyKey: text("choreography_key").notNull(),
  choreographyUrl: text("choreography_url").notNull(),
  framesCount: integer("frames_count"),
  keyPosesCount: integer("key_poses_count").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type Track = typeof tracks.$inferSelect;
export type NewTrack = typeof tracks.$inferInsert;
export type TrackStatus = (typeof trackStatusEnum.enumValues)[number];
