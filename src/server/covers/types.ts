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
