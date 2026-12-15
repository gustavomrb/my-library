export interface PutCoverInput {
  bookId: string;
  data: Uint8Array;
  contentType: string;
  extension: string;
}

export interface StoredCover {
  url: string;
}

export interface CoverStorage {
  put(input: PutCoverInput): Promise<StoredCover>;
  delete(url: string): Promise<void>;
}

export async function deleteUploadedCoverBlob(
  coverStorage: CoverStorage | undefined,
  cover: { coverSource: string; coverUrl: string | null },
  keepUrl?: string | null,
): Promise<void> {
  if (!coverStorage || cover.coverSource !== 'upload' || !cover.coverUrl) {
    return;
  }
  if (keepUrl && cover.coverUrl === keepUrl) {
    return;
  }
  await coverStorage.delete(cover.coverUrl).catch(() => {});
}
