import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { MetadataProvider } from '../../../shared/metadata-providers.js';

export const series = pgTable(
  'series',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('series_normalized_name_unique').on(table.normalizedName)],
);

export const seriesKnownVolumes = pgTable(
  'series_known_volumes',
  {
    id: uuid('id').primaryKey(),
    seriesId: uuid('series_id')
      .notNull()
      .references(() => series.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    authors: text('authors')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    volumeNumber: numeric('volume_number', { precision: 6, scale: 2 }),
    isbn: text('isbn'),
    coverUrl: text('cover_url'),
    externalRating: numeric('external_rating', { precision: 3, scale: 2 }),
    externalRatingsCount: integer('external_ratings_count'),
    externalRatingSource: text('external_rating_source').$type<MetadataProvider>(),
    externalProvider: text('external_provider').$type<MetadataProvider>(),
    externalWorkId: text('external_work_id'),
    dismissed: boolean('dismissed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('series_known_volumes_series_id_idx').on(table.seriesId)],
);

export type SeriesRow = typeof series.$inferSelect;
export type NewSeriesRow = typeof series.$inferInsert;
export type SeriesKnownVolumeRow = typeof seriesKnownVolumes.$inferSelect;
export type NewSeriesKnownVolumeRow = typeof seriesKnownVolumes.$inferInsert;
