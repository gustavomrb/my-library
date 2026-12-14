import { index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { books } from './books.js';

export const shelves = pgTable(
  'shelves',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('shelves_normalized_name_unique').on(table.normalizedName)],
);

export const bookShelves = pgTable(
  'book_shelves',
  {
    bookId: uuid('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    shelfId: uuid('shelf_id')
      .notNull()
      .references(() => shelves.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.bookId, table.shelfId] }),
    index('book_shelves_shelf_id_idx').on(table.shelfId),
  ],
);

export type ShelfRow = typeof shelves.$inferSelect;
export type NewShelfRow = typeof shelves.$inferInsert;
export type BookShelfRow = typeof bookShelves.$inferSelect;
export type NewBookShelfRow = typeof bookShelves.$inferInsert;
