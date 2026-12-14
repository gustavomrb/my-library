import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import {
  bookIdSchema,
  canFavoriteReadingStatus,
  canRateReadingStatus,
  createBookSchema,
  getLocalTodayIsoDate,
  normalizeProgressFromPage,
  normalizeProgressFromPercent,
  updateBookSchema,
  type Book,
  type BookResponse,
  type BootstrapResponse,
  type CoverSource,
  type DeleteBookResponse,
  type ReadingStatus,
} from '../../shared/books.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { bookShelves, books, shelves, type BookRow } from '../db/schema/index.js';
import { serializeBookShelf, serializeShelf } from './shelves.js';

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
    formats: row.formats,
    genres: row.genres,
    coverUrl: row.coverUrl,
    coverSource: row.coverSource,
    externalRating: row.externalRating !== null ? Number(row.externalRating) : null,
    externalRatingsCount: row.externalRatingsCount,
    ownershipStatus: row.ownershipStatus,
    readingStatus: row.readingStatus,
    currentPage: row.currentPage,
    progressPercent: row.progressPercent,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    ratingHalfStars: row.ratingHalfStars,
    impressionText: row.impressionText,
    isFavorite: row.isFavorite,
    abandonmentReason: row.abandonmentReason,
    abandonmentNote: row.abandonmentNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseBookIdParam(c: Context<{ Variables: AppVariables }>) {
  const result = bookIdSchema.safeParse(c.req.param('id'));
  if (!result.success) {
    return {
      ok: false as const,
      response: c.json({ error: result.error.issues[0]?.message ?? 'ID inválido.' }, 400),
    };
  }
  return { ok: true as const, id: result.data };
}

function validateStatusRestrictions(
  readingStatus: ReadingStatus,
  fields: {
    ratingHalfStars?: number | null;
    impressionText?: string | null;
    isFavorite?: boolean;
    abandonmentReason?: string | null;
    abandonmentNote?: string | null;
    currentPage?: number | null;
    progressPercent?: number;
  },
): string | null {
  if (!canRateReadingStatus(readingStatus)) {
    if (fields.ratingHalfStars !== undefined && fields.ratingHalfStars !== null) {
      return 'Avaliação só está disponível após iniciar a leitura do Livro.';
    }
    if (fields.impressionText !== undefined && fields.impressionText !== null) {
      return 'Impressão geral só está disponível após iniciar a leitura do Livro.';
    }
    if (
      (fields.progressPercent !== undefined && fields.progressPercent > 0) ||
      (fields.currentPage !== undefined && fields.currentPage !== null && fields.currentPage > 0)
    ) {
      return 'Não é possível registrar Progresso de leitura em um Livro com Estado Não iniciado.';
    }
  }
  if (!canFavoriteReadingStatus(readingStatus) && fields.isFavorite === true) {
    return 'Favorito só está disponível para Livros em Lendo, Pausado ou Lido.';
  }
  if (readingStatus !== 'abandonado') {
    if (fields.abandonmentReason !== undefined && fields.abandonmentReason !== null) {
      return 'Motivo de abandono só está disponível para Livros em Abandonado.';
    }
    if (fields.abandonmentNote !== undefined && fields.abandonmentNote !== null) {
      return 'Nota de abandono só está disponível para Livros em Abandonado.';
    }
  }
  return null;
}

type ExplicitProgressResult =
  | { ok: true; applied: false }
  | { ok: true; applied: true; currentPage: number | null; progressPercent?: number }
  | { ok: false; error: string };

function resolveExplicitProgress(
  input: { currentPage?: number | null; progressPercent?: number },
  totalPages: number | null,
): ExplicitProgressResult {
  if (input.currentPage !== undefined && input.currentPage !== null) {
    if (totalPages === null || totalPages <= 0) {
      return {
        ok: false,
        error: 'Informe o total de páginas para atualizar o Progresso de leitura por página atual.',
      };
    }
    const normalized = normalizeProgressFromPage(input.currentPage, totalPages);
    return {
      ok: true,
      applied: true,
      currentPage: normalized.currentPage,
      progressPercent: normalized.progressPercent,
    };
  }
  if (input.progressPercent !== undefined) {
    const normalized = normalizeProgressFromPercent(input.progressPercent, totalPages);
    return {
      ok: true,
      applied: true,
      currentPage: normalized.currentPage,
      progressPercent: normalized.progressPercent,
    };
  }
  if (input.currentPage === null) {
    return {
      ok: true,
      applied: true,
      currentPage: null,
      progressPercent: totalPages !== null && totalPages > 0 ? 0 : undefined,
    };
  }
  return { ok: true, applied: false };
}

