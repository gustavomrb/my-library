import { useCallback, useEffect, useRef, useState } from 'react';
import {
  looksLikePortugueseSynopsis,
  type ExternalBookMetadata,
} from '@shared/metadata';
import { resolveExternalBookSynopsis } from './books-api';

export function getExternalCandidateKey(candidate: ExternalBookMetadata): string {
  return `${candidate.provider}:${candidate.externalId}`;
}

export function useExternalCandidateSelection() {
  const [selectingKey, setSelectingKey] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const cancelSelection = useCallback(() => {
    requestIdRef.current += 1;
    setSelectingKey(null);
  }, []);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  const selectCandidate = useCallback(
    async (
      candidate: ExternalBookMetadata,
      onResolved: (resolved: ExternalBookMetadata) => void,
    ) => {
      if (selectingKey !== null) return;

      if (looksLikePortugueseSynopsis(candidate.synopsis)) {
        onResolved(candidate);
        return;
      }

      const candidateKey = getExternalCandidateKey(candidate);
      const requestId = ++requestIdRef.current;
      setSelectingKey(candidateKey);

      const synopsisRes = await resolveExternalBookSynopsis({
        title: candidate.title,
        authors: candidate.authors,
        isbn: candidate.isbn,
        synopsis: candidate.synopsis,
      });
      if (requestId !== requestIdRef.current) return;

      setSelectingKey(null);
      const resolvedCandidate: ExternalBookMetadata = synopsisRes.ok
        ? { ...candidate, synopsis: synopsisRes.data.synopsis }
        : candidate;
      onResolved(resolvedCandidate);
    },
    [selectingKey],
  );

  return {
    selectingKey,
    selectCandidate,
    cancelSelection,
  };
}
