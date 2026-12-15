import { del, put } from '@vercel/blob';
import type { CoverStorage, PutCoverInput, StoredCover } from './types.js';

export class CoverStorageNotConfiguredError extends Error {
  constructor(
    message = 'Armazenamento de capas (BLOB_READ_WRITE_TOKEN) não configurado no servidor.',
  ) {
    super(message);
    this.name = 'CoverStorageNotConfiguredError';
  }
}

export interface VercelBlobCoverStorageOptions {
  token?: string;
}

export function createVercelBlobCoverStorage(
  options: VercelBlobCoverStorageOptions = {},
): CoverStorage {
  const token = options.token?.trim() || undefined;

  return {
    async put(input: PutCoverInput): Promise<StoredCover> {
      if (!token) {
        throw new CoverStorageNotConfiguredError();
      }
      const pathname = `covers/${input.bookId}.${input.extension}`;
      const blob = await put(pathname, Buffer.from(input.data), {
        access: 'public',
        addRandomSuffix: true,
        contentType: input.contentType,
        token,
      });
      return { url: blob.url };
    },

    async delete(url: string): Promise<void> {
      if (!token) {
        return;
      }
      await del(url, { token });
    },
  };
}
