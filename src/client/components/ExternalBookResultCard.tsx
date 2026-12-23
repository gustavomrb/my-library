import { Star } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  formatExternalRating,
  formatMetadataProviderLabel,
  type ExternalBookMetadata,
  type ExternalEdition,
  type ExternalWork,
  type MetadataProvider,
  type SearchLangFilter,
} from '@shared/metadata';
import { BookCover } from './BookCover';

interface ExternalRatingBadgeProps {
  rating: number;
  count?: number | null;
  source?: MetadataProvider | null;
  showSource?: boolean;
  prefix?: string;
  ariaLabel?: string;
  size?: 'xs' | 'sm';
  className?: string;
}

export function ExternalRatingBadge({
  rating,
  count = null,
  source = null,
  showSource = false,
  prefix,
  ariaLabel,
  size = 'xs',
  className = '',
}: ExternalRatingBadgeProps) {
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-3 h-3';
  const textClass =
    size === 'sm' ? 'px-2.5 py-1 text-[13px] gap-1.5' : 'px-2 py-0.5 text-[12px] gap-1';
  const sourceLabel = formatMetadataProviderLabel(source);
  const titleText = sourceLabel
    ? `Média externa · ${sourceLabel}`
    : 'Média externa nas bases';
  const formattedRating = formatExternalRating(rating);
  const countLabel =
    count !== null && count > 0 ? ` (${count.toLocaleString('pt-BR')} votos)` : '';
  const resolvedAriaLabel = [
    `${ariaLabel ?? 'Média externa'} ${formattedRating}${countLabel}`,
    sourceLabel,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <span
      role="img"
      aria-label={resolvedAriaLabel}
      title={titleText}
      className={[
        'inline-flex items-center rounded-full font-semibold bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)] shrink-0 tabular-nums',
        textClass,
        className,
      ].join(' ')}
    >
      <Star aria-hidden="true" className={iconClass} strokeWidth={2} />
      <span aria-hidden="true">
        {prefix ? `${prefix}: ` : ''}
        {formatExternalRating(rating)}
      </span>
      {count !== null && count > 0 && (
        <span aria-hidden="true" className="font-normal opacity-80">
          ({count.toLocaleString('pt-BR')})
        </span>
      )}
      {showSource && sourceLabel && (
        <span aria-hidden="true" className="font-medium opacity-85">
          · {sourceLabel}
        </span>
      )}
    </span>
  );
}

interface SearchLanguageToggleProps {
  value: SearchLangFilter;
  onChange: (next: SearchLangFilter) => void;
  ariaLabel: string;
  compact?: boolean;
}

export function SearchLanguageToggle({
  value,
  onChange,
  ariaLabel,
  compact = false,
}: SearchLanguageToggleProps) {
  const sizeClass = compact
    ? 'min-h-[44px] md:min-h-0 px-3 py-1 text-[12px]'
    : 'min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 text-[13px]';
  const options: { key: SearchLangFilter; label: string }[] = [
    { key: 'pt', label: 'Português' },
    { key: 'all', label: 'Todos os idiomas' },
  ];

  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex items-center gap-1.5">
      {options.map((opt) => {
        const selected = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt.key)}
            className={[
              'rounded-full font-semibold border transition-colors cursor-pointer',
              sizeClass,
              selected
                ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
            ].join(' ')}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface ExternalBookResultCardProps {
  candidate: ExternalBookMetadata;
  badge?: ReactNode;
  actions: ReactNode;
}

export function ExternalBookResultCard({
  candidate,
  badge,
  actions,
}: ExternalBookResultCardProps) {
  const metaParts: string[] = [];
  if (candidate.publisher) metaParts.push(candidate.publisher);
  if (candidate.publishedYear !== null) metaParts.push(String(candidate.publishedYear));
  if (candidate.totalPages !== null) metaParts.push(`${candidate.totalPages} p.`);
  if (candidate.language) metaParts.push(candidate.language);

  return (
    <div className="soft-card rounded-[20px] p-3.5 sm:p-4 flex items-start gap-3.5 sm:gap-4">
      <div className="w-[54px] sm:w-[64px] shrink-0">
        <BookCover
          title={candidate.title}
          authors={candidate.authors.length > 0 ? candidate.authors : ['Autor desconhecido']}
          coverUrl={candidate.coverUrl}
          coverSource={candidate.coverUrl ? 'external' : 'typographic'}
          compact
        />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--ink)] break-words">
              {candidate.title}
            </h3>
            <p className="text-[13px] text-[var(--muted)] truncate">
              {candidate.authors.length > 0 ? candidate.authors.join(', ') : 'Autor não informado'}
            </p>
          </div>

          {candidate.externalRating !== null && (
            <ExternalRatingBadge
              rating={candidate.externalRating}
              count={candidate.externalRatingsCount}
              source={candidate.externalRatingSource}
              showSource
            />
          )}
        </div>

        {metaParts.length > 0 && (
          <p className="text-[12px] text-[var(--muted)]">{metaParts.join(' · ')}</p>
        )}

        {candidate.genres.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {candidate.genres.slice(0, 4).map((genre) => (
              <span
                key={genre}
                className="px-2 py-0.5 rounded-full text-[12px] font-medium bg-[var(--soft)]/70 text-[var(--accent-dark)]"
              >
                {genre}
              </span>
            ))}
          </div>
        )}

        {badge && <div className="pt-1">{badge}</div>}

        <div className="flex flex-wrap items-center gap-2 pt-1.5">{actions}</div>
      </div>
    </div>
  );
}

