import { BookOpen, Headphones, Tablet } from 'lucide-react';
import type { BookFormat, OwnershipStatus } from '@shared/books';

export const OWNERSHIP_PILL_STYLE: Record<OwnershipStatus, string> = {
  no_acervo: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[var(--acervo-fg)]/25',
  lista_de_desejos: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)] border-[var(--desejos-fg)]/25',
  nao_possuo: 'bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)] border-[var(--naopossuo-fg)]/25',
};

export const FORMAT_ICONS: Record<BookFormat, typeof BookOpen> = {
  fisico: BookOpen,
  ebook: Tablet,
  audiobook: Headphones,
};
