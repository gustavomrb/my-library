import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  AbandonmentReason,
  BookFormat,
  CoverSource,
  OwnershipStatus,
  ReadingStatus,
} from '../../../shared/books.js';
import type { MetadataProvider } from '../../../shared/metadata-providers.js';
import { series } from './series.js';

export const books = pgTable(
  'books',
  {
    id: uuid('id').primaryKey(),
    title: text('title').notNull(),
    authors: text('authors').array().notNull(),
    isbn: text('isbn'),
    language: text('language'),
    publisher: text('publisher'),
    publishedYear: smallint('published_year'),
    totalPages: integer('total_pages'),
    synopsis: text('synopsis'),
    formats: text('formats')
      .array()
      .$type<BookFormat[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    genres: text('genres')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    seriesId: uuid('series_id').references(() => series.id, { onDelete: 'set null' }),
    seriesVolume: numeric('series_volume', { precision: 6, scale: 2 }),
    coverUrl: text('cover_url'),
    coverSource: text('cover_source').$type<CoverSource>().notNull().default('typographic'),
    externalRating: numeric('external_rating', { precision: 3, scale: 2 }),
    externalRatingsCount: integer('external_ratings_count'),
    externalRatingSource: text('external_rating_source').$type<MetadataProvider>(),
    ownershipStatus: text('ownership_status')
      .$type<OwnershipStatus>()
      .notNull()
      .default('no_acervo'),
    readingStatus: text('reading_status')
      .$type<ReadingStatus>()
      .notNull()
      .default('nao_iniciado'),
    currentPage: integer('current_page'),
    progressPercent: smallint('progress_percent').notNull().default(0),
    startedAt: date('started_at', { mode: 'string' }),
    finishedAt: date('finished_at', { mode: 'string' }),
    ratingHalfStars: smallint('rating_half_stars'),
    impressionText: text('impression_text'),
    isFavorite: boolean('is_favorite').notNull().default(false),
    abandonmentReason: text('abandonment_reason').$type<AbandonmentReason>(),
    abandonmentNote: text('abandonment_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('books_isbn_idx').on(table.isbn),
    index('books_series_id_idx').on(table.seriesId),
    check(
      'books_progress_percent_check',
      sql`${table.progressPercent} >= 0 AND ${table.progressPercent} <= 100`,
    ),
    check(
      'books_rating_half_stars_check',
      sql`${table.ratingHalfStars} IS NULL OR (${table.ratingHalfStars} >= 1 AND ${table.ratingHalfStars} <= 10)`,
    ),
  ],
);

export type BookRow = typeof books.$inferSelect;
export type NewBookRow = typeof books.$inferInsert;
