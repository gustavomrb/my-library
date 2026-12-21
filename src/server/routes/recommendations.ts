import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { normalizeIsbn } from '../../shared/metadata.js';
import {
  MIN_BOOKS_WITH_SIGNAL,
  buildRecommendationKey,
  countBooksWithRecommendationSignal,
  type DismissRecommendationResponse,
  type DismissedRecommendation,
  type GenerateRecommendationsResponse,
  type RecommendationCard,
  type RecommendationsCache,
  type RecommendationsPayload,
  type UpdateRecommendationItemResponse,
} from '../../shared/recommendations.js';
import {
  dismissRecommendationSchema,
  updateRecommendationItemSchema,
} from '../../shared/recommendations.schemas.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import {
  books,
  dismissedRecommendations,
  recommendationsCache,
  type DismissedRecommendationRow,
  type RecommendationsCacheRow,
} from '../db/schema/index.js';
import { createGeminiLlmProvider } from '../llm/gemini-provider.js';
import { generateRecommendationsWithValidation } from '../llm/recommendations-service.js';
import { LlmProviderUnavailableError, type LlmProvider } from '../llm/types.js';
import { createHttpBookMetadataClient } from '../metadata/http-client.js';
import type { BookMetadataClient } from '../metadata/types.js';

export interface CreateRecommendationRoutesOptions {
  llmProvider?: LlmProvider;
  metadataClient?: BookMetadataClient;
}

export function serializeRecommendationsCache(
  row: RecommendationsCacheRow,
): RecommendationsCache {
  return {
    id: row.id,
    generatedAt: row.generatedAt.toISOString(),
    payload: row.payload,
    librarySnapshotCount: row.librarySnapshotCount,
  };
}

export function serializeDismissedRecommendation(
  row: DismissedRecommendationRow,
): DismissedRecommendation {
  return {
    id: row.id,
    normalizedKey: row.normalizedKey,
    title: row.title,
    authors: row.authors,
    isbn: row.isbn,
    dismissedAt: row.dismissedAt.toISOString(),
  };
}

async function getLatestCacheRow(
  db: Pick<AppDatabase, 'select'>,
): Promise<RecommendationsCacheRow | null> {
  const rows = await db
    .select()
    .from(recommendationsCache)
    .orderBy(desc(recommendationsCache.generatedAt))
    .limit(1);
  return rows[0] ?? null;
}

function removeDismissedFromPayload(
  payload: RecommendationsPayload,
  itemId: string | undefined,
  normalizedKey: string,
): RecommendationsPayload {
  const shouldKeep = (card: RecommendationCard) => {
    if (itemId && card.id === itemId) return false;
    return buildRecommendationKey(card.title, card.authors) !== normalizedKey;
  };

  return {
    forYou: payload.forYou.filter(shouldKeep),
    becauseYouRead: payload.becauseYouRead
      .map((group) => ({
        ...group,
        items: group.items.filter(shouldKeep),
      }))
      .filter((group) => group.items.length > 0),
  };
}

function updateItemInPayload(
  payload: RecommendationsPayload,
  itemId: string,
  patch: {
    status: RecommendationCard['status'];
    savedBookId?: string | null;
  },
): { updatedItem: RecommendationCard | null; nextPayload: RecommendationsPayload } {
  let updatedItem: RecommendationCard | null = null;

  const mapCard = (card: RecommendationCard): RecommendationCard => {
    if (card.id !== itemId) return card;
    const next: RecommendationCard = {
      ...card,
      status: patch.status,
      savedBookId:
        patch.status === 'active'
          ? null
          : patch.savedBookId !== undefined
            ? patch.savedBookId
            : card.savedBookId,
    };
    updatedItem = next;
    return next;
  };

  const nextPayload: RecommendationsPayload = {
    forYou: payload.forYou.map(mapCard),
    becauseYouRead: payload.becauseYouRead.map((group) => ({
      ...group,
      items: group.items.map(mapCard),
    })),
  };

  return { updatedItem, nextPayload };
}