interface ExternalWorkResultCardProps {
  work: ExternalWork;
  recommendedEdition: ExternalEdition;
  badge?: ReactNode;
  actions: ReactNode;
}

export function ExternalWorkResultCard({
  work,
  recommendedEdition,
  badge,
  actions,
}: ExternalWorkResultCardProps) {
  const providerLabel = formatMetadataProviderLabel(work.provider);
  const metaParts: string[] = [];
  if (work.editionsCount !== null && work.editionsCount > 0) {
    metaParts.push(
      work.editionsCount === 1 ? '1 Edição' : `${work.editionsCount.toLocaleString('pt-BR')} Edições`,
    );
  }
  if (recommendedEdition.publisher) metaParts.push(recommendedEdition.publisher);
  if (recommendedEdition.publishedYear !== null) {
    metaParts.push(String(recommendedEdition.publishedYear));
  }
  if (recommendedEdition.language) metaParts.push(recommendedEdition.language);
  if (work.externalRating === null && providerLabel) metaParts.push(providerLabel);

  return (
    <div className="soft-card rounded-[20px] p-3.5 sm:p-4 flex items-start gap-3.5 sm:gap-4">
      <div className="w-[54px] sm:w-[64px] shrink-0">
        <BookCover
          title={work.title}
          authors={work.authors.length > 0 ? work.authors : ['Autor desconhecido']}
          coverUrl={recommendedEdition.coverUrl}
          coverSource={recommendedEdition.coverUrl ? 'external' : 'typographic'}
          compact
        />
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--ink)] break-words">
              {work.title}
            </h3>
            <p className="text-[13px] text-[var(--muted)] truncate">
              {work.authors.length > 0 ? work.authors.join(', ') : 'Autor não informado'}
            </p>
          </div>

          {work.externalRating !== null && (
            <ExternalRatingBadge
              rating={work.externalRating}
              count={work.externalRatingsCount}
              source={work.externalRatingSource}
              showSource
            />
          )}
        </div>

        {metaParts.length > 0 && (
          <p className="text-[12px] text-[var(--muted)] tabular-nums">{metaParts.join(' · ')}</p>
        )}

        {work.genres.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {work.genres.slice(0, 4).map((genre) => (
              <span
                key={genre}
                className="px-2 py-0.5 rounded-full text-[12px] font-medium bg-[var(--soft)]/70 text-[var(--accent-dark)]"
              >
                {genre}
              </span>
            ))}
          </div>
        )}

        {badge && <div className="pt-1">{badge}</div>}

        <div className="flex flex-wrap items-center gap-2 pt-1.5">{actions}</div>
      </div>
    </div>
  );
}
