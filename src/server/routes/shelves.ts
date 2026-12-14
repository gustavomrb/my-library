import crypto from 'node:crypto';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import {
  createShelfSchema,
  normalizeShelfName,
  setShelfBooksSchema,
  shelfIdSchema,
  updateShelfSchema,
  type BookShelf,
  type DeleteShelfResponse,
  type Shelf,
  type ShelfBooksResponse,
  type ShelfResponse,
} from '../../shared/shelves.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { bookShelves, books, shelves, type BookShelfRow, type ShelfRow } from '../db/schema/index.js';

export function serializeShelf(row: ShelfRow): Shelf {
  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalizedName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeBookShelf(row: BookShelfRow): BookShelf {
  return {
    bookId: row.bookId,
    shelfId: row.shelfId,
    addedAt: row.addedAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === '23505' || err.cause?.code === '23505';
}

function parseShelfIdParam(c: Context<{ Variables: AppVariables }>) {
  const result = shelfIdSchema.safeParse(c.req.param('id'));
  if (!result.success) {
    return {
      ok: false as const,
      response: c.json({ error: result.error.issues[0]?.message ?? 'ID inválido.' }, 400),
    };
  }
  return { ok: true as const, id: result.data };
}

export function createShelfRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.post('/', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = createShelfSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados da Prateleira inválidos.' },
        400,
      );
    }

    const data = parsed.data;
    const id = data.id ?? crypto.randomUUID();
    const normalizedName = normalizeShelfName(data.name);
    const now = data.updatedAt ? new Date(data.updatedAt) : new Date();

    const existingById = await db
      .select()
      .from(shelves)
      .where(eq(shelves.id, id))
      .limit(1);
    if (existingById[0]) {
      const payload: ShelfResponse = { shelf: serializeShelf(existingById[0]) };
      return c.json(payload, 200);
    }

    const existingByName = await db
      .select()
      .from(shelves)
      .where(eq(shelves.normalizedName, normalizedName))
      .limit(1);
    if (existingByName[0]) {
      return c.json({ error: 'Já existe uma Prateleira com esse nome.' }, 409);
    }

    try {
      const inserted = await db
        .insert(shelves)
        .values({
          id,
          name: data.name,
          normalizedName,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const created = inserted[0];
      if (!created) {
        return c.json({ error: 'Não foi possível criar a Prateleira.' }, 500);
      }

      const payload: ShelfResponse = { shelf: serializeShelf(created) };
      return c.json(payload, 201);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const retryById = await db
          .select()
          .from(shelves)
          .where(eq(shelves.id, id))
          .limit(1);
        if (retryById[0]) {
          const payload: ShelfResponse = { shelf: serializeShelf(retryById[0]) };
          return c.json(payload, 200);
        }
        return c.json({ error: 'Já existe uma Prateleira com esse nome.' }, 409);
      }
      throw error;
    }
  });

  routes.patch('/:id', async (c) => {
    const idParam = parseShelfIdParam(c);
    if (!idParam.ok) return idParam.response;

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = updateShelfSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados da Prateleira inválidos.' },
        400,
      );
    }

    const existingRows = await db
      .select()
      .from(shelves)
      .where(eq(shelves.id, idParam.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Prateleira não encontrada.' }, 404);
    }

    const data = parsed.data;
    const incomingUpdatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
    if (data.updatedAt && incomingUpdatedAt.getTime() < existing.updatedAt.getTime()) {
      const payload: ShelfResponse = { shelf: serializeShelf(existing) };
      return c.json(payload);
    }

    const normalizedName = normalizeShelfName(data.name);
    const conflictRows = await db
      .select({ id: shelves.id })
      .from(shelves)
      .where(and(eq(shelves.normalizedName, normalizedName), ne(shelves.id, idParam.id)))
      .limit(1);
    if (conflictRows[0]) {
      return c.json({ error: 'Já existe uma Prateleira com esse nome.' }, 409);
    }

    try {
      const updatedRows = await db
        .update(shelves)
        .set({
          name: data.name,
          normalizedName,
          updatedAt: incomingUpdatedAt,
        })
        .where(eq(shelves.id, idParam.id))
        .returning();

      const updated = updatedRows[0];
      if (!updated) {
        return c.json({ error: 'Prateleira não encontrada.' }, 404);
      }

      const payload: ShelfResponse = { shelf: serializeShelf(updated) };
      return c.json(payload);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return c.json({ error: 'Já existe uma Prateleira com esse nome.' }, 409);
      }
      throw error;
    }
  });

  routes.delete('/:id', async (c) => {
    const idParam = parseShelfIdParam(c);
    if (!idParam.ok) return idParam.response;

    const deleted = await db
      .delete(shelves)
      .where(eq(shelves.id, idParam.id))
      .returning({ id: shelves.id });

    const removed = deleted[0];
    if (!removed) {
      return c.json({ error: 'Prateleira não encontrada.' }, 404);
    }

    const payload: DeleteShelfResponse = { deletedId: removed.id };
    return c.json(payload);
  });

  routes.put('/:id/books', async (c) => {
    const idParam = parseShelfIdParam(c);
    if (!idParam.ok) return idParam.response;

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = setShelfBooksSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Lista de Livros inválida.' },
        400,
      );
    }

    const shelfRows = await db
      .select()
      .from(shelves)
      .where(eq(shelves.id, idParam.id))
      .limit(1);
    const shelf = shelfRows[0];
    if (!shelf) {
      return c.json({ error: 'Prateleira não encontrada.' }, 404);
    }

    const { bookIds, updatedAt } = parsed.data;
    const now = updatedAt ? new Date(updatedAt) : new Date();

    if (bookIds.length > 0) {
      const foundBooks = await db
        .select({ id: books.id })
        .from(books)
        .where(inArray(books.id, bookIds));
      if (foundBooks.length !== bookIds.length) {
        return c.json(
          { error: 'Um ou mais Livros informados não foram encontrados.' },
          400,
        );
      }
    }

    const existingLinks = await db
      .select()
      .from(bookShelves)
      .where(eq(bookShelves.shelfId, idParam.id));
    const existingBookIds = new Set(existingLinks.map((row) => row.bookId));
    const nextBookIds = new Set(bookIds);

    const toRemove = existingLinks
      .filter((row) => !nextBookIds.has(row.bookId))
      .map((row) => row.bookId);
    const toAdd = bookIds.filter((bookId) => !existingBookIds.has(bookId));

    if (toRemove.length > 0) {
      await db
        .delete(bookShelves)
        .where(
          and(
            eq(bookShelves.shelfId, idParam.id),
            inArray(bookShelves.bookId, toRemove),
          ),
        );
    }

    if (toAdd.length > 0) {
      await db
        .insert(bookShelves)
        .values(
          toAdd.map((bookId) => ({
            bookId,
            shelfId: idParam.id,
            addedAt: now,
          })),
        )
        .onConflictDoNothing();
    }

    await db
      .update(shelves)
      .set({ updatedAt: now })
      .where(eq(shelves.id, idParam.id));

    const finalLinks = await db
      .select()
      .from(bookShelves)
      .where(eq(bookShelves.shelfId, idParam.id))
      .orderBy(desc(bookShelves.addedAt));

    const payload: ShelfBooksResponse = {
      shelfId: idParam.id,
      bookShelves: finalLinks.map(serializeBookShelf),
    };
    return c.json(payload);
  });

  return routes;
}
