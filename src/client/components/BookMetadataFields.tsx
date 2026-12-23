import { ChevronDown, ChevronUp, Plus, Sparkles, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import {
  BASE_GENRE_GROUPS,
  BASE_GENRES,
  BOOK_FORMATS,
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  type Book,
  type BookFormat,
  type OwnershipStatus,
  type ReadingStatus,
} from '@shared/books';
import type { ExternalBookMetadata } from '@shared/metadata';
import { formatSeriesVolume, parseSeriesVolumeInput } from '@shared/series';
import { FORMAT_ICONS, OWNERSHIP_PILL_STYLE } from '../lib/book-ui';

export interface BookFormState {
  title: string;
  authors: string[];
  ownershipStatus: OwnershipStatus;
  readingStatus: ReadingStatus;
  formats: BookFormat[];
  genres: string[];
  seriesName: string;
  seriesVolume: string;
  isbn: string;
  language: string;
  publisher: string;
  publishedYear: string;
  totalPages: string;
  synopsis: string;
}

export function createEmptyBookFormState(
  initialOwnership: OwnershipStatus = 'no_acervo',
): BookFormState {
  return {
    title: '',
    authors: [''],
    ownershipStatus: initialOwnership,
    readingStatus: 'nao_iniciado',
    formats: [],
    genres: [],
    seriesName: '',
    seriesVolume: '',
    isbn: '',
    language: '',
    publisher: '',
    publishedYear: '',
    totalPages: '',
    synopsis: '',
  };
}

export function bookToFormState(book: Book, seriesName = ''): BookFormState {
  return {
    title: book.title,
    authors: book.authors.length > 0 ? [...book.authors] : [''],
    ownershipStatus: book.ownershipStatus,
    readingStatus: book.readingStatus,
    formats: [...book.formats],
    genres: [...book.genres],
    seriesName,
    seriesVolume: book.seriesVolume !== null ? formatSeriesVolume(book.seriesVolume) : '',
    isbn: book.isbn ?? '',
    language: book.language ?? '',
    publisher: book.publisher ?? '',
    publishedYear: book.publishedYear !== null ? String(book.publishedYear) : '',
    totalPages: book.totalPages !== null ? String(book.totalPages) : '',
    synopsis: book.synopsis ?? '',
  };
}

export function externalBookToFormState(
  candidate: ExternalBookMetadata,
  initialOwnership: OwnershipStatus = 'no_acervo',
): BookFormState {
  return {
    title: candidate.title,
    authors: candidate.authors.length > 0 ? [...candidate.authors] : [''],
    ownershipStatus: initialOwnership,
    readingStatus: 'nao_iniciado',
    formats: candidate.readingFormat ? [candidate.readingFormat] : [],
    genres: [...candidate.genres],
    seriesName: candidate.series?.seriesName ?? '',
    seriesVolume:
      candidate.series && candidate.series.volumeNumber !== null
        ? formatSeriesVolume(candidate.series.volumeNumber)
        : '',
    isbn: candidate.isbn ?? '',
    language: candidate.language ?? '',
    publisher: candidate.publisher ?? '',
    publishedYear: candidate.publishedYear !== null ? String(candidate.publishedYear) : '',
    totalPages: candidate.totalPages !== null ? String(candidate.totalPages) : '',
    synopsis: candidate.synopsis ?? '',
  };
}

export interface ParsedBookFormPayload {
  title: string;
  authors: string[];
  ownershipStatus: OwnershipStatus;
  readingStatus: ReadingStatus;
  formats: BookFormat[];
  genres: string[];
  seriesName: string | null;
  seriesVolume: number | null;
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
}

export type BookFormErrorField =
  | 'title'
  | 'author'
  | 'publishedYear'
  | 'totalPages'
  | 'seriesVolume';

export function parseBookFormState(
  state: BookFormState,
):
  | { ok: true; data: ParsedBookFormPayload }
  | { ok: false; message: string; field: BookFormErrorField } {
  const title = state.title.trim();
  if (!title) {
    return { ok: false, message: 'Informe o título do Livro.', field: 'title' };
  }

  const authors = state.authors.map((a) => a.trim()).filter(Boolean);
  if (authors.length === 0) {
    return { ok: false, message: 'Informe ao menos um Autor.', field: 'author' };
  }

  let publishedYear: number | null = null;
  if (state.publishedYear.trim()) {
    const parsedYear = Number(state.publishedYear.trim());
    if (!Number.isInteger(parsedYear) || parsedYear < 1 || parsedYear > 9999) {
      return { ok: false, message: 'Informe um ano de publicação válido.', field: 'publishedYear' };
    }
    publishedYear = parsedYear;
  }

  let totalPages: number | null = null;
  if (state.totalPages.trim()) {
    const parsedPages = Number(state.totalPages.trim());
    if (!Number.isInteger(parsedPages) || parsedPages < 1 || parsedPages > 100000) {
      return {
        ok: false,
        message: 'O total de páginas deve ser um número inteiro maior que zero.',
        field: 'totalPages',
      };
    }
    totalPages = parsedPages;
  }

  const seriesName = state.seriesName.trim() || null;
  let seriesVolume: number | null = null;
  if (seriesName && state.seriesVolume.trim()) {
    const parsedVolume = parseSeriesVolumeInput(state.seriesVolume);
    if (!parsedVolume.ok) {
      return { ok: false, message: parsedVolume.message, field: 'seriesVolume' };
    }
    seriesVolume = parsedVolume.value;
  }

  return {
    ok: true,
    data: {
      title,
      authors,
      ownershipStatus: state.ownershipStatus,
      readingStatus: state.readingStatus,
      formats: state.formats,
      genres: state.genres,
      seriesName,
      seriesVolume,
      isbn: state.isbn.trim() || null,
      language: state.language.trim() || null,
      publisher: state.publisher.trim() || null,
      publishedYear,
      totalPages,
      synopsis: state.synopsis.trim() || null,
    },
  };
}

const BASE_GENRES_LOWER = new Set<string>(
  BASE_GENRES.map((genre) => genre.toLocaleLowerCase('pt-BR')),
);

export function getBookFormFieldId(idPrefix: string, field: BookFormErrorField): string {
  switch (field) {
    case 'title':
      return `${idPrefix}-title`;
    case 'author':
      return `${idPrefix}-author-0`;
    case 'publishedYear':
      return `${idPrefix}-published-year`;
    case 'totalPages':
      return `${idPrefix}-total-pages`;
    case 'seriesVolume':
      return `${idPrefix}-series-volume`;
  }
}

interface BookMetadataFieldsProps {
  value: BookFormState;
  onChange: (next: BookFormState) => void;
  collapsibleDetails?: boolean;
  defaultDetailsOpen?: boolean;
  showStatusControls?: boolean;
  idPrefix?: string;
  seriesSuggestions?: string[];
  seriesSuggested?: boolean;
  seriesDetecting?: boolean;
  onSeriesManualEdit?: () => void;
  invalidField?: BookFormErrorField | null;
  errorId?: string;
  onClearInvalidField?: (field: BookFormErrorField) => void;
}

function normalizeGenreSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

export function BookMetadataFields({
  value,
  onChange,
  collapsibleDetails = true,
  defaultDetailsOpen,
  showStatusControls = true,
  idPrefix = 'book',
  seriesSuggestions = [],
  seriesSuggested = false,
  seriesDetecting = false,
  onSeriesManualEdit,
  invalidField = null,
  errorId,
  onClearInvalidField,
}: BookMetadataFieldsProps) {
  const [detailsOpen, setDetailsOpen] = useState(
    defaultDetailsOpen !== undefined ? defaultDetailsOpen : !collapsibleDetails,
  );
  const [genresOpen, setGenresOpen] = useState(false);
  const [customGenreInput, setCustomGenreInput] = useState('');

  const normalizedGenreQuery = normalizeGenreSearch(customGenreInput);
  const showGenreCatalog = genresOpen || normalizedGenreQuery.length > 0;
  const filteredGenreGroups = normalizedGenreQuery
    ? BASE_GENRE_GROUPS.map((group) => ({
        ...group,
        genres: group.genres.filter((genre) =>
          normalizeGenreSearch(genre).includes(normalizedGenreQuery),
        ),
      })).filter((group) => group.genres.length > 0)
    : BASE_GENRE_GROUPS;

  function updateAuthor(index: number, nextAuthor: string) {
    const authors = [...value.authors];
    authors[index] = nextAuthor;
    onChange({ ...value, authors });
  }

  function addAuthorField() {
    onChange({ ...value, authors: [...value.authors, ''] });
  }

  function removeAuthorField(index: number) {
    if (value.authors.length <= 1) return;
    onChange({
      ...value,
      authors: value.authors.filter((_, idx) => idx !== index),
    });
  }

  function toggleFormat(format: BookFormat) {
    const exists = value.formats.includes(format);
    const formats = exists
      ? value.formats.filter((item) => item !== format)
      : [...value.formats, format];
    onChange({ ...value, formats });
  }

  function toggleGenre(genre: string) {
    const lower = genre.toLocaleLowerCase('pt-BR');
    const exists = value.genres.some((item) => item.toLocaleLowerCase('pt-BR') === lower);
    const genres = exists
      ? value.genres.filter((item) => item.toLocaleLowerCase('pt-BR') !== lower)
      : [...value.genres, genre];
    onChange({ ...value, genres });
  }

  function addCustomGenre() {
    const trimmed = customGenreInput.trim();
    if (!trimmed) return;
    const lower = trimmed.toLocaleLowerCase('pt-BR');
    const matchingBase = BASE_GENRES.find(
      (item) => item.toLocaleLowerCase('pt-BR') === lower,
    );
    const finalGenre = matchingBase ?? trimmed;
    const exists = value.genres.some((item) => item.toLocaleLowerCase('pt-BR') === lower);
    if (!exists) {
      onChange({ ...value, genres: [...value.genres, finalGenre] });
    }
    setCustomGenreInput('');
  }

  function handleCustomGenreKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustomGenre();
    }
  }

  const isDetailFieldInvalid = invalidField === 'publishedYear' || invalidField === 'totalPages';
  const showDetails = detailsOpen || isDetailFieldInvalid;

  function invalidProps(field: BookFormErrorField) {
    const active = invalidField === field;
    return {
      'aria-invalid': active || undefined,
      'aria-describedby': active && errorId ? errorId : undefined,
    };
  }

  return (
    <div className="space-y-6">
      {/* Título e Autores */}
      <div className="space-y-4">
        <div>
          <label
            htmlFor={`${idPrefix}-title`}
            className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
          >
            Título <span className="text-[var(--accent-dark)]">*</span>
          </label>
          <input
            id={`${idPrefix}-title`}
            type="text"
            required
            {...invalidProps('title')}
            value={value.title}
            onChange={(e) => {
              onChange({ ...value, title: e.target.value });
              if (invalidField === 'title') onClearInvalidField?.('title');
            }}
            placeholder="Ex.: Torto Arado"
            className={['soft-input', invalidField === 'title' ? '!border-[var(--danger)]' : '']
              .filter(Boolean)
              .join(' ')}
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`${idPrefix}-author-0`}
              className="block text-[13px] font-semibold text-[var(--ink-2)]"
            >
              Autor <span className="text-[var(--accent-dark)]">*</span>
            </label>
            <button
              type="button"
              onClick={addAuthorField}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline transition-colors cursor-pointer"
            >
              <Plus aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
              <span>Adicionar outro Autor</span>
            </button>
          </div>

          {value.authors.map((author, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                id={`${idPrefix}-author-${index}`}
                type="text"
                required={index === 0}
                aria-label={index === 0 ? 'Autor' : `Autor ${index + 1}`}
                {...(index === 0 ? invalidProps('author') : {})}
                value={author}
                onChange={(e) => {
                  updateAuthor(index, e.target.value);
                  if (invalidField === 'author') onClearInvalidField?.('author');
                }}
                placeholder={index === 0 ? 'Ex.: Itamar Vieira Junior' : 'Nome do coautor'}
                className={[
                  'soft-input',
                  index === 0 && invalidField === 'author' ? '!border-[var(--danger)]' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
              {value.authors.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeAuthorField(index)}
                  aria-label={`Remover Autor ${index + 1}`}
                  className="w-11 h-11 md:w-10 md:h-10 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--danger)] grid place-items-center transition-colors cursor-pointer"
                >
                  <X aria-hidden="true" className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Situação de posse e Estado de leitura (estritamente independentes) */}
      {showStatusControls && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[var(--border)]">
        <fieldset className="space-y-2">
          <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
            Situação de posse
          </legend>
          <div className="flex flex-wrap gap-2">
            {OWNERSHIP_STATUSES.map((status) => {
              const selected = value.ownershipStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange({ ...value, ownershipStatus: status })}
                  className={[
                    'min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                    selected
                      ? OWNERSHIP_PILL_STYLE[status]
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                  ].join(' ')}
                >
                  {OWNERSHIP_STATUS_LABELS[status]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
            Estado de leitura
          </legend>
          <div className="flex flex-wrap gap-2">
            {READING_STATUSES.map((status) => {
              const selected = value.readingStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange({ ...value, readingStatus: status })}
                  className={[
                    'min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                    selected
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                  ].join(' ')}
                >
                  {READING_STATUS_LABELS[status]}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
      )}

      {/* Formatos */}
      <fieldset className="space-y-2 pt-2 border-t border-[var(--border)]">
        <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
          Formatos <span className="font-normal text-[var(--muted)]">(opcional, múltipla escolha)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {BOOK_FORMATS.map((format) => {
            const selected = value.formats.includes(format);
            const Icon = FORMAT_ICONS[format];
            return (
              <button
                key={format}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleFormat(format)}
                className={[
                  'inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-[13px] font-semibold border transition-colors cursor-pointer',
                  selected
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                ].join(' ')}
              >
                <Icon aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
                <span>{BOOK_FORMAT_LABELS[format]}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Gêneros */}
      <fieldset className="space-y-3 pt-2 border-t border-[var(--border)]">
        <div className="flex items-center justify-between gap-2">
          <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
            Gêneros{' '}
            <span className="font-normal text-[var(--muted)]">
              ({value.genres.length === 0 ? 'opcional' : value.genres.length === 1 ? '1 selecionado' : `${value.genres.length} selecionados`})
            </span>
          </legend>
          <button
            type="button"
            aria-expanded={showGenreCatalog}
            onClick={() => {
              if (showGenreCatalog && normalizedGenreQuery.length > 0) {
                setCustomGenreInput('');
              }
              setGenresOpen((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline transition-colors cursor-pointer"
          >
            <span>{showGenreCatalog ? 'Ocultar lista' : 'Escolher Gêneros'}</span>
            {showGenreCatalog ? (
              <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Selecionados (sempre visíveis e removíveis em 1 toque) */}
        {value.genres.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {value.genres.map((genre) => {
              const isCustom = !BASE_GENRES_LOWER.has(genre.toLocaleLowerCase('pt-BR'));
              return (
                <button
                  key={genre}
                  type="button"
                  aria-pressed={true}
                  title={`Remover ${genre}`}
                  onClick={() => toggleGenre(genre)}
                  className={[
                    'inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                    isCustom
                      ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30',
                  ].join(' ')}
                >
                  <span>{genre}</span>
                  <X aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[13px] text-[var(--muted)]">
            Nenhum Gênero selecionado. Busque abaixo ou abra a lista.
          </p>
        )}

        {/* Busca / adição rápida */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 max-w-lg">
          <input
            id={`${idPrefix}-custom-genre`}
            type="text"
            aria-label="Novo Gênero personalizado"
            value={customGenreInput}
            onChange={(e) => setCustomGenreInput(e.target.value)}
            onKeyDown={handleCustomGenreKeyDown}
            placeholder="Buscar ou adicionar Gênero..."
            className="soft-input !py-2 text-[14px] flex-1"
          />
          <button
            type="button"
            onClick={addCustomGenre}
            className="min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors shrink-0 cursor-pointer"
          >
            Adicionar Gênero
          </button>
        </div>

        {/* Catálogo recolhível / filtrado */}
        {showGenreCatalog && (
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5 space-y-3">
            {filteredGenreGroups.length === 0 ? (
              <p className="text-[13px] text-[var(--muted)]">
                Nenhum Gênero padrão encontrado para &ldquo;{customGenreInput.trim()}&rdquo;. Toque
                em <strong>Adicionar Gênero</strong> para criar como personalizado.
              </p>
            ) : (
              filteredGenreGroups.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {group.label}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.genres.map((genre) => {
                      const selected = value.genres.some(
                        (item) => item.toLocaleLowerCase('pt-BR') === genre.toLocaleLowerCase('pt-BR'),
                      );
                      return (
                        <button
                          key={genre}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleGenre(genre)}
                          className={[
                            'min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 rounded-full text-[13px] font-medium border transition-colors cursor-pointer',
                            selected
                              ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30 font-semibold'
                              : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--soft)]/60 hover:text-[var(--ink)]',
                          ].join(' ')}
                        >
                          {genre}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </fieldset>

      {/* Série (opcional) */}
      <div className="pt-2 border-t border-[var(--border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink-2)]">
              Série (opcional)
            </span>
            {seriesSuggested && value.seriesName.trim().length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
                <Sparkles aria-hidden="true" className="w-3 h-3" />
                <span>Sugerido</span>
              </span>
            )}
          </div>
          {seriesDetecting && (
            <span className="text-[12px] text-[var(--muted)]">
              Identificando Série em segundo plano...
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-series-name`}
              className="block text-[12px] font-medium text-[var(--muted)] mb-1"
            >
              Nome da Série
            </label>
            <input
              id={`${idPrefix}-series-name`}
              type="text"
              list={seriesSuggestions.length > 0 ? `${idPrefix}-series-datalist` : undefined}
              value={value.seriesName}
              onChange={(e) => {
                onSeriesManualEdit?.();
                onChange({ ...value, seriesName: e.target.value });
              }}
              placeholder="Ex.: Crônicas de Duna"
              className="soft-input"
            />
            {seriesSuggestions.length > 0 && (
              <datalist id={`${idPrefix}-series-datalist`}>
                {seriesSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-series-volume`}
              className="block text-[12px] font-medium text-[var(--muted)] mb-1"
            >
              Volume
            </label>
            <input
              id={`${idPrefix}-series-volume`}
              type="text"
              inputMode="decimal"
              {...invalidProps('seriesVolume')}
              value={value.seriesVolume}
              onChange={(e) => {
                onSeriesManualEdit?.();
                onChange({ ...value, seriesVolume: e.target.value });
                if (invalidField === 'seriesVolume') onClearInvalidField?.('seriesVolume');
              }}
              placeholder="Ex.: 1 ou 1,5"
              className={['soft-input', invalidField === 'seriesVolume' ? '!border-[var(--danger)]' : '']
                .filter(Boolean)
                .join(' ')}
            />
          </div>
        </div>
      </div>

      {/* Mais detalhes (expansível no cadastro, aberto em Detalhes) */}
      <div className="pt-2 border-t border-[var(--border)]">
        {collapsibleDetails ? (
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="w-full flex items-center justify-between min-h-[44px] md:min-h-0 py-2 text-left text-[14px] font-display font-bold text-[var(--ink)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
          >
            <span>Mais detalhes</span>
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--muted)]">
              <span>{showDetails ? 'Ocultar' : 'ISBN, editora, páginas, sinopse'}</span>
              {showDetails ? (
                <ChevronUp aria-hidden="true" className="w-4 h-4" />
              ) : (
                <ChevronDown aria-hidden="true" className="w-4 h-4" />
              )}
            </span>
          </button>
        ) : (
          <h3 className="text-[14px] font-display font-bold text-[var(--ink)] pb-2">
            Mais detalhes
          </h3>
        )}

        {showDetails && (
          <div className="mt-3 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor={`${idPrefix}-isbn`}
                  className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
                >
                  ISBN
                </label>
                <input
                  id={`${idPrefix}-isbn`}
                  type="text"
                  value={value.isbn}
                  onChange={(e) => onChange({ ...value, isbn: e.target.value })}
                  placeholder="Ex.: 9786580309313"
                  className="soft-input"
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-language`}
                  className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
                >
                  Idioma
                </label>
                <input
                  id={`${idPrefix}-language`}
                  type="text"
                  value={value.language}
                  onChange={(e) => onChange({ ...value, language: e.target.value })}
                  placeholder="Ex.: Português"
                  className="soft-input"
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-publisher`}
                  className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
                >
                  Editora
                </label>
                <input
                  id={`${idPrefix}-publisher`}
                  type="text"
                  value={value.publisher}
                  onChange={(e) => onChange({ ...value, publisher: e.target.value })}
                  placeholder="Ex.: Todavia"
                  className="soft-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-published-year`}
                    className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
                  >
                    Ano de publicação
                  </label>
                  <input
                    id={`${idPrefix}-published-year`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={9999}
                    {...invalidProps('publishedYear')}
                    value={value.publishedYear}
                    onChange={(e) => {
                      onChange({ ...value, publishedYear: e.target.value });
                      if (invalidField === 'publishedYear') onClearInvalidField?.('publishedYear');
                    }}
                    placeholder="Ex.: 2019"
                    className={[
                      'soft-input',
                      invalidField === 'publishedYear' ? '!border-[var(--danger)]' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-total-pages`}
                    className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
                  >
                    Total de páginas
                  </label>
                  <input
                    id={`${idPrefix}-total-pages`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100000}
                    {...invalidProps('totalPages')}
                    value={value.totalPages}
                    onChange={(e) => {
                      onChange({ ...value, totalPages: e.target.value });
                      if (invalidField === 'totalPages') onClearInvalidField?.('totalPages');
                    }}
                    placeholder="Ex.: 264"
                    className={[
                      'soft-input',
                      invalidField === 'totalPages' ? '!border-[var(--danger)]' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-synopsis`}
                className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
              >
                Sinopse
              </label>
              <textarea
                id={`${idPrefix}-synopsis`}
                rows={4}
                value={value.synopsis}
                onChange={(e) => onChange({ ...value, synopsis: e.target.value })}
                placeholder="Breve descrição do Livro..."
                className="soft-input resize-y"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
