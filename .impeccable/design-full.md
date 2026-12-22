---
name: Biblioteca Pessoal
description: A calm, blush-tinted private reading salon where book covers are the artwork and chrome stays discreet.
colors:
  berry-bookmark: "#C04F6D"
  deep-mulberry: "#A03B56"
  blush-wash: "#FBECEF"
  botanical-sage: "#2B6E54"
  sage-mist: "#EBF5F0"
  amber-gilt: "#C9822B"
  amber-gilt-text: "#8A5612"
  gilt-cream: "#FCF4E7"
  wishlist-rose: "#AE3F5D"
  wishlist-blush: "#FBEBF0"
  crimson-ink: "#B4374C"
  rose-petal-canvas: "#FAF4F6"
  pure-paper: "#FFFFFF"
  input-vellum: "#FBF7F9"
  pressed-petal: "#F3E5EA"
  petal-hover: "#ECD7DF"
  slate-mauve: "#6A5A61"
  muted-stone: "#EFE9EC"
  ink-plum: "#1D1619"
  plum-charcoal: "#43343A"
  dusty-mauve: "#76646B"
  soft-mauve: "#7C6A71"
  cover-from: "#F3DCE4"
  cover-to: "#E7C1CE"
  cover-plum: "#3D1C28"
  cover-author: "#753D50"
  badge-favorite-heart: "#FF85A5"
  badge-star-gold: "#FFD166"
  camera-surface: "#191417"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, -apple-system, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Plus Jakarta Sans, -apple-system, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Plus Jakarta Sans, -apple-system, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.02em"
  card-title:
    fontFamily: "Plus Jakarta Sans, -apple-system, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.25
  caption:
    fontFamily: "Inter, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  xs: "8px"
  cover: "11px"
  sm: "12px"
  md: "14px"
  card-sm: "18px"
  card: "22px"
  modal: "24px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  base: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
  3xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.berry-bookmark}"
    textColor: "{colors.pure-paper}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  button-primary-hover:
    backgroundColor: "{colors.deep-mulberry}"
  button-secondary:
    backgroundColor: "{colors.pressed-petal}"
    textColor: "{colors.deep-mulberry}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.petal-hover}"
  button-ghost:
    backgroundColor: "{colors.pure-paper}"
    textColor: "{colors.plum-charcoal}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
  input-field:
    backgroundColor: "{colors.input-vellum}"
    textColor: "{colors.ink-plum}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "11.2px 13.6px"
  card-surface:
    backgroundColor: "{colors.pure-paper}"
    textColor: "{colors.ink-plum}"
    rounded: "{rounded.card}"
    padding: "20px 24px"
  pill-tab:
    backgroundColor: "{colors.pure-paper}"
    textColor: "{colors.dusty-mauve}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  pill-tab-active:
    backgroundColor: "{colors.pressed-petal}"
    textColor: "{colors.deep-mulberry}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  badge-acervo:
    backgroundColor: "{colors.sage-mist}"
    textColor: "{colors.botanical-sage}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  nav-dock:
    backgroundColor: "{colors.pure-paper}"
    textColor: "{colors.dusty-mauve}"
    rounded: "{rounded.pill}"
    padding: "5px"
  book-cover:
    backgroundColor: "{colors.pressed-petal}"
    textColor: "{colors.cover-plum}"
    rounded: "{rounded.cover}"
  progress-ring:
    backgroundColor: "{colors.pressed-petal}"
    textColor: "{colors.ink-plum}"
    size: "56px"
---

# Design System: Biblioteca Pessoal

## Overview
**Creative North Star: "The Private Reading Salon"**

Biblioteca Pessoal is designed as a calm, blush-tinted sanctuary built for one reader. Every surface, border, and shadow carries a whisper of plum and rose warmth so the interface feels closer to pressed paper and linen bookmarks than to software. Book covers are the sole visual artwork in the room; navigation, filters, and metadata stay quiet, pillowy, and unobtrusive so checking a title in a bookstore or logging a reading session takes seconds without cognitive friction.

The aesthetic is light-mode only and strictly personal. It deliberately rejects social-feed chrome, gamified streak counters, trophy badges, loud neon accents, and sterile cold-gray dashboards. Warmth appears gently at real reading milestones—a filled half-star rating, a completed progress ring, a saved note—while everyday utility remains composed and effortless.

