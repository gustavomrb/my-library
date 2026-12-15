import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { bookIdSchema, type BookResponse } from '../../shared/books.js';
import {
  COVER_EXTENSION_BY_CONTENT_TYPE,
  MAX_COVER_UPLOAD_BYTES,
  isAllowedCoverContentType,
} from '../../shared/covers.js';
import type { AppVariables } from '../app.js';
import type { CoverStorage } from '../covers/types.js';
import { CoverStorageNotConfiguredError } from '../covers/vercel-blob-storage.js';
import type { AppDatabase } from '../db/client.js';
import { books } from '../db/schema/index.js';
import { serializeBook } from './books.js';

export interface CreateCoverRoutesOptions {
  coverStorage: CoverStorage;
}

export function createCoverRoutes(db: AppDatabase, options: CreateCoverRoutesOptions) {
  const { coverStorage } = options;
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.post('/upload', async (c) => {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return c.json({ error: 'Envie a imagem da capa em multipart/form-data.' }, 400);
    }

    const rawBookId = formData.get('bookId');
    const parsedBookId = bookIdSchema.safeParse(typeof rawBookId === 'string' ? rawBookId : '');
    if (!parsedBookId.success) {
      return c.json(
        { error: parsedBookId.error.issues[0]?.message ?? 'ID do Livro inválido.' },
        400,
      );
    }

    const rawFile = formData.get('file');
    if (!(rawFile instanceof File) || rawFile.size <= 0) {
      return c.json({ error: 'Selecione uma imagem válida para a capa.' }, 400);
    }

    const contentType = rawFile.type.trim().toLowerCase();
    if (!isAllowedCoverContentType(contentType)) {
      return c.json(
        { error: 'Formato de imagem não suportado. Envie uma imagem WebP, JPEG ou PNG.' },
        400,
      );
    }

    if (rawFile.size > MAX_COVER_UPLOAD_BYTES) {
      return c.json(
        { error: 'A imagem da capa excede o limite máximo de 300 KB.' },
        413,
      );
    }

    const existingRows = await db
      .select()
      .from(books)
      .where(eq(books.id, parsedBookId.data))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    if (bytes.byteLength > MAX_COVER_UPLOAD_BYTES) {
      return c.json(
        { error: 'A imagem da capa excede o limite máximo de 300 KB.' },
        413,
      );
    }

    let storedUrl: string;
    try {
      const stored = await coverStorage.put({
        bookId: existing.id,
        data: bytes,
        contentType,
        extension: COVER_EXTENSION_BY_CONTENT_TYPE[contentType],
      });
      storedUrl = stored.url;
    } catch (error) {
      if (error instanceof CoverStorageNotConfiguredError) {
        return c.json({ error: error.message }, 503);
      }
      return c.json({ error: 'Não foi possível salvar a imagem da capa no momento.' }, 502);
    }

    const updatedRows = await db
      .update(books)
      .set({
        coverUrl: storedUrl,
        coverSource: 'upload',
        updatedAt: new Date(),
      })
      .where(eq(books.id, existing.id))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      await coverStorage.delete(storedUrl).catch(() => {});
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    if (
      existing.coverSource === 'upload' &&
      existing.coverUrl &&
      existing.coverUrl !== storedUrl
    ) {
      await coverStorage.delete(existing.coverUrl).catch(() => {});
    }

    const payload: BookResponse = { book: serializeBook(updated) };
    return c.json(payload);
  });

  routes.delete('/:bookId', async (c) => {
    const parsedBookId = bookIdSchema.safeParse(c.req.param('bookId'));
    if (!parsedBookId.success) {
      return c.json(
        { error: parsedBookId.error.issues[0]?.message ?? 'ID do Livro inválido.' },
        400,
      );
    }

    const existingRows = await db
      .select()
      .from(books)
      .where(eq(books.id, parsedBookId.data))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    const updatedRows = await db
      .update(books)
      .set({
        coverUrl: null,
        coverSource: 'typographic',
        updatedAt: new Date(),
      })
      .where(eq(books.id, existing.id))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      return c.json({ error: 'Livro não encontrado.' }, 404);
    }

    if (existing.coverSource === 'upload' && existing.coverUrl) {
      await coverStorage.delete(existing.coverUrl).catch(() => {});
    }

    const payload: BookResponse = { book: serializeBook(updated) };
    return c.json(payload);
  });

  return routes;
}
