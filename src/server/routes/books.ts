import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  bookIdSchema,
  createBookSchema,
  updateBookSchema,
  type Book,
  type BookFormat,
  type BookResponse,
  type BootstrapResponse,
  type CoverSource,
  type DeleteBookResponse,
  type OwnershipStatus,
  type ReadingStatus,
} from '../../shared/books.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { books, type BookRow } from '../db/schema/index.js';

export function serializeBook(row: BookRow): Book {
  return {
    id: row.id,
    title: row.title,
    authors: row.authors,
    isbn: row.isbn,
    language: row.language,
    publisher: row.publisher,
    publishedYear: row.publishedYear,
    totalPages: row.totalPages,
    synopsis: row.synopsis,
    formats: row.formats as BookFormat[],
    genres: row.genres,
    coverUrl: row.coverUrl,
    coverSource: row.coverSource as CoverSource,
    externalRating: row.externalRating !== null ? Number(row.externalRating) : null,
    externalRatingsCount: row.externalRatingsCount,
    ownershipStatus: row.ownershipStatus as OwnershipStatus,
    readingStatus: row.readingStatus as ReadingStatus,
    currentPage: row.currentPage,
    progressPercent: row.progressPercent,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    ratingHalfStars: row.ratingHalfStars,
    impressionText: row.impressionText,
    isFavorite: row.isFavorite,
    abandonmentReason: row.abandonmentReason,
    abandonmentNote: row.abandonmentNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createBootstrapRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/', async (c) => {
    const rows = await db.select().from(books).orderBy(desc(books.createdAt));
    const payload: BootstrapResponse = {
      books: rows.map(serializeBook),
      syncedAt: new Date().toISOString(),
    };
    return c.json(payload);
  });

  return routes;
}

export function createBookRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.post('/', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = createBookSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados do Livro inválidos.' },
        400,
      );
    }

    const data = parsed.data;
    const id = data.id ?? crypto.randomUUID();
    const now = data.updatedAt ? new Date(data.updatedAt) : new Date();
    const coverUrl = data.coverUrl ?? null;
    const coverSource: CoverSource =
      data.coverSource ?? (coverUrl ? 'external' : 'typographic');

    const inserted = await db
      .insert(books)
      .values({
        id,
        title: data.title,
        authors: data.authors,
        ownershipStatus: data.ownershipStatus,
        readingStatus: data.readingStatus,
        formats: data.formats,
        genres: data.genres,
        isbn: data.isbn ?? null,
        language: data.language ?? null,
        publisher: data.publisher ?? null,
        publishedYear: data.publishedYear ?? null,
        totalPages: data.totalPages ?? null,
        synopsis: data.synopsis ?? null,
        coverUrl,
        coverSource,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: books.id })
      .returning();

    const createdRow = inserted[0];
    if (createdRow) {
      const payload: BookResponse = { book: serializeBook(createdRow) };
      return c.json(payload, 201);
    }

    const existingRows = await db.select().from(books).where(eq(books.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Não foi possível salvar o Livro.' }, 500);
    }

    const payload: BookResponse = { book: serializeBook(existing) };
    return c.json(payload, 200);
  });

  routes.get('/:id', async (c) => {
    const idResult = bookIdSchema.safeParse(c.req.param('id'));
    if (!idResult.success) {
      return c.json({ error: idResult.error.issues[0]?.message ?? 'ID inválido.' }, 400);
    }

    const rows = await db.select().from(books).where(eq(books.id, idResult.data)).limit(1);
    const row = rows[0];
    if (!row) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const payload: BookResponse = { book: serializeBook(row) };
    return c.json(payload);
  });

  routes.patch('/:id', async (c) => {
    const idResult = bookIdSchema.safeParse(c.req.param('id'));
    if (!idResult.success) {
      return c.json({ error: idResult.error.issues[0]?.message ?? 'ID inválido.' }, 400);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = updateBookSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados do Livro inválidos.' },
        400,
      );
    }

    const existingRows = await db
      .select()
      .from(books)
      .where(eq(books.id, idResult.data))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const data = parsed.data;
    const incomingUpdatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();

    // Política last-write-wins (LWW) para reconciliação futura de mutações offline
    if (data.updatedAt && incomingUpdatedAt.getTime() < existing.updatedAt.getTime()) {
      const payload: BookResponse = { book: serializeBook(existing) };
      return c.json(payload);
    }

    const updates: Partial<typeof books.$inferInsert> = {
      updatedAt: incomingUpdatedAt,
    };

    if (data.title !== undefined) updates.title = data.title;
    if (data.authors !== undefined) updates.authors = data.authors;
    if (data.ownershipStatus !== undefined) updates.ownershipStatus = data.ownershipStatus;
    if (data.readingStatus !== undefined) updates.readingStatus = data.readingStatus;
    if (data.formats !== undefined) updates.formats = data.formats;
    if (data.genres !== undefined) updates.genres = data.genres;
    if (data.isbn !== undefined) updates.isbn = data.isbn;
    if (data.language !== undefined) updates.language = data.language;
    if (data.publisher !== undefined) updates.publisher = data.publisher;
    if (data.publishedYear !== undefined) updates.publishedYear = data.publishedYear;
    if (data.totalPages !== undefined) updates.totalPages = data.totalPages;
    if (data.synopsis !== undefined) updates.synopsis = data.synopsis;
    if (data.coverUrl !== undefined) {
      updates.coverUrl = data.coverUrl;
      if (data.coverSource === undefined && data.coverUrl === null) {
        updates.coverSource = 'typographic';
      }
    }
    if (data.coverSource !== undefined) updates.coverSource = data.coverSource;

    const updatedRows = await db
      .update(books)
      .set(updates)
      .where(eq(books.id, idResult.data))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const payload: BookResponse = { book: serializeBook(updated) };
    return c.json(payload);
  });

  routes.delete('/:id', async (c) => {
    const idResult = bookIdSchema.safeParse(c.req.param('id'));
    if (!idResult.success) {
      return c.json({ error: idResult.error.issues[0]?.message ?? 'ID inválido.' }, 400);
    }

    const deleted = await db
      .delete(books)
      .where(eq(books.id, idResult.data))
      .returning({ id: books.id });

    const removed = deleted[0];
    if (!removed) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const payload: DeleteBookResponse = { deletedId: removed.id };
    return c.json(payload);
  });

  return routes;
}
