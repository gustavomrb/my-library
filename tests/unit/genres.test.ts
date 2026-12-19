import { describe, expect, it, vi } from 'vitest';
import {
  BASE_GENRE_GROUPS,
  BASE_GENRES,
  FICTION_BASE_GENRES,
  NONFICTION_BASE_GENRES,
} from '../../src/shared/books';
import { normalizeExternalGenres } from '../../src/shared/metadata';
import { createHardcoverMetadataClient } from '../../src/server/metadata/hardcover-client';

describe('BASE_GENRES e associação de gêneros do Hardcover', () => {
  it('expõe 29 Gêneros base divididos em Ficção (16) e Não-ficção (13)', () => {
    expect(FICTION_BASE_GENRES).toHaveLength(16);
    expect(NONFICTION_BASE_GENRES).toHaveLength(13);
    expect(BASE_GENRES).toHaveLength(29);
    expect(BASE_GENRE_GROUPS.map((g) => g.label)).toEqual(['Ficção', 'Não-ficção']);
    expect(BASE_GENRES).toContain('Infanto Juvenil');
    expect(BASE_GENRES).toContain('True Crime');
    expect(BASE_GENRES).toContain('Não-ficção');
    expect(BASE_GENRES).not.toContain('Infantojuvenil');
    expect(BASE_GENRES).not.toContain('Ciência e Sociedade');
  });

  it('mapeia os principais gêneros do Hardcover preservando ordem de relevância e teto de 5', () => {
    expect(
      normalizeExternalGenres([
        'Adventure',
        'LGBTQ',
        'Historical Fiction',
        'Humor',
        'True crime',
        'Philosophy',
      ]),
    ).toEqual(['Aventura', 'LGBTQ+', 'Ficção histórica', 'Humor', 'True Crime']);

    expect(
      normalizeExternalGenres([
        'Juvenile Fiction',
        'Computers',
        'Religion',
        'Performing Arts',
        'Political Science',
      ]),
    ).toEqual([
      'Infanto Juvenil',
      'Tecnologia',
      'Religião e Espiritualidade',
      'Artes e Cultura',
      'Política e Sociedade',
    ]);
  });

  it('usa Fiction e Nonfiction apenas como fallback quando não há gênero específico', () => {
    expect(normalizeExternalGenres(['Fiction'])).toEqual(['Ficção literária']);
    expect(normalizeExternalGenres(['Nonfiction'])).toEqual(['Não-ficção']);
    expect(normalizeExternalGenres(['non-fiction'])).toEqual(['Não-ficção']);

    expect(normalizeExternalGenres(['Fiction', 'Fantasy', 'Adventure'])).toEqual([
      'Fantasia',
      'Aventura',
    ]);
    expect(normalizeExternalGenres(['Nonfiction', 'History', 'Biography'])).toEqual([
      'História',
      'Biografia e Memórias',
    ]);
  });

  it('filtra ruído importado do Hardcover e evita falsos positivos entre Ciência, Ficção científica e True Crime', () => {
    expect(
      normalizeExternalGenres([
        'General',
        ' etc',
        ' strips',
        ' American',
        'Christmas',
        'Science Fiction',
        'True Crime',
        'Social Science',
      ]),
    ).toEqual(['Ficção científica', 'True Crime', 'Política e Sociedade']);
  });

  it('mapeia slugs hifenizados do Hardcover sem falsos positivos na Camada 1 e Camada 2', () => {
    expect(
      normalizeExternalGenres([
        'science-fiction',
        'true-crime',
        'historical-fiction',
        'young-adult',
        'political-science',
      ]),
    ).toEqual([
      'Ficção científica',
      'True Crime',
      'Ficção histórica',
      'Jovem adulto (YA)',
      'Política e Sociedade',
    ]);

    // Expressões compostas hifenizadas caindo na Camada 2 também não geram falso positivo
    expect(
      normalizeExternalGenres(['classic science-fiction', 'modern true-crime']),
    ).toEqual(['Ficção científica', 'Clássico', 'True Crime']);
  });

  it('extrai estritamente cached_tags.Genre ordenado por count decrescente no Hardcover (sem vazar Mood/Content Warning)', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (body.query?.includes('search(')) {
        return new Response(
          JSON.stringify({
            data: { search: { ids: ['101', '102'] } },
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 101,
                title: 'Livro Ordenado por Votos',
                cached_tags: {
                  Genre: [
                    { tag: 'Fiction', count: 500 },
                    { tag: 'Romance', count: 12 },
                    { tag: 'Adventure', count: 120 },
                    { tag: 'Fantasy', count: 280 },
                  ],
                  Mood: [{ tag: 'Horror', count: 999 }],
                },
                editions: [],
              },
              {
                id: 102,
                title: 'Livro Só com Mood',
                cached_tags: {
                  Mood: [{ tag: 'adventurous', count: 40 }],
                  'Content Warning': [{ tag: 'Crime', count: 15 }],
                },
                editions: [],
              },
            ],
          },
        }),
        { status: 200 },
      );
    });

    const client = createHardcoverMetadataClient({
      apiToken: 'test-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
      timeoutMs: 5000,
    });
    const results = await client.searchHardcover('teste', 'pt');

    expect(results).toHaveLength(2);
    // Livro 101: Fiction (500) -> Fantasy (280) -> Adventure (120) -> Romance (12); Mood 'Horror' ignorado
    expect(results[0]?.rawCategories).toEqual(['Fiction', 'Fantasy', 'Adventure', 'Romance']);
    expect(normalizeExternalGenres(results[0]?.rawCategories ?? [])).toEqual([
      'Fantasia',
      'Aventura',
      'Romance',
    ]);

    // Livro 102: sem Genre -> não faz fallback para Mood / Content Warning
    expect(results[1]?.rawCategories).toEqual([]);
  });
});
