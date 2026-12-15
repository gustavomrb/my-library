import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { NoteType } from '../../../shared/notes.js';
import { books } from './books.js';

export const notes = pgTable(
  'notes',
  {
    id: uuid('id').primaryKey(),
    bookId: uuid('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    type: text('type').$type<NoteType>().notNull().default('pensamento'),
    content: text('content').notNull(),
    progressRefPage: integer('progress_ref_page'),
    progressRefPercent: smallint('progress_ref_percent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('notes_book_id_created_at_idx').on(table.bookId, table.createdAt),
    check('notes_type_check', sql`${table.type} IN ('pensamento', 'citacao')`),
    check(
      'notes_progress_ref_page_check',
      sql`${table.progressRefPage} IS NULL OR ${table.progressRefPage} >= 0`,
    ),
    check(
      'notes_progress_ref_percent_check',
      sql`${table.progressRefPercent} IS NULL OR (${table.progressRefPercent} >= 0 AND ${table.progressRefPercent} <= 100)`,
    ),
  ],
);

export type NoteRow = typeof notes.$inferSelect;
export type NewNoteRow = typeof notes.$inferInsert;