export function createRecommendationRoutes(
  db: AppDatabase,
  options: CreateRecommendationRoutesOptions = {},
) {
  const llmProvider = options.llmProvider ?? createGeminiLlmProvider();
  const metadataClient = options.metadataClient ?? createHttpBookMetadataClient();
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.post('/generate', async (c) => {
    const [bookRows, dismissedRows, latestCacheRow] = await Promise.all([
      db.select().from(books).orderBy(desc(books.updatedAt)),
      db.select().from(dismissedRecommendations),
      getLatestCacheRow(db),
    ]);

    const currentSignalCount = countBooksWithRecommendationSignal(bookRows);
    if (currentSignalCount < MIN_BOOKS_WITH_SIGNAL) {
      return c.json(
        {
          error: `Adicione ou avalie pelo menos ${MIN_BOOKS_WITH_SIGNAL} Livros (Lido, Lendo, Favorito ou avaliado) para gerar Recomendações.`,
          code: 'INSUFFICIENT_SIGNAL',
          currentSignalCount,
          requiredSignalCount: MIN_BOOKS_WITH_SIGNAL,
        },
        400,
      );
    }

    const previousCache = latestCacheRow ? serializeRecommendationsCache(latestCacheRow) : null;

    let generated: Awaited<ReturnType<typeof generateRecommendationsWithValidation>>;
    try {
      generated = await generateRecommendationsWithValidation(llmProvider, metadataClient, {
        books: bookRows,
        dismissed: dismissedRows,
        previousCache,
      });
    } catch (error) {
      if (error instanceof LlmProviderUnavailableError) {
        return c.json({ error: error.message }, 502);
      }
      return c.json(
        {
          error:
            'Não foi possível gerar novas Recomendações agora. Suas Recomendações anteriores continuam disponíveis.',
        },
        502,
      );
    }

    const hasValidatedCards =
      generated.payload.forYou.length > 0 ||
      generated.payload.becauseYouRead.some((group) => group.items.length > 0);
    if (!hasValidatedCards && previousCache) {
      return c.json(
        {
          error:
            'Não foi possível validar novos títulos nesta tentativa. Suas Recomendações anteriores continuam disponíveis.',
        },
        502,
      );
    }

    const now = new Date();
    const inserted = await db.transaction(async (tx) => {
      await tx.delete(recommendationsCache);
      const rows = await tx
        .insert(recommendationsCache)
        .values({
          id: crypto.randomUUID(),
          generatedAt: now,
          payload: generated.payload,
          librarySnapshotCount: generated.librarySnapshotCount,
        })
        .returning();
      return rows[0]!;
    });

    const response: GenerateRecommendationsResponse = {
      cache: serializeRecommendationsCache(inserted),
    };
    return c.json(response);
  });

  routes.post('/dismiss', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = dismissRecommendationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos para dispensar Recomendação.' },
        400,
      );
    }

    const normalizedKey = buildRecommendationKey(parsed.data.title, parsed.data.authors);
    const normalizedIsbn = parsed.data.isbn ? normalizeIsbn(parsed.data.isbn) : null;

    const result = await db.transaction(async (tx) => {
      await tx
        .insert(dismissedRecommendations)
        .values({
          id: crypto.randomUUID(),
          normalizedKey,
          title: parsed.data.title,
          authors: parsed.data.authors,
          isbn: normalizedIsbn,
          dismissedAt: new Date(),
        })
        .onConflictDoNothing({ target: dismissedRecommendations.normalizedKey });

      const dismissedRows = await tx
        .select()
        .from(dismissedRecommendations)
        .where(eq(dismissedRecommendations.normalizedKey, normalizedKey))
        .limit(1);
      const dismissedRow = dismissedRows[0]!;

      const currentCache = await getLatestCacheRow(tx);

      let updatedCache: RecommendationsCacheRow | null = null;
      if (currentCache) {
        const nextPayload = removeDismissedFromPayload(
          currentCache.payload,
          parsed.data.itemId,
          normalizedKey,
        );
        const updatedRows = await tx
          .update(recommendationsCache)
          .set({ payload: nextPayload })
          .where(eq(recommendationsCache.id, currentCache.id))
          .returning();
        updatedCache = updatedRows[0] ?? currentCache;
      }

      return { dismissedRow, updatedCache };
    });

    const response: DismissRecommendationResponse = {
      dismissed: serializeDismissedRecommendation(result.dismissedRow),
      cache: result.updatedCache ? serializeRecommendationsCache(result.updatedCache) : null,
    };
    return c.json(response);
  });

  routes.patch('/items/:id', async (c) => {
    const itemId = c.req.param('id')?.trim();
    if (!itemId) {
      return c.json({ error: 'ID da Recomendação inválido.' }, 400);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = updateRecommendationItemSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos para atualizar Recomendação.' },
        400,
      );
    }

    const currentCache = await getLatestCacheRow(db);
    if (!currentCache) {
      return c.json({ error: 'Nenhuma leva de Recomendações ativa encontrada.' }, 404);
    }

    const { updatedItem, nextPayload } = updateItemInPayload(currentCache.payload, itemId, {
      status: parsed.data.status,
      savedBookId: parsed.data.savedBookId,
    });

    if (!updatedItem) {
      return c.json({ error: 'Recomendação não encontrada na leva atual.' }, 404);
    }

    const [savedRow] = await db
      .update(recommendationsCache)
      .set({ payload: nextPayload })
      .where(eq(recommendationsCache.id, currentCache.id))
      .returning();

    const response: UpdateRecommendationItemResponse = {
      item: updatedItem,
      cache: serializeRecommendationsCache(savedRow ?? currentCache),
    };
    return c.json(response);
  });

  return routes;
}