**Key Characteristics:**
- **Blush-tinted light neutrality:** Every neutral surface, ink tone, hairline border, and ambient shadow is subtly steeped in plum and rose rather than pure neutral gray.
- **Covers as artwork:** Book covers hold the richest color and sharpest physical drop shadow, supported by a composed typographic fallback when artwork is unavailable.
- **Softly lifted & pillowy geometry:** Pure white cards float over a rose-petal canvas with generous corner radii (18px–24px) and warm ambient elevation.
- **Decoupled semantic cues:** Distinct, calm color pairings separate ownership (**Acervo** in Botanical Sage, **Lista de desejos** in Wishlist Rose, **Não possuo** in Slate Mauve) from reading progress and **Avaliação** (Amber Gilt).

## Colors
A warm, literary light-mode palette anchored by rose-berry accents over blush-tinted paper neutrals, paired with restrained botanical and gilt semantic tones.

### Primary
- **Berry Bookmark** (`#C04F6D` / `--accent`): Primary calls to action (white text, 4.58:1), active progress rings and bars, favorite hearts, and focus indicators (`--accent-ring`: `rgba(192, 79, 109, 0.22)`).
- **Deep Mulberry** (`#A03B56` / `--accent-dark`): Hover state for primary actions, active navigation and tab text, and all small interactive text links over `--bg`, `--surface`, `--soft`, and `--desejos-bg` (5.29:1–6.45:1 contrast).
- **Blush Wash** (`#FBECEF` / `--accent-tint`): Soft background tint for active favorite pills and subtle error banners.

### Secondary
- **Botanical Sage** (`#2B6E54` / `--acervo-fg`) & **Sage Mist** (`#EBF5F0` / `--acervo-bg`): Exclusively marks books in **Acervo** (owned) and positive confirmation banners.
- **Amber Gilt** (`#C9822B` / `--star`), **Amber Gilt Text** (`#8A5612` / `--star-fg`), & **Gilt Cream** (`#FCF4E7` / `--star-bg`): Reserved for personal half-star **Avaliação** fills (`--star` on white, 3.13:1) and high-contrast compact rating badges (`--star-fg` on `--star-bg`, 5.62:1).

### Tertiary
- **Wishlist Rose** (`#AE3F5D` / `--desejos-fg`) & **Wishlist Blush** (`#FBEBF0` / `--desejos-bg`): Marks books in **Lista de desejos** (distinct from primary action buttons).
- **Slate Mauve** (`#6A5A61` / `--naopossuo-fg`) & **Muted Stone** (`#EFE9EC` / `--naopossuo-bg`): Quiet neutral pairing for **Não possuo** ownership status.
- **Crimson Ink** (`#B4374C` / `--danger`): Destructive actions and inline error text.

### Neutral
- **Rose-Petal Canvas** (`#FAF4F6` / `--bg`): Global page background and PWA theme color.
- **Pure Paper** (`#FFFFFF` / `--surface`): Primary elevated card, sidebar, dialog, and control surface.
- **Input Vellum** (`#FBF7F9` / `--surface-input`): Resting fill for form inputs before focus lifts them to Pure Paper.
- **Pressed Petal** (`#F3E5EA` / `--soft`) & **Petal Hover** (`#ECD7DF` / `--soft-hover`): Active navigation pills, secondary soft buttons, progress ring tracks, icon wells, and skeleton placeholders.
- **Ink Plum** (`#1D1619` / `--ink`) & **Plum Charcoal** (`#43343A` / `--ink-2`): Primary headings, titles, and secondary strong body text.
- **Dusty Mauve** (`#76646B` / `--muted`) & **Soft Mauve** (`#7C6A71` / `--muted-soft`): Author names, subtitles, inactive nav items, and tertiary calendar/disabled metadata (≥ 4.65:1 on Rose-Petal Canvas and ≥ 5.05:1 on Pure Paper).
- **Typographic Cover Palette**: Gradient from `--cover-from` (`#F3DCE4`) to `--cover-to` (`#E7C1CE`), paired with **Cover Plum** (`#3D1C28` / `--cover-ink`) titles and **Cover Author** (`#753D50` / `--cover-author`) attributions.
- **Overlay & Camera Tokens**: Dark badge glass (`--badge-dark-bg`: `rgba(29, 22, 25, 0.78)` with `--badge-star-fg`: `#FFD166`), favorite badge glass (`--badge-favorite-bg`: `rgba(29, 22, 25, 0.68)` with `--badge-favorite-fg`: `#FF85A5`), light badge/dock glass (`--badge-light-bg`: `rgba(255, 255, 255, 0.90)`), cover progress track (`--cover-progress-track`: `rgba(29, 22, 25, 0.32)`), and barcode scanner viewport (**Camera Surface** `#191417` / `--camera-surface`, `--camera-scrim`: `rgba(25, 20, 23, 0.75)`, `--camera-frame-mask`: `rgba(25, 20, 23, 0.38)`).
- **Plum Hairlines & Scrims**: Subtle structural dividers (`rgba(130, 74, 92, 0.10)` / `--border` and `rgba(130, 74, 92, 0.18)` / `--border-strong`), semantic banner borders (`--border-success`: `rgba(43, 110, 84, 0.16)`, `--border-danger`: `rgba(180, 55, 76, 0.16)`), dock border (`--border-dock`: `rgba(192, 79, 109, 0.15)`), and warm plum modal scrims (`--scrim`: `rgba(29, 22, 25, 0.35)` and `--scrim-strong`: `rgba(29, 22, 25, 0.60)`).

