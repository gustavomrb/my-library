import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import {
  canFavoriteReadingStatus,
  canRateReadingStatus,
  getLocalTodayIsoDate,
  normalizeProgressFromPage,
  normalizeProgressFromPercent,
  type Book,
  type BookResponse,
  type BootstrapResponse,
  type CoverSource,
  type DeleteBookResponse,
  type ReadingStatus,
} from '../../shared/books.js';
import {
  bookIdSchema,
  createBookSchema,
  updateBookSchema,
} from '../../shared/books.schemas.js';
import {
  normalizeExternalRatingFields,
  normalizeIsbn,
  resolvePatchedExternalRatingFields,
  SEARCH_LANG_FILTERS,
  type BookIsbnResponse,
  type BookSearchResponse,
  type BookSynopsisResponse,
  type BookWorkEditionsResponse,
  type SearchLangFilter,
} from '../../shared/metadata.js';
import {
  bookSearchQuerySchema,
  bookSynopsisRequestSchema,
} from '../../shared/metadata.schemas.js';
import type { BookCoversResponse } from '../../shared/covers.js';
import { bookCoversQuerySchema } from '../../shared/covers.schemas.js';
import type { AppVariables } from '../app.js';
import { deleteUploadedCoverBlob, type CoverStorage } from '../covers/types.js';
import type { AppDatabase } from '../db/client.js';
import {
  books,
  recommendationsCache,
  type BookRow,
} from '../db/schema/index.js';
import { loadLibraryDomainSnapshot } from '../library-snapshot.js';
import {
  cleanupOrphanSeries,
  formatNumericVolume,
  resolveBookSeriesLink,
  upsertKnownVolumesForSeries,
} from '../series/repository.js';
import {
  MetadataProvidersUnavailableError,
  getWorkEditions,
  lookupBookMetadataByIsbn,
  resolvePortugueseSynopsis,
  searchBookCovers,
  searchBooksMetadata,
} from '../metadata/cascade.js';
import { createHttpBookMetadataClient } from '../metadata/http-client.js';
import { HardcoverUnavailableError, type BookMetadataClient } from '../metadata/types.js';
import { createBookNoteHandler } from './notes.js';
import { serializeRecommendationsCache } from './recommendations.js';
import { syncBookShelvesForBook, verifyShelvesExist } from './shelves.js';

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
    seriesId: row.seriesId,
    seriesVolume: row.seriesVolume !== null ? Number(row.seriesVolume) : null,
    coverUrl: row.coverUrl,
    coverSource: row.coverSource,
    ...normalizeExternalRatingFields({
      externalRating: row.externalRating !== null ? Number(row.externalRating) : null,
      externalRatingsCount: row.externalRatingsCount,
      externalRatingSource: row.externalRatingSource,
    }),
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
    const [snapshot, cacheRows] = await Promise.all([
      loadLibraryDomainSnapshot(db),
      db
        .select()
        .from(recommendationsCache)
        .orderBy(desc(recommendationsCache.generatedAt))
        .limit(1),
    ]);
    const currentUser = c.get('user');
    const payload: BootstrapResponse = {
      ...snapshot,
      recommendationsCache: cacheRows[0] ? serializeRecommendationsCache(cacheRows[0]) : null,
      profile: {
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
      },
      syncedAt: new Date().toISOString(),
    };
    return c.json(payload);
  });

  return routes;
}

export interface CreateBookRoutesOptions {
  metadataClient?: BookMetadataClient;
  coverStorage?: CoverStorage;
}

function handleMetadataError(c: Context<{ Variables: AppVariables }>, error: unknown) {
  if (error instanceof MetadataProvidersUnavailableError) {
    return c.json({ error: error.message }, 502);
  }
  return c.json(
    { error: 'Não foi possível consultar as bases externas no momento.' },
    502,
  );
}

