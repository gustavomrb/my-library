import { and, asc, eq, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import {
  compareSeriesVolumes,
  detectSeriesSchema,
  normalizeSeriesName,
  renameSeriesSchema,
  seriesIdSchema,
  seriesKnownVolumeIdSchema,
  type DismissKnownVolumeResponse,
  type RefreshSeriesResponse,
  type RenameSeriesResponse,
} from '../../shared/series.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { books, series, seriesKnownVolumes } from '../db/schema/index.js';
import { createGeminiLlmProvider } from '../llm/gemini-provider.js';
import {
  detectSeriesWithValidation,
  serializeSeries,
  serializeSeriesKnownVolume,
  upsertKnownVolumesForSeries,
} from '../llm/series-service.js';
import { LlmProviderUnavailableError, type LlmProvider } from '../llm/types.js';
import { createHttpBookMetadataClient } from '../metadata/http-client.js';
import type { BookMetadataClient } from '../metadata/types.js';
import { normalizeSearchText } from '../../shared/text.js';

export interface CreateSeriesRoutesOptions {
  llmProvider?: LlmProvider;
  metadataClient?: BookMetadataClient;
}

function parseSeriesIdParam(c: Context<{ Variables: AppVariables }>) {
  const result = seriesIdSchema.safeParse(c.req.param('id'));
  if (!result.success) {
    return {
      ok: false as const,
      response: c.json({ error: result.error.issues[0]?.message ?? 'ID de Série inválido.' }, 400),
    };
  }
  return { ok: true as const, id: result.data };
}

function parseKnownVolumeIdParam(c: Context<{ Variables: AppVariables }>) {
  const result = seriesKnownVolumeIdSchema.safeParse(c.req.param('volId'));
  if (!result.success) {
    return {
      ok: false as const,
      response: c.json(
        { error: result.error.issues[0]?.message ?? 'ID de volume conhecido inválido.' },
        400,
      ),
    };
  }
  return { ok: true as const, id: result.data };
}

function handleLlmError(c: Context<{ Variables: AppVariables }>, error: unknown) {
  if (error instanceof LlmProviderUnavailableError) {
    return c.json({ error: error.message }, 502);
  }
  return c.json(
    {
      error:
        'O serviço de identificação de Séries está indisponível no momento. Tente novamente em instantes.',
    },
    502,
  );
}

export function createSeriesRoutes(db: AppDatabase, options: CreateSeriesRoutesOptions = {}) {
  const llmProvider = options.llmProvider ?? createGeminiLlmProvider();
  const metadataClient = options.metadataClient ?? createHttpBookMetadataClient();
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.post('/detect', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = detectSeriesSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados inválidos para detecção de Série.' },
        400,
      );
    }

    try {
      const payload = await detectSeriesWithValidation(llmProvider, metadataClient, {
        title: parsed.data.title,
        authors: parsed.data.authors,
        language: parsed.data.language,
      });
      return c.json(payload);
    } catch (error) {
      return handleLlmError(c, error);
    }
  });

  routes.patch('/:id', async (c) => {
    const idParam = parseSeriesIdParam(c);
    if (!idParam.ok) return idParam.response;

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = renameSeriesSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Nome de Série inválido.' },
        400,
      );
    }

    const existingRows = await db
      .select()
      .from(series)
      .where(eq(series.id, idParam.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Série não encontrada.' }, 404);
    }

    const incomingUpdatedAt = parsed.data.updatedAt
      ? new Date(parsed.data.updatedAt)
      : new Date();
    if (parsed.data.updatedAt && incomingUpdatedAt.getTime() < existing.updatedAt.getTime()) {
      const payload: RenameSeriesResponse = {
        series: serializeSeries(existing),
        mergedFromId: null,
        movedBookIds: [],
      };
      return c.json(payload);
    }

    const nextName = parsed.data.name;
    const nextNormalizedName = normalizeSeriesName(nextName);

    const outcome = await db.transaction(async (tx) => {
      const conflictingRows = await tx
        .select()
        .from(series)
        .where(and(eq(series.normalizedName, nextNormalizedName), ne(series.id, idParam.id)))
        .limit(1);
      const target = conflictingRows[0];

      if (target) {
        // Fusão automática: migra Livros e volumes conhecidos para a Série destino e remove a antiga.
        const movedBooks = await tx
          .update(books)
          .set({ seriesId: target.id, updatedAt: incomingUpdatedAt })
          .where(eq(books.seriesId, idParam.id))
          .returning({ id: books.id });

        const [sourceKnown, targetKnown] = await Promise.all([
          tx
            .select()
            .from(seriesKnownVolumes)
            .where(eq(seriesKnownVolumes.seriesId, idParam.id)),
          tx
            .select()
            .from(seriesKnownVolumes)
            .where(eq(seriesKnownVolumes.seriesId, target.id)),
        ]);

        for (const sourceVol of sourceKnown) {
          const sourceTitle = normalizeSearchText(sourceVol.title);
          const duplicate = targetKnown.find((targetVol) => {
            if (normalizeSearchText(targetVol.title) === sourceTitle) {
              return true;
            }
            if (
              sourceVol.volumeNumber !== null &&
              targetVol.volumeNumber !== null &&
              Math.abs(Number(sourceVol.volumeNumber) - Number(targetVol.volumeNumber)) < 0.001
            ) {
              return true;
            }
            return false;
          });

          if (duplicate) {
            await tx
              .update(seriesKnownVolumes)
              .set({
                dismissed: duplicate.dismissed || sourceVol.dismissed,
                isbn: duplicate.isbn ?? sourceVol.isbn,
                coverUrl: duplicate.coverUrl ?? sourceVol.coverUrl,
                externalRating: duplicate.externalRating ?? sourceVol.externalRating,
                externalRatingsCount:
                  duplicate.externalRatingsCount ?? sourceVol.externalRatingsCount,
                updatedAt: incomingUpdatedAt,
              })
              .where(eq(seriesKnownVolumes.id, duplicate.id));
            await tx
              .delete(seriesKnownVolumes)
              .where(eq(seriesKnownVolumes.id, sourceVol.id));
          } else {
            await tx
              .update(seriesKnownVolumes)
              .set({ seriesId: target.id, updatedAt: incomingUpdatedAt })
              .where(eq(seriesKnownVolumes.id, sourceVol.id));
            targetKnown.push({ ...sourceVol, seriesId: target.id });
          }
        }

        const updatedTargetRows = await tx
          .update(series)
          .set({ name: nextName, updatedAt: incomingUpdatedAt })
          .where(eq(series.id, target.id))
          .returning();

        await tx.delete(series).where(eq(series.id, idParam.id));

        return {
          series: updatedTargetRows[0] ?? target,
          mergedFromId: idParam.id,
          movedBookIds: movedBooks.map((row) => row.id),
        };
      }

      const updatedRows = await tx
        .update(series)
        .set({
          name: nextName,
          normalizedName: nextNormalizedName,
          updatedAt: incomingUpdatedAt,
        })
        .where(eq(series.id, idParam.id))
        .returning();

      return {
        series: updatedRows[0] ?? existing,
        mergedFromId: null,
        movedBookIds: [] as string[],
      };
    });

    const payload: RenameSeriesResponse = {
      series: serializeSeries(outcome.series),
      mergedFromId: outcome.mergedFromId,
      movedBookIds: outcome.movedBookIds,
    };
    return c.json(payload);
  });

  routes.post('/:id/refresh', async (c) => {
    const idParam = parseSeriesIdParam(c);
    if (!idParam.ok) return idParam.response;

    const existingRows = await db
      .select()
      .from(series)
      .where(eq(series.id, idParam.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Série não encontrada.' }, 404);
    }

    const seriesBookRows = await db
      .select({
        title: books.title,
        authors: books.authors,
        language: books.language,
        seriesVolume: books.seriesVolume,
      })
      .from(books)
      .where(eq(books.seriesId, idParam.id));

    if (seriesBookRows.length === 0) {
      return c.json({ error: 'A Série não possui Livros vinculados para atualização.' }, 400);
    }

    const sortedSamples = [...seriesBookRows].sort((a, b) =>
      compareSeriesVolumes(
        { volumeNumber: a.seriesVolume !== null ? Number(a.seriesVolume) : null, title: a.title },
        { volumeNumber: b.seriesVolume !== null ? Number(b.seriesVolume) : null, title: b.title },
      ),
    );
    const sample = sortedSamples[0]!;

    let detected;
    try {
      detected = await detectSeriesWithValidation(llmProvider, metadataClient, {
        title: sample.title,
        authors: sample.authors,
        language: sample.language,
      });
    } catch (error) {
      return handleLlmError(c, error);
    }

    const now = new Date();
    const { addedCount, updatedCount, knownVolumes } = await db.transaction(async (tx) => {
      const upsertStats = await upsertKnownVolumesForSeries(
        tx,
        idParam.id,
        detected.knownVolumes,
        now,
      );

      await tx.update(series).set({ updatedAt: now }).where(eq(series.id, idParam.id));

      const allKnown = await tx
        .select()
        .from(seriesKnownVolumes)
        .where(eq(seriesKnownVolumes.seriesId, idParam.id))
        .orderBy(asc(seriesKnownVolumes.title));

      return {
        ...upsertStats,
        knownVolumes: allKnown.map(serializeSeriesKnownVolume).sort(compareSeriesVolumes),
      };
    });

    const payload: RefreshSeriesResponse = {
      series: serializeSeries({ ...existing, updatedAt: now }),
      knownVolumes,
      addedCount,
      updatedCount,
    };
    return c.json(payload);
  });

  routes.delete('/:id/known-volumes/:volId', async (c) => {
    const idParam = parseSeriesIdParam(c);
    if (!idParam.ok) return idParam.response;
    const volParam = parseKnownVolumeIdParam(c);
    if (!volParam.ok) return volParam.response;

    const now = new Date();
    const updatedRows = await db
      .update(seriesKnownVolumes)
      .set({ dismissed: true, updatedAt: now })
      .where(
        and(
          eq(seriesKnownVolumes.id, volParam.id),
          eq(seriesKnownVolumes.seriesId, idParam.id),
        ),
      )
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      return c.json({ error: 'Volume conhecido não encontrado nesta Série.' }, 404);
    }

    const payload: DismissKnownVolumeResponse = {
      dismissedId: updated.id,
      volume: serializeSeriesKnownVolume(updated),
    };
    return c.json(payload);
  });

  return routes;
}