### Named Rules
**The No-Cold-Gray Rule.** Never use pure neutral gray (`#808080`, Tailwind `gray-*`, or `slate-*`) for backgrounds, borders, shadows, or text; every neutral must carry the warm plum undertone defined in `:root`.
**The Semantic Axis Rule.** Reserve Botanical Sage (`#2B6E54`) strictly for **Acervo** and success states, Wishlist Rose (`#AE3F5D`) for **Lista de desejos**, and Amber Gilt (`#C9822B`) for **Avaliação**—never reuse semantic ownership colors for unrelated decorative accents.

## Typography
**Display Font:** `Plus Jakarta Sans`, falling back to `-apple-system, sans-serif` (weights 500–800). Geometric yet warm with tight negative tracking that gives headings, book titles, and big counters an editorial poise.
**Body Font:** `Inter`, falling back to `-apple-system, sans-serif` (weights 400–700). Crisp, highly legible humanist sans tuned for small Portuguese metadata, synopses, and one-handed mobile scanning.

### Hierarchy
- **Display** (`700`, `36px` mobile / `40px` desktop, `1` line-height, `-0.03em` tracking): Large quiet metrics such as the **Páginas lidas** counter; always paired with `tabular-nums`.
- **Headline** (`700`, `25px` mobile / `28px` desktop, `1.2` line-height, `-0.03em` tracking): Top-level page titles (`Olá, Leitora`, `Biblioteca`, `Recomendações`).
- **Title** (`700`, `18px–21px`, `1.3` line-height, `-0.02em` tracking): Section headers (`Lendo agora`, `Adicionados recentemente`), empty-state prompts, and modal headings.
- **Card Title** (`700`, `13px–16px`, `1.35` line-height, `-0.01em` tracking): Book titles in grids (`13px–13.5px`), compact lists (`13.5px–14.5px`), and active reading cards (`15.5px–16px`); clamped to 2 lines in grids and truncated in single-row lists.
- **Body** (`400`, `13.5px–15px`, `1.5` line-height): Reading impressions, **Anotações**, empty-state descriptions (constrained to `44ch–54ch` measure), and input values (`15px`).
- **Label** (`600`, `12.5px–14px`, `1.25` line-height): Navigation links, section tab pills, button copy, and form field labels.
- **Caption** (`500`, `11px–12.5px`, `1.3` line-height): Author lines, reading status metadata, filter counts, and cover overlay badges (`10px–10.5px`).

Miniature typographic fallback cover text (`7px` compact title and `9.5px–10px` standard author) is artwork-only inside `aria-hidden="true"` layers and intentionally excluded from the UI type ramp; see **Signature Components → Book Cover (`BookCover`)**.

### Named Rules
**The Tabular Figures Rule.** Apply `tabular-nums` to all live counters, page progress readouts, percentages, and half-star scores so numbers never jitter during updates.

## Layout
A responsive two-shell architecture anchored by a fixed left sidebar on desktop and a floating frosted-glass dock on mobile, keeping single-column focus and generous breathing room.

