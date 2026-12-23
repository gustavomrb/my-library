import { describe, expect, it } from 'vitest';
import {
  detectLanguageVariant,
  formatAudioDuration,
  formatEditionLanguageDisplay,
  isEditionEmpty,
  normalizeEditionFormat,
  normalizeReadingFormat,
  scoreEdition,
  selectAndRankEditions,
} from '@shared/editions.js';
import type { ExternalEdition } from '@shared/metadata.js';

function makeEdition(overrides: Partial<ExternalEdition> = {}): ExternalEdition {
  return {
    editionId: 'ed-1',
    title: 'Duna',
    subtitle: null,
    isbn: '9788576573135',
    publisher: 'Aleph',
    publishedYear: 2017,
    totalPages: 680,
    audioSeconds: null,
    language: 'Português',
    languageVariant: 'pt-BR',
    coverUrl: 'https://assets.hardcover.app/duna-br.jpg',
    readingFormat: 'fisico',
    editionFormat: 'Capa dura',
    usersCount: 120,
    score: 0,
    isRecommended: false,
    matchesIsbn: false,
    ...overrides,
  };
}

describe('normalização de Formato, tipo/encadernação, variante de idioma e duração', () => {
  it('normaliza readingFormat a partir de reading_format_id e fallback textual', () => {
    expect(normalizeReadingFormat({ readingFormatId: 1 })).toBe('fisico');
    expect(normalizeReadingFormat({ readingFormatId: 2 })).toBe('audiobook');
    expect(normalizeReadingFormat({ readingFormatId: 4 })).toBe('ebook');
    expect(normalizeReadingFormat({ readingFormatId: 3, editionFormat: 'Kindle' })).toBe('ebook');
    expect(normalizeReadingFormat({ readingFormatId: 3, editionFormat: 'Hardcover' })).toBe(
      'fisico',
    );
    expect(normalizeReadingFormat({ readingFormatId: 3, audioSeconds: 30600 })).toBe('audiobook');
    expect(normalizeReadingFormat({ editionFormat: 'Paperback' })).toBe('fisico');
    expect(normalizeReadingFormat({ editionFormat: 'Audible.com' })).toBe('audiobook');
    expect(normalizeReadingFormat({ editionFormat: 'Kindle Edition' })).toBe('ebook');
    expect(normalizeReadingFormat({})).toBeNull();
  });

  it('traduz editionFormat comuns para português com fallback em readingFormat', () => {
    expect(normalizeEditionFormat('Hardcover', 'fisico')).toBe('Capa dura');
    expect(normalizeEditionFormat('Paperback', 'fisico')).toBe('Brochura');
    expect(normalizeEditionFormat('Trade Paperback', 'fisico')).toBe('Brochura');
    expect(normalizeEditionFormat('Mass Market Paperback', 'fisico')).toBe('Edição de bolso');
    expect(normalizeEditionFormat('Kindle Edition', 'ebook')).toBe('E-book');
    expect(normalizeEditionFormat('ebook', 'ebook')).toBe('E-book');
    expect(normalizeEditionFormat('Audible.com', 'audiobook')).toBe('Audiobook');
    expect(normalizeEditionFormat('Unabridged Audiobook', 'audiobook')).toBe('Audiobook');
    expect(normalizeEditionFormat('Boxed Set', 'fisico')).toBe('Box');
    expect(normalizeEditionFormat(null, 'fisico')).toBe('Físico');
    expect(normalizeEditionFormat(null, 'ebook')).toBe('E-book');
    expect(normalizeEditionFormat(null, 'audiobook')).toBe('Audiobook');
    expect(normalizeEditionFormat(null, null)).toBeNull();
    expect(normalizeEditionFormat('Edição Especial', 'fisico')).toBe('Edição Especial');
  });

  it('detecta languageVariant pt-BR / pt-PT apenas para exibição visual', () => {
    expect(detectLanguageVariant({ languageCode2: 'pb' })).toBe('pt-BR');
    expect(detectLanguageVariant({ languageCode3: 'pob' })).toBe('pt-BR');
    expect(detectLanguageVariant({ languageCode2: 'pt', countryCode2: 'BR' })).toBe('pt-BR');
    expect(detectLanguageVariant({ languageCode2: 'pt', isbn: '9786555321456' })).toBe('pt-BR');
    expect(detectLanguageVariant({ languageCode2: 'pt', countryCode2: 'PT' })).toBe('pt-PT');
    expect(detectLanguageVariant({ languageCode2: 'pt', isbn: '9789722351234' })).toBe('pt-PT');
    expect(detectLanguageVariant({ languageCode2: 'pt' })).toBeNull();
    expect(detectLanguageVariant({ languageCode2: 'en', countryCode2: 'US' })).toBeNull();

    expect(formatEditionLanguageDisplay(makeEdition({ language: 'Português', languageVariant: 'pt-BR' }))).toBe(
      'Português (BR)',
    );
    expect(formatEditionLanguageDisplay(makeEdition({ language: 'Português', languageVariant: 'pt-PT' }))).toBe(
      'Português (PT)',
    );
    expect(formatEditionLanguageDisplay(makeEdition({ language: 'Português', languageVariant: null }))).toBe(
      'Português',
    );
    expect(formatEditionLanguageDisplay(makeEdition({ language: 'Inglês', languageVariant: null }))).toBe(
      'Inglês',
    );
  });

  it('formata duração de audiobook em Xh Ymin', () => {
    expect(formatAudioDuration(30600)).toBe('8h 30min');
    expect(formatAudioDuration(7200)).toBe('2h');
    expect(formatAudioDuration(2700)).toBe('45min');
    expect(formatAudioDuration(35)).toBe('1min');
    expect(formatAudioDuration(0)).toBeNull();
    expect(formatAudioDuration(null)).toBeNull();
  });

  it('identifica edição vazia (sem capa, sem ISBN e sem editora)', () => {
    expect(isEditionEmpty({ coverUrl: null, isbn: null, publisher: null })).toBe(true);
    expect(isEditionEmpty({ coverUrl: null, isbn: '   ', publisher: '' })).toBe(true);
    expect(isEditionEmpty({ coverUrl: 'https://img/a.jpg', isbn: null, publisher: null })).toBe(
      false,
    );
    expect(isEditionEmpty({ coverUrl: null, isbn: '9788576573135', publisher: null })).toBe(false);
    expect(isEditionEmpty({ coverUrl: null, isbn: null, publisher: 'Aleph' })).toBe(false);
  });
});