export function createBookRoutes(db: AppDatabase, options: CreateBookRoutesOptions = {}) {
  const metadataClient = options.metadataClient ?? createHttpBookMetadataClient();
  const coverStorage = options.coverStorage;
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/search', async (c) => {
    const parsed = bookSearchQuerySchema.safeParse({
      q: c.req.query('q') ?? '',
      lang: c.req.query('lang') ?? 'pt',
    });
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Parâmetros de busca inválidos.' },
        400,
      );
    }

    try {
      const payload: BookSearchResponse = await searchBooksMetadata(
        metadataClient,
        parsed.data.q,
        parsed.data.lang,
      );
      c.header('Cache-Control', 'private, max-age=300');
      return c.json(payload);
    } catch (error) {
      return handleMetadataError(c, error);
    }
  });

  routes.get('/works/:provider/:workId/editions', async (c) => {
    const provider = c.req.param('provider');
    const workId = c.req.param('workId').trim();
    const rawLang = c.req.query('lang') ?? 'pt';

    if (provider !== 'hardcover') {
      return c.json(
        { error: 'Carregamento de Edições sob demanda está disponível apenas para a Hardcover.' },
        400,
      );
    }
    if (!workId) {
      return c.json({ error: 'Identificador da Obra inválido.' }, 400);
    }
    if (!(SEARCH_LANG_FILTERS as readonly string[]).includes(rawLang)) {
      return c.json({ error: 'Filtro de idioma inválido.' }, 400);
    }

    const lang = rawLang as SearchLangFilter;
    try {
      const payload: BookWorkEditionsResponse | null = await getWorkEditions(
        metadataClient,
        provider,
        workId,
        lang,
      );
      if (!payload) {
        return c.json({ error: 'Obra não encontrada na Hardcover.' }, 404);
      }
      c.header('Cache-Control', 'private, max-age=300');
      return c.json(payload);
    } catch (error) {
      if (error instanceof HardcoverUnavailableError && error.reason === 'rate_limited') {
        return c.json(
          { error: 'Limite de consultas da Hardcover atingido temporariamente (429).' },
          429,
        );
      }
      return handleMetadataError(c, error);
    }
  });

  routes.get('/covers', async (c) => {
    const parsed = bookCoversQuerySchema.safeParse({
      q: c.req.query('q') ?? '',
    });
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Parâmetro de busca inválido.' },
        400,
      );
    }

    try {
      const payload: BookCoversResponse = await searchBookCovers(
        metadataClient,
        parsed.data.q,
      );
      return c.json(payload);
    } catch (error) {
      return handleMetadataError(c, error);
    }
  });

  routes.get('/isbn/:isbn', async (c) => {
    const rawIsbn = c.req.param('isbn');
    const normalized = normalizeIsbn(rawIsbn);
    if (!normalized) {
      return c.json({ error: 'Informe um ISBN válido (10 ou 13 dígitos).' }, 400);
    }

    const rawLang = c.req.query('lang') ?? 'pt';
    if (!(SEARCH_LANG_FILTERS as readonly string[]).includes(rawLang)) {
      return c.json({ error: 'Filtro de idioma inválido.' }, 400);
    }

    try {
      const payload: BookIsbnResponse = await lookupBookMetadataByIsbn(
        metadataClient,
        normalized,
        rawLang as SearchLangFilter,
      );
      c.header('Cache-Control', 'private, max-age=300');
      return c.json(payload);
    } catch (error) {
      return handleMetadataError(c, error);
    }
  });

  routes.post('/synopsis', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = bookSynopsisRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos para buscar sinopse.' },
        400,
      );
    }

    const payload: BookSynopsisResponse = await resolvePortugueseSynopsis(
      metadataClient,
      parsed.data,
    );
    return c.json(payload);
  });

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

    const outcome = await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(books).where(eq(books.id, id)).limit(1);
      if (existingRows[0]) {
        return { kind: 'existing' as const, book: existingRows[0] };
      }

      if (data.shelfIds && data.shelfIds.length > 0) {
        const allExist = await verifyShelvesExist(tx, data.shelfIds);
        if (!allExist) {
          return { kind: 'invalid_shelves' as const };
        }
      }

      const seriesLink = await resolveBookSeriesLink(tx, data, null, now);
      if (!seriesLink.ok) {
        return { kind: 'invalid_series' as const };
      }
      const resolvedSeriesId = seriesLink.seriesId;
      const resolvedSeriesVolume =
        resolvedSeriesId !== null ? formatNumericVolume(data.seriesVolume) : null;

      const inserted = await tx
        .insert(books)
        .values({
          id,
          title: data.title,
          authors: data.authors,
          ownershipStatus: data.ownershipStatus,
          readingStatus: data.readingStatus,
          formats: data.formats,
          genres: data.genres,
          seriesId: resolvedSeriesId,
          seriesVolume: resolvedSeriesVolume,
          isbn: data.isbn ?? null,
          language: data.language ?? null,
          publisher: data.publisher ?? null,
          publishedYear: data.publishedYear ?? null,
          totalPages,
          synopsis: data.synopsis ?? null,
          coverUrl,
          coverSource,
          ...normalizeExternalRatingFields({
            externalRating:
              data.externalRating !== undefined && data.externalRating !== null
                ? data.externalRating.toFixed(2)
                : null,
            externalRatingsCount: data.externalRatingsCount,
            externalRatingSource: data.externalRatingSource,
          }),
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
          await syncBookShelvesForBook(tx, createdRow.id, data.shelfIds, now);
        }
        if (resolvedSeriesId && data.seriesKnownVolumes && data.seriesKnownVolumes.length > 0) {
          await upsertKnownVolumesForSeries(tx, resolvedSeriesId, data.seriesKnownVolumes, now);
        }
        return { kind: 'created' as const, book: createdRow };
      }

      const racedRows = await tx.select().from(books).where(eq(books.id, id)).limit(1);
      if (racedRows[0]) {
        return { kind: 'existing' as const, book: racedRows[0] };
      }
      return { kind: 'failed' as const };
    });

    if (outcome.kind === 'invalid_shelves') {
      return c.json(
        { error: 'Uma ou mais Prateleiras informadas não foram encontradas.' },
        400,
      );
    }
    if (outcome.kind === 'invalid_series') {
      return c.json({ error: 'A Série informada não foi encontrada.' }, 400);
    }
    if (outcome.kind === 'failed') {
      return c.json({ error: 'Não foi possível salvar o Livro.' }, 500);
    }

    const payload: BookResponse = { book: serializeBook(outcome.book) };
    return c.json(payload, outcome.kind === 'created' ? 201 : 200);
  });

  routes.post('/:bookId/notes', createBookNoteHandler(db));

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
      if (data.coverSource === undefined) {
        updates.coverSource = data.coverUrl === null ? 'typographic' : 'external';
      }
    }
    if (data.coverSource !== undefined) updates.coverSource = data.coverSource;
    if (
      data.externalRating !== undefined ||
      data.externalRatingsCount !== undefined ||
      data.externalRatingSource !== undefined
    ) {
      const resolvedRating = resolvePatchedExternalRatingFields(
        {
          externalRating: existing.externalRating !== null ? Number(existing.externalRating) : null,
          externalRatingsCount: existing.externalRatingsCount,
          externalRatingSource: existing.externalRatingSource,
        },
        data,
      );
      updates.externalRating =
        resolvedRating.externalRating !== null ? resolvedRating.externalRating.toFixed(2) : null;
      updates.externalRatingsCount = resolvedRating.externalRatingsCount;
      updates.externalRatingSource = resolvedRating.externalRatingSource;
    }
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

    const patchOutcome = await db.transaction(async (tx) => {
      if (data.shelfIds !== undefined && data.shelfIds.length > 0) {
        const allExist = await verifyShelvesExist(tx, data.shelfIds);
        if (!allExist) {
          return { kind: 'invalid_shelves' as const };
        }
      }

      const seriesLink = await resolveBookSeriesLink(
        tx,
        data,
        existing.seriesId,
        incomingUpdatedAt,
      );
      if (!seriesLink.ok) {
        return { kind: 'invalid_series' as const };
      }
      const nextSeriesId = seriesLink.seriesId;

      if (seriesLink.changed) {
        updates.seriesId = nextSeriesId;
        if (nextSeriesId === null) {
          updates.seriesVolume = null;
        }
      }
      if (data.seriesVolume !== undefined && nextSeriesId !== null) {
        updates.seriesVolume = formatNumericVolume(data.seriesVolume);
      }

      const updatedRows = await tx
        .update(books)
        .set(updates)
        .where(eq(books.id, idParam.id))
        .returning();

      const updated = updatedRows[0];
      if (!updated) {
        return { kind: 'not_found' as const };
      }

      if (data.shelfIds !== undefined) {
        await syncBookShelvesForBook(tx, idParam.id, data.shelfIds, incomingUpdatedAt);
      }

      if (nextSeriesId && data.seriesKnownVolumes && data.seriesKnownVolumes.length > 0) {
        await upsertKnownVolumesForSeries(
          tx,
          nextSeriesId,
          data.seriesKnownVolumes,
          incomingUpdatedAt,
        );
      }

      if (existing.seriesId && existing.seriesId !== nextSeriesId) {
        await cleanupOrphanSeries(tx, existing.seriesId);
      }

      return { kind: 'ok' as const, book: updated };
    });

    if (patchOutcome.kind === 'invalid_shelves') {
      return c.json(
        { error: 'Uma ou mais Prateleiras informadas não foram encontradas.' },
        400,
      );
    }
    if (patchOutcome.kind === 'invalid_series') {
      return c.json({ error: 'A Série informada não foi encontrada.' }, 400);
    }
    if (patchOutcome.kind === 'not_found') {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const keepUrl =
      patchOutcome.book.coverSource === 'upload' ? patchOutcome.book.coverUrl : null;
    await deleteUploadedCoverBlob(coverStorage, existing, keepUrl);

    const payload: BookResponse = { book: serializeBook(patchOutcome.book) };
    return c.json(payload);
  });

  routes.delete('/:id', async (c) => {
    const idParam = parseBookIdParam(c);
    if (!idParam.ok) return idParam.response;

    const removed = await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(books)
        .where(eq(books.id, idParam.id))
        .returning({
          id: books.id,
          coverUrl: books.coverUrl,
          coverSource: books.coverSource,
          seriesId: books.seriesId,
        });

      const row = deleted[0];
      if (!row) return null;

      if (row.seriesId) {
        await cleanupOrphanSeries(tx, row.seriesId);
      }

      return row;
    });

    if (!removed) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    await deleteUploadedCoverBlob(coverStorage, removed);

    const payload: DeleteBookResponse = { deletedId: removed.id };
    return c.json(payload);
  });

  return routes;
}