- **Shell & Container:** On viewports `< 768px`, content renders full-width with `16px` horizontal padding (`px-4`), `20px` top padding, and `112px` bottom clearance (`pb-28`) above the floating dock (plus `env(safe-area-inset-bottom)`). At `768px` (`md`) and above, a sticky `244px` Pure Paper sidebar anchors the left edge while `<main>` expands up to `1120px` max-width with `40px` horizontal padding (`md:px-10`) and `32px` top padding.
- **Breakpoints:** Standard Tailwind responsive tiers—`sm` (`640px`), `md` (`768px`, mobile-to-desktop shell switch), `lg` (`1024px`), and `xl` (`1280px`).
- **Book Grid Density:** `3` columns on mobile (`gap: 12px`), `4` at `sm`, `5` at `lg`, and `6` at `xl` (`gap: 20px` from `sm` upward). Horizontal carousels (`Lendo agora`, `Adicionados recentemente`) use native `snap-x snap-mandatory` scrolling with `12px–14px` gaps.
- **Vertical Rhythm:** Page-level sections stack at `20px–24px` (`space-y-5` / `space-y-6`); inner card blocks stack at `16px–20px`; tight control groups and filter bars use `8px–12px` gaps.

## Elevation & Depth
Surfaces are **softly lifted & pillowy**: pure white cards float gently above the Rose-Petal Canvas using warm plum-tinted ambient shadows paired with hairline borders, while book covers carry a crisper physical shadow to read as tangible objects.

### Shadow Vocabulary
- **Card Ambient (`--shadow-card`):** `0 6px 24px rgba(96, 44, 64, 0.06), 0 1px 2px rgba(96, 44, 64, 0.04)` — Default elevation for `.soft-card` sections, reading cards, compact list containers, and modals.
- **Control Subtle (`--shadow-sm`):** `0 2px 8px rgba(96, 44, 64, 0.05)` — Low lift for toolbar selects, filter toggles, sync pill, active calendar day, and mobile utility icon buttons.
- **Badge Subtle (`--shadow-badge`):** `0 2px 6px rgba(34, 20, 26, 0.16)` — Crisp warm shadow for cover overlay chips instead of default Tailwind `shadow-sm`.
- **Popover Lift (`--shadow-popover`):** `0 14px 36px rgba(60, 24, 38, 0.16), 0 2px 6px rgba(60, 24, 38, 0.06)` — Floating menus and calendar popovers.
- **Modal Lift (`--shadow-modal`):** `0 20px 50px rgba(34, 20, 26, 0.22), 0 4px 12px rgba(34, 20, 26, 0.08)` — Deep warm shadow for high-focus modal surfaces such as the barcode scanner.
- **Book Cover Physical (`--shadow-cover`):** `0 8px 20px rgba(34, 20, 26, 0.13)` — Stronger, deeper plum-black shadow giving every 2:3 book cover tactile weight off the page.
- **Primary Action Glow (`--shadow-accent` / `--shadow-accent-strong`):** `0 8px 20px rgba(192, 79, 109, 0.25)` (desktop sidebar CTA & skip link) and `0 10px 24px rgba(192, 79, 109, 0.36)` (mobile floating `+` button) — Soft berry halo reserved strictly for the primary "Adicionar Livro" trigger.
- **Floating Glass Dock (`--shadow-dock` / `.soft-dock`):** `0 10px 30px rgba(60, 24, 38, 0.14)` combined with `--badge-light-bg` (`rgba(255, 255, 255, 0.90)`) and `backdrop-filter: blur(18px)` — Keeps mobile navigation hovering cleanly above scrolling covers.

### Named Rules
**The Warm Shadow Rule.** Shadows must always be tinted with plum (`rgba(96, 44, 64, ...)` or `rgba(34, 20, 26, ...)`)—never cold black `rgba(0, 0, 0, ...)`—so lifted cards never muddy the blush canvas.

## Shapes
Generous, pillowy corners define the tactile feel across every scale, with concentric nesting between outer cards and inner controls.

