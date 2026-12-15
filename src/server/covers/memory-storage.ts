import crypto from 'node:crypto';
import type { CoverStorage, PutCoverInput, StoredCover } from './types.js';

export interface StoredBlobEntry {
  url: string;
  bookId: string;
  data: Uint8Array;
  contentType: string;
}

export interface InMemoryCoverStorageOptions {
  baseUrl?: string;
}

export class InMemoryCoverStorage implements CoverStorage {
  private readonly blobs = new Map<string, StoredBlobEntry>();
  private readonly baseUrl: string;
  readonly deletedUrls: string[] = [];

  constructor(options: InMemoryCoverStorageOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'https://memory.blob.test/covers').replace(/\/$/, '');
  }

  async put(input: PutCoverInput): Promise<StoredCover> {
    const key = `${input.bookId}-${crypto.randomUUID()}.${input.extension}`;
    const url = `${this.baseUrl}/${key}`;
    this.blobs.set(url, {
      url,
      bookId: input.bookId,
      data: new Uint8Array(input.data),
      contentType: input.contentType,
    });
    return { url };
  }

  async delete(url: string): Promise<void> {
    this.deletedUrls.push(url);
    this.blobs.delete(url);
  }

  get(url: string): StoredBlobEntry | undefined {
    return this.blobs.get(url);
  }

  has(url: string): boolean {
    return this.blobs.has(url);
  }

  size(): number {
    return this.blobs.size;
  }

  listUrls(): string[] {
    return Array.from(this.blobs.keys());
  }
}
