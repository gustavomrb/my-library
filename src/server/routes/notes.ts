import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bookIdSchema } from '../../shared/books.js';
import {
  createNoteSchema,
  noteIdSchema,
  updateNoteSchema,
  type DeleteNoteResponse,
  type Note,
  type NoteResponse,
} from '../../shared/notes.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { books, notes, type NoteRow } from '../db/schema/index.js';

export function serializeNote(row: NoteRow): Note {
  return {
    id: row.id,
    bookId: row.bookId,
    type: row.type,
    content: row.content,
    progressRefPage: row.progressRefPage,
    progressRefPercent: row.progressRefPercent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createBookNoteHandler(db: AppDatabase) {
  return async (c: Context<{ Variables: AppVariables }>) => {
    const bookIdResult = bookIdSchema.safeParse(c.req.param('bookId'));
    if (!bookIdResult.success) {
      return c.json(
        { error: bookIdResult.error.issues[0]?.message ?? 'Identificador de Livro inválido.' },
        400,
      );
    }
    const bookId = bookIdResult.data;

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = createNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados da Anotação inválidos.' },
        400,
      );
    }

    const data = parsed.data;
    const id = data.id ?? crypto.randomUUID();
    const updatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
    const createdAt = data.createdAt ? new Date(data.createdAt) : updatedAt;

    const existingBookRows = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.id, bookId))
      .limit(1);
    if (!existingBookRows[0]) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const existingNoteRows = await db
      .select()
      .from(notes)
      .where(eq(notes.id, id))
      .limit(1);
    if (existingNoteRows[0]) {
      if (existingNoteRows[0].bookId !== bookId) {
        return c.json(
          { error: 'Já existe uma Anotação com este identificador em outro Livro.' },
          409,
        );
      }
      const payload: NoteResponse = { note: serializeNote(existingNoteRows[0]) };
      return c.json(payload, 200);
    }

    const inserted = await db
      .insert(notes)
      .values({
        id,
        bookId,
        type: data.type,
        content: data.content,
        progressRefPage: data.progressRefPage ?? null,
        progressRefPercent: data.progressRefPercent ?? null,
        createdAt,
        updatedAt,
      })
      .onConflictDoNothing({ target: notes.id })
      .returning();

    const created = inserted[0];
    if (created) {
      const payload: NoteResponse = { note: serializeNote(created) };
      return c.json(payload, 201);
    }

    const racedRows = await db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (racedRows[0]) {
      if (racedRows[0].bookId !== bookId) {
        return c.json(
          { error: 'Já existe uma Anotação com este identificador em outro Livro.' },
          409,
        );
      }
      const payload: NoteResponse = { note: serializeNote(racedRows[0]) };
      return c.json(payload, 200);
    }

    return c.json({ error: 'Não foi possível salvar a Anotação.' }, 500);
  };
}

function parseNoteIdParam(c: Context<{ Variables: AppVariables }>) {
  const result = noteIdSchema.safeParse(c.req.param('id'));
  if (!result.success) {
    return {
      ok: false as const,
      response: c.json(
        { error: result.error.issues[0]?.message ?? 'Identificador de Anotação inválido.' },
        400,
      ),
    };
  }
  return { ok: true as const, id: result.data };
}

export function createNoteRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.patch('/:id', async (c) => {
    const idParam = parseNoteIdParam(c);
    if (!idParam.ok) return idParam.response;

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = updateNoteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Dados da Anotação inválidos.' },
        400,
      );
    }

    const existingRows = await db
      .select()
      .from(notes)
      .where(eq(notes.id, idParam.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Anotação não encontrada.' }, 404);
    }

    const data = parsed.data;
    const incomingUpdatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
    if (data.updatedAt && incomingUpdatedAt.getTime() < existing.updatedAt.getTime()) {
      const payload: NoteResponse = { note: serializeNote(existing) };
      return c.json(payload);
    }

    const updates: Partial<typeof notes.$inferInsert> = {
      updatedAt: incomingUpdatedAt,
    };

    if (data.type !== undefined) updates.type = data.type;
    if (data.content !== undefined) updates.content = data.content;
    if (data.progressRefPage !== undefined) updates.progressRefPage = data.progressRefPage;
    if (data.progressRefPercent !== undefined) updates.progressRefPercent = data.progressRefPercent;

    const updatedRows = await db
      .update(notes)
      .set(updates)
      .where(eq(notes.id, idParam.id))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      return c.json({ error: 'Anotação não encontrada.' }, 404);
    }

    const payload: NoteResponse = { note: serializeNote(updated) };
    return c.json(payload);
  });

  routes.delete('/:id', async (c) => {
    const idParam = parseNoteIdParam(c);
    if (!idParam.ok) return idParam.response;

    const deleted = await db
      .delete(notes)
      .where(eq(notes.id, idParam.id))
      .returning({ id: notes.id });

    const removed = deleted[0];
    if (!removed) {
      return c.json({ error: 'Anotação não encontrada.' }, 404);
    }

    const payload: DeleteNoteResponse = { deletedId: removed.id };
    return c.json(payload);
  });

  return routes;
}