- **Containers & Cards:** Primary `.soft-card` panels use `22px` corners; compact list containers use `20px`; shortcut tiles use `18px`; dialogs and the login card use `24px` (`26px` top corners on mobile bottom sheets).
- **Controls & Inputs:** Buttons, `.soft-input` fields, sort selects, and icon wells standardize on `12px` (`14px` on the full-width sidebar CTA; `9px` inner segments inside `12px` segmented toggles).
- **Book Covers:** Fixed `2:3` aspect ratio with `11px` corners (`--radius-cover`) and `overflow: hidden`.
- **Pills & Floating Chrome:** Full pill (`9999px`) for section tabs, ownership badges, rating chips, sync status indicators, and the mobile frosted-glass navigation dock + circular `48px` add button.
- **Borders:** `1px` Plum Hairline (`--border`) on cards and secondary buttons; `1.5px` stronger hairline (`--border-strong`) on form inputs to keep field edges unmistakable on mobile screens.

## Components

### Primary Button (`.soft-btn-primary`)
Warm, confident berry-filled trigger for primary actions (`Adicionar Livro`, `Entrar`, `Marcar como Lido`).
- **Anatomy:** `12px` radius (`14px` in sidebar CTA), Berry Bookmark (`#C04F6D`) fill, Pure Paper (`#FFFFFF`) text in `Plus Jakarta Sans` `600`, `10px 16px` padding (`12px 16px` for full-width submit).
- **States:** Hover deepens to Deep Mulberry (`#A03B56`) over `140ms ease`; disabled drops to `0.6` opacity with `not-allowed` cursor.

### Secondary & Ghost Buttons
Tactile, low-friction triggers for supporting actions (`Atualizar progresso`, `Anotar`, `Limpar filtros`).
- **Secondary Soft:** `12px` radius, Pressed Petal (`#F3E5EA`) fill, Deep Mulberry (`#A03B56`) `600` text, hover deepens to Petal Hover (`#ECD7DF`).
- **Surface Ghost:** `12px` radius, Pure Paper (`#FFFFFF`) fill, Plum Charcoal (`#43343A`) `600` text, `1px` `--border` (or `--border-strong`), hover washes to Rose-Petal Canvas (`#FAF4F6`).

### Text Input (`.soft-input`)
Softly recessed vellum field that brightens to crisp paper on focus.
- **Anatomy:** Full width, `12px` radius, `1.5px solid var(--border-strong)`, Input Vellum (`#FBF7F9`) fill, Ink Plum (`#1D1619`) `15px` text, `11.2px 13.6px` padding.
- **States:** Focus transitions (`140ms ease`) border to Berry Bookmark (`#C04F6D`) and fill to Pure Paper (`#FFFFFF`).

### Section Tab Pills & Filter Chips
Compact, pill-shaped (`9999px`) selectors for **Biblioteca** sections (`Todos`, `Acervo`, `Lista de desejos`, `Prateleiras`, `Séries`) and toggleable filters (`Favoritos`).
- **Anatomy:** `6px 14px` padding, `13px` `600` text, optional count pill (`11.5px`).
- **States:** Inactive uses Pure Paper fill, Dusty Mauve text, and `1px` `--border`; active shifts to Pressed Petal (`#F3E5EA`) fill with Deep Mulberry (`#A03B56`) text and translucent white count pill (`rgba(255, 255, 255, 0.75)`).

### Ownership & Rating Badges
Scannable semantic pills and cover overlays that keep ownership, personal rating, and external rating visually distinct.
- **Ownership Pills:** Full pill (`9999px`) with `25%`-opacity matching border—**Acervo** in Sage Mist / Botanical Sage, **Lista de desejos** in Wishlist Blush / Wishlist Rose, **Não possuo** in Muted Stone / Slate Mauve.
- **Cover Overlay Badges:** Compact `9999px` frosted chips floating at cover corners with `--shadow-badge`—personal rating in dark plum glass (`--badge-dark-bg`) with `--badge-star-fg` (`#FFD166`) star, favorite heart in `--badge-favorite-bg` with `--badge-favorite-fg` (`#FF85A5`) fill, and **Média externa** in quiet light glass (`--badge-light-bg`, `--border-strong`) with Dusty Mauve text so it never competes with personal ratings. Reading progress bar tracks on covers use `--cover-progress-track`.

### Status Banner (`StatusBanner`)
Calm, inline feedback strip (`12px` radius, `10px 14px` padding, `13px` `500` text, `1px` tinted border) with three semantic tones: `success` (Sage Mist / Botanical Sage), `info` (Pressed Petal / Plum Charcoal), and `error` (Blush Wash / Crimson Ink).