export function createBootstrapRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/', async (c) => {
    const [bookRows, shelfRows, bookShelfRows] = await Promise.all([
      db.select().from(books).orderBy(desc(books.createdAt)),
      db.select().from(shelves).orderBy(asc(shelves.normalizedName)),
      db.select().from(bookShelves).orderBy(desc(bookShelves.addedAt)),
    ]);
    const payload: BootstrapResponse = {
      books: bookRows.map(serializeBook),
      shelves: shelfRows.map(serializeShelf),
      bookShelves: bookShelfRows.map(serializeBookShelf),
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
    const createRestrictionError = validateStatusRestrictions(data.readingStatus, data);
    if (createRestrictionError) {
      return c.json({ error: createRestrictionError }, 400);
    }

    const id = data.id ?? crypto.randomUUID();
    const now = data.updatedAt ? new Date(data.updatedAt) : new Date();

    if (data.shelfIds && data.shelfIds.length > 0) {
      const foundShelves = await db
        .select({ id: shelves.id })
        .from(shelves)
        .where(inArray(shelves.id, data.shelfIds));
      if (foundShelves.length !== data.shelfIds.length) {
        return c.json(
          { error: 'Uma ou mais Prateleiras informadas não foram encontradas.' },
          400,
        );
      }
    }
    const today = getLocalTodayIsoDate(now);
    const coverUrl = data.coverUrl ?? null;
    const coverSource: CoverSource =
      data.coverSource ?? (coverUrl ? 'external' : 'typographic');
    const totalPages = data.totalPages ?? null;

    let initialCurrentPage: number | null = null;
    let initialProgressPercent = 0;

    const createProgress = resolveExplicitProgress(data, totalPages);
    if (!createProgress.ok) {
      return c.json({ error: createProgress.error }, 400);
    }
    if (createProgress.applied) {
      initialCurrentPage = createProgress.currentPage;
      initialProgressPercent = createProgress.progressPercent ?? 0;
    } else if (data.readingStatus === 'lido') {
      initialProgressPercent = 100;
      initialCurrentPage = totalPages !== null && totalPages > 0 ? totalPages : null;
    }

    const initialStartedAt =
      data.startedAt !== undefined
        ? data.startedAt
        : data.readingStatus === 'lendo'
          ? today
          : null;
    const initialFinishedAt =
      data.finishedAt !== undefined
        ? data.finishedAt
        : data.readingStatus === 'lido'
          ? today
          : null;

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
        totalPages,
        synopsis: data.synopsis ?? null,
        coverUrl,
        coverSource,
        currentPage: initialCurrentPage,
        progressPercent: initialProgressPercent,
        startedAt: initialStartedAt,
        finishedAt: initialFinishedAt,
        ratingHalfStars: data.ratingHalfStars ?? null,
        impressionText: data.impressionText ?? null,
        isFavorite: data.isFavorite ?? false,
        abandonmentReason: data.abandonmentReason ?? null,
        abandonmentNote: data.abandonmentNote ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: books.id })
      .returning();

    const createdRow = inserted[0];
    if (createdRow) {
      if (data.shelfIds && data.shelfIds.length > 0) {
        await db
          .insert(bookShelves)
          .values(
            data.shelfIds.map((shelfId) => ({
              bookId: createdRow.id,
              shelfId,
              addedAt: now,
            })),
          )
          .onConflictDoNothing();
      }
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

  routes.patch('/:id', async (c) => {
    const idParam = parseBookIdParam(c);
    if (!idParam.ok) return idParam.response;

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
      .where(eq(books.id, idParam.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const data = parsed.data;
    const incomingUpdatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();

    if (data.updatedAt && incomingUpdatedAt.getTime() < existing.updatedAt.getTime()) {
      const payload: BookResponse = { book: serializeBook(existing) };
      return c.json(payload);
    }

    const effectiveReadingStatus = data.readingStatus ?? existing.readingStatus;
    const patchRestrictionError = validateStatusRestrictions(effectiveReadingStatus, data);
    if (patchRestrictionError) {
      return c.json({ error: patchRestrictionError }, 400);
    }

    if (data.shelfIds !== undefined && data.shelfIds.length > 0) {
      const foundShelves = await db
        .select({ id: shelves.id })
        .from(shelves)
        .where(inArray(shelves.id, data.shelfIds));
      if (foundShelves.length !== data.shelfIds.length) {
        return c.json(
          { error: 'Uma ou mais Prateleiras informadas não foram encontradas.' },
          400,
        );
      }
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
    if (data.startedAt !== undefined) updates.startedAt = data.startedAt;
    if (data.finishedAt !== undefined) updates.finishedAt = data.finishedAt;
    if (data.ratingHalfStars !== undefined) updates.ratingHalfStars = data.ratingHalfStars;
    if (data.impressionText !== undefined) updates.impressionText = data.impressionText;
    if (data.isFavorite !== undefined) updates.isFavorite = data.isFavorite;
    if (data.abandonmentReason !== undefined) updates.abandonmentReason = data.abandonmentReason;
    if (data.abandonmentNote !== undefined) updates.abandonmentNote = data.abandonmentNote;

    const effectiveTotalPages =
      data.totalPages !== undefined ? data.totalPages : existing.totalPages;
    const hasExplicitProgress =
      data.currentPage !== undefined || data.progressPercent !== undefined;
    const statusChanged =
      data.readingStatus !== undefined && data.readingStatus !== existing.readingStatus;
    const today = getLocalTodayIsoDate(incomingUpdatedAt);

    if (statusChanged) {
      if (existing.readingStatus === 'abandonado') {
        updates.abandonmentReason = null;
        updates.abandonmentNote = null;
      }

      if (data.readingStatus === 'lendo') {
        if (data.startedAt === undefined && existing.startedAt === null) {
          updates.startedAt = today;
        }
        if (existing.readingStatus === 'lido' && !hasExplicitProgress) {
          updates.progressPercent = 0;
          updates.currentPage =
            effectiveTotalPages !== null && effectiveTotalPages > 0 ? 0 : null;
        }
      } else if (data.readingStatus === 'lido') {
        if (data.finishedAt === undefined && existing.finishedAt === null) {
          updates.finishedAt = today;
        }
        if (!hasExplicitProgress) {
          updates.progressPercent = 100;
          updates.currentPage =
            effectiveTotalPages !== null && effectiveTotalPages > 0
              ? effectiveTotalPages
              : null;
        }
      } else if (data.readingStatus === 'abandonado') {
        updates.isFavorite = false;
      } else if (data.readingStatus === 'nao_iniciado') {
        updates.progressPercent = 0;
        updates.currentPage = null;
        updates.ratingHalfStars = null;
        updates.impressionText = null;
        updates.isFavorite = false;
        updates.abandonmentReason = null;
        updates.abandonmentNote = null;
      }
    }

    const patchProgress = resolveExplicitProgress(data, effectiveTotalPages);
    if (!patchProgress.ok) {
      return c.json({ error: patchProgress.error }, 400);
    }

    if (effectiveReadingStatus !== 'nao_iniciado' && patchProgress.applied) {
      updates.currentPage = patchProgress.currentPage;
      if (patchProgress.progressPercent !== undefined) {
        updates.progressPercent = patchProgress.progressPercent;
      }
    } else if (
      data.totalPages !== undefined &&
      updates.progressPercent === undefined &&
      updates.currentPage === undefined
    ) {
      if (effectiveTotalPages === null || effectiveTotalPages <= 0) {
        updates.currentPage = null;
      } else if (existing.progressPercent > 0 || existing.currentPage !== null) {
        const normalized = normalizeProgressFromPercent(
          existing.progressPercent,
          effectiveTotalPages,
        );
        updates.currentPage = normalized.currentPage;
        updates.progressPercent = normalized.progressPercent;
      }
    }

    const updatedRows = await db
      .update(books)
      .set(updates)
      .where(eq(books.id, idParam.id))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    if (data.shelfIds !== undefined) {
      const existingLinks = await db
        .select()
        .from(bookShelves)
        .where(eq(bookShelves.bookId, idParam.id));
      const existingShelfIds = new Set(existingLinks.map((row) => row.shelfId));
      const nextShelfIds = new Set(data.shelfIds);

      const toRemove = existingLinks
        .filter((row) => !nextShelfIds.has(row.shelfId))
        .map((row) => row.shelfId);
      const toAdd = data.shelfIds.filter((shelfId) => !existingShelfIds.has(shelfId));

      if (toRemove.length > 0) {
        await db
          .delete(bookShelves)
          .where(
            and(
              eq(bookShelves.bookId, idParam.id),
              inArray(bookShelves.shelfId, toRemove),
            ),
          );
      }

      if (toAdd.length > 0) {
        await db
          .insert(bookShelves)
          .values(
            toAdd.map((shelfId) => ({
              bookId: idParam.id,
              shelfId,
              addedAt: incomingUpdatedAt,
            })),
          )
          .onConflictDoNothing();
      }
    }

    const payload: BookResponse = { book: serializeBook(updated) };
    return c.json(payload);
  });

  routes.delete('/:id', async (c) => {
    const idParam = parseBookIdParam(c);
    if (!idParam.ok) return idParam.response;

    const deleted = await db
      .delete(books)
      .where(eq(books.id, idParam.id))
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