describe('score, ordenação, filtragem de idioma e casos de borda', () => {
  it('prefere Físico > E-book > Audiobook com mesma completude e popularidade', () => {
    const base = {
      usersCount: 50,
      isbn: '9788576573135',
      language: 'Português',
      languageVariant: 'pt-BR' as const,
      coverUrl: 'https://img/cover.jpg',
      publisher: 'Aleph',
      publishedYear: 2020,
      totalPages: 400,
    };
    const physical = makeEdition({ ...base, editionId: 'p', readingFormat: 'fisico' });
    const ebook = makeEdition({ ...base, editionId: 'e', readingFormat: 'ebook' });
    const audio = makeEdition({
      ...base,
      editionId: 'a',
      readingFormat: 'audiobook',
      totalPages: null,
      audioSeconds: 36000,
    });

    const pScore = scoreEdition(physical, { lang: 'pt' });
    const eScore = scoreEdition(ebook, { lang: 'pt' });
    const aScore = scoreEdition(audio, { lang: 'pt' });

    expect(pScore).toBeGreaterThan(eScore);
    expect(eScore).toBeGreaterThan(aScore);
  });

  it('privilegia edição brasileira no modo Português e é neutro em idioma/país em Todos os idiomas', () => {
    const brEdition = makeEdition({
      editionId: 'br',
      isbn: '9788576573135',
      language: 'Português',
      languageVariant: 'pt-BR',
      usersCount: 100,
    });
    const ptEdition = makeEdition({
      editionId: 'pt',
      isbn: '9789722351234',
      language: 'Português',
      languageVariant: 'pt-PT',
      usersCount: 100,
    });
    const enEdition = makeEdition({
      editionId: 'en',
      isbn: '9780441172719',
      language: 'Inglês',
      languageVariant: null,
      usersCount: 100,
    });

    // Modo Português: BR >> PT
    expect(scoreEdition(brEdition, { lang: 'pt' })).toBeGreaterThan(
      scoreEdition(ptEdition, { lang: 'pt' }),
    );

    // Modo Todos os idiomas: completamente neutro em relação a idioma e país
    expect(scoreEdition(brEdition, { lang: 'all' })).toBe(
      scoreEdition(ptEdition, { lang: 'all' }),
    );
    expect(scoreEdition(brEdition, { lang: 'all' })).toBe(
      scoreEdition(enEdition, { lang: 'all' }),
    );
  });

  it('usa usersCount com bônus limitado sem sobrepor preferência brasileira no modo Português', () => {
    const brModest = makeEdition({
      editionId: 'br',
      isbn: '9788576573135',
      language: 'Português',
      languageVariant: 'pt-BR',
      usersCount: 10,
    });
    const ptHuge = makeEdition({
      editionId: 'pt',
      isbn: '9789722351234',
      language: 'Português',
      languageVariant: 'pt-PT',
      usersCount: 1_000_000,
    });

    expect(scoreEdition(brModest, { lang: 'pt' })).toBeGreaterThan(
      scoreEdition(ptHuge, { lang: 'pt' }),
    );
  });

  it('aplica desempate determinístico (usersCount → completude → ano mais recente → editionId)', () => {
    const older = makeEdition({
      editionId: 'ed-z',
      publishedYear: 2010,
      usersCount: 50,
    });
    const newer = makeEdition({
      editionId: 'ed-b',
      publishedYear: 2022,
      usersCount: 50,
    });
    const morePopular = makeEdition({
      editionId: 'ed-a',
      publishedYear: 2010,
      usersCount: 500,
    });

    const ranked = selectAndRankEditions([older, newer, morePopular], { lang: 'all' });
    expect(ranked.editions.map((e) => e.editionId)).toEqual(['ed-a', 'ed-b', 'ed-z']);
    expect(ranked.editions[0]?.isRecommended).toBe(true);
    expect(ranked.editions[1]?.isRecommended).toBe(false);
  });

  it('faz fallback automático para Todos os idiomas quando não há edições em português', () => {
    const enOnly = makeEdition({
      editionId: 'en-1',
      title: 'Dune',
      isbn: '9780441172719',
      language: 'Inglês',
      languageVariant: null,
      usersCount: 800,
    });

    const result = selectAndRankEditions([enOnly], { lang: 'pt' });
    expect(result.effectiveLang).toBe('all');
    expect(result.fellBackToAll).toBe(true);
    expect(result.hasOtherLanguages).toBe(true);
    expect(result.editions).toHaveLength(1);
    expect(result.editions[0]?.isRecommended).toBe(true);
  });

  it('oculta edições vazias quando há ao menos uma mais completa e mantém todas quando todas forem vazias', () => {
    const complete = makeEdition({ editionId: 'full' });
    const empty = makeEdition({
      editionId: 'empty',
      coverUrl: null,
      isbn: null,
      publisher: null,
    });

    const mixed = selectAndRankEditions([empty, complete], { lang: 'pt' });
    expect(mixed.allEditionsEmpty).toBe(false);
    expect(mixed.editions.map((e) => e.editionId)).toEqual(['full']);

    const onlyEmpty = selectAndRankEditions(
      [
        empty,
        makeEdition({
          editionId: 'empty-2',
          coverUrl: null,
          isbn: null,
          publisher: null,
          title: 'Duna (Sem dados)',
        }),
      ],
      { lang: 'pt' },
    );
    expect(onlyEmpty.allEditionsEmpty).toBe(true);
    expect(onlyEmpty.editions).toHaveLength(2);
  });

  it('fixa matchesIsbn em 1º lugar preservando isRecommended na edição de maior score', () => {
    const recommended = makeEdition({
      editionId: 'best',
      isbn: '9788576573135',
      usersCount: 500,
      coverUrl: 'https://img/best.jpg',
    });
    const matched = makeEdition({
      editionId: 'match',
      isbn: '9788576579999',
      coverUrl: null,
      publisher: 'Editora Menor',
      usersCount: 5,
    });

    const ranked = selectAndRankEditions([recommended, matched], {
      lang: 'pt',
      matchIsbn: '978-85-7657-999-9',
    });
    expect(ranked.editions.map((e) => e.editionId)).toEqual(['match', 'best']);
    expect(ranked.editions[0]?.matchesIsbn).toBe(true);
    expect(ranked.editions[0]?.isRecommended).toBe(false);
    expect(ranked.editions[1]?.matchesIsbn).toBe(false);
    expect(ranked.editions[1]?.isRecommended).toBe(true);
  });
});