### Navigation (`AppShell`)
Dual-mode navigation tailored to desktop browsing and one-handed mobile use.
- **Desktop Sidebar:** `244px` sticky Pure Paper column with `1px` right hairline, brand mark in a `32px` Pressed Petal rounded square, vertical `12px`-radius nav items, and a bottom-pinned `Adicionar Livro` CTA + `Configurações` link.
- **Mobile Floating Dock:** Centered `.soft-dock` frosted-glass pill (`5px` inner padding, `backdrop-filter: blur(18px)`) showing icon + label only for the active route, paired alongside a detached `48px` circular Berry Bookmark `+` button with soft berry glow.

### Signature Components
- **Book Cover (`BookCover`):** `2:3` aspect ratio, `11px` radius, `--shadow-cover`. When no image exists or loading fails, renders a typographic book jacket on a soft rose gradient (`linear-gradient(160deg, var(--cover-from) 0%, var(--cover-to) 100%)`) topped by a `22px × 3px` Berry Bookmark accent rule (`10px × 2px` in `compact` mode), `Plus Jakarta Sans` bold title in Cover Plum (`var(--cover-ink)`), and author in Cover Author (`var(--cover-author)`). **Artwork-only micro-type exception:** the inner text layers are `aria-hidden="true"` beneath a `role="img"` wrapper (`aria-label="Capa tipográfica de …"`), so standard covers use `12px–13px` titles with `9.5px–10px` author lines, and `compact` thumbnails (`36px–42px` wide in compact lists, inline search, shelf/series previews, and shelf pickers) scale down to `7px` titles with the author omitted. These sizes are scoped strictly to `BookCover` and waived via inline `impeccable-disable-next-line design-system-font-size` comments—never reuse them for UI copy.
- **Progress Ring (`ProgressRing`):** Circular SVG ring (`50px–58px`, `4.2px–4.5px` rounded stroke) with Pressed Petal track, Berry Bookmark progress arc (`200ms ease-out` stroke transition), and centered `Plus Jakarta Sans` `tabular-nums` percentage.
- **Half-Star Rating (`StarRatingInput`):** Five `24px–28px` custom SVG stars split into left/right half-star hit targets, filling from Pressed Petal to Amber Gilt (`#C9822B`) with live hover preview and one-tap clear.
- **Modal / Bottom Sheet (`Dialog`):** Responsive dialog that slides up as a bottom sheet (`26px` top radius) on mobile and centers (`24px` radius, `460px` max-width) on `sm+` over a warm plum `var(--scrim)` (`rgba(29, 22, 25, 0.35)`) `blur(2px)` scrim (or `var(--scrim-strong)` for the barcode scanner).

## Do's and Don'ts

### Do:
- **Do** preserve the warm plum-tinted neutral scale (`#FAF4F6`, `#FFFFFF`, `#F3E5EA`, `#1D1619`, `#76646B`) and plum-tinted shadows across all new surfaces.
- **Do** let book covers provide the primary visual color on screen, and fall back to the typographic gradient cover whenever artwork is missing or offline.
- **Do** keep `Plus Jakarta Sans` for headings, book titles, buttons, and big metrics, and `Inter` for body copy, metadata, and form controls.
- **Do** maintain clear visual separation between personal **Avaliação** (Amber Gilt / dark glass badge) and **Média externa** (quiet light glass badge).
- **Do** ensure comfortable mobile touch targets (at least `36px–48px` height on primary/dock actions) and visible `2px` Berry Bookmark focus rings (`focus-visible:ring-[var(--accent)]`) for keyboard navigation.
- **Do** use exact canonical PT-BR terminology from `GLOSSARY.md` on every button, tab, badge, and empty state.

### Don't:
- **Don't** introduce dark mode surfaces, pure black shadows, or cold gray utility classes (`gray-*`, `slate-*`, `zinc-*`).
- **Don't** add gamification visuals—no streak flames, trophy badges, progress-goal leaderboards, or social-feed avatars.
- **Don't** overload cards with multiple bright accents; keep Berry Bookmark (`#C04F6D`) focused on the single primary action per view or card.
- **Don't** let **Média externa** badges visually overpower or replace the reader's own half-star **Avaliação**.
- **Don't** crowd mobile bottom content behind the floating dock—always preserve bottom clearance (`pb-28` + safe-area inset) on scrollable pages.
