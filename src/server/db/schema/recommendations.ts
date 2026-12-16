import { integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { RecommendationsPayload } from '../../../shared/recommendations.js';

export const recommendationsCache = pgTable('recommendations_cache', {
  id: uuid('id').primaryKey(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb('payload').$type<RecommendationsPayload>().notNull(),
  librarySnapshotCount: integer('library_snapshot_count').notNull().default(0),
});

export const dismissedRecommendations = pgTable('dismissed_recommendations', {
  id: uuid('id').primaryKey(),
  normalizedKey: text('normalized_key').notNull().unique(),
  title: text('title').notNull(),
  authors: text('authors').array().notNull(),
  isbn: text('isbn'),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }).notNull().defaultNow(),
});

export type RecommendationsCacheRow = typeof recommendationsCache.$inferSelect;
export type NewRecommendationsCacheRow = typeof recommendationsCache.$inferInsert;

export type DismissedRecommendationRow = typeof dismissedRecommendations.$inferSelect;
export type NewDismissedRecommendationRow = typeof dismissedRecommendations.$inferInsert;
