# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A single individual reader ("a leitora") in Portuguese (PT-BR) managing her own personal book library across mobile (iOS Safari PWA and Android Chrome) and desktop browsers.

- **Situations & jobs:**
  - **In a bookstore (often with weak or no signal):** quickly check whether a book is already in the **Acervo** or **Lista de desejos**, or scan an EAN-13 barcode to catalog a newly bought book on the spot.
  - **Daily reading:** update **Progresso de leitura** (page or percentage) and capture **Anotações** (thoughts or quotes) in seconds.
  - **Finishing or pausing/abandoning a book:** record **Avaliação** (half-star score and/or private impression), **Favorito**, or **Motivo de abandono** without friction.
  - **Organizing & discovering:** browse the **Biblioteca** by **Prateleiras** and **Séries**, track **Páginas lidas**, and discover new books via **Recomendações**.

## Product Purpose

Deliver a fast, welcoming, reliable private PWA for a single reader to catalog **Livros** effortlessly, track ongoing reading and private reflections, organize her **Acervo**, **Lista de desejos**, **Prateleiras**, and **Séries**, and discover new reads with minimal or zero operating cost.

Success means frictionless capture (text search, camera barcode scan, manual offline entry, or 1-tap save from **Recomendações**), instant offline lookup in bookstores, total privacy over free-text reflections, and zero social or gamification clutter.

## Positioning

- **Strictly private single-reader library:** built for one person (`ALLOWED_EMAIL` gate), with no public signup, social feeds, followers, reading clubs, or gamification/badges.
- **Offline-first by default:** IndexedDB mirror + FIFO *outbox* (last-write-wins with client UUIDs) + cached covers allow browsing, editing progress, writing **Anotações**, and manual cataloging without a network connection.
- **Strict AI privacy boundary:** **Recomendações** send only structured signals (`título`, **Autores**, **Gêneros**, half-star rating, **Favorito**, **Estado de leitura**, **Motivo de abandono**, language) to the LLM. Free-text **Anotações**, **Avaliação** impression text, **Prateleira** names, and **Média externa** are never sent to LLMs or used as taste signals.
- **Independent ownership and reading axes:** **Situação de posse** (`No acervo`, **Lista de desejos**, `Não possuo`) and **Estado de leitura** (`Não iniciado`, `Lendo`, `Pausado`, `Lido`, `Abandonado`) never mutate each other automatically.

## Operating Context

- **Devices & environments:** mobile-first installable PWA (iOS Safari and Android Chrome) plus desktop web browser; frequently used one-handed during reading sessions or in physical bookstores with unreliable connectivity.
- **External data & tools:** Hardcover GraphQL API as the primary source for metadata, **Média externa** (work-level rating + vote count + source), and **Séries** / known missing volumes; BrasilAPI (`cbl`), Google Books, and Open Library as fallbacks and PT-BR synopsis resolvers; Gemini 2.5 Flash-Lite behind a pluggable `LlmProvider` exclusively for **Recomendações**; JSON export (`/api/export`) for full user-owned backups.

## Capabilities and Constraints

- **Confirmed capabilities:**
  - Private email/password auth (90-day sliding session, no public signup, no SMTP password recovery — emergency reset via `pnpm cli:reset-password`).
  - Cataloging via text search (PT-BR default + "all languages" toggle), EAN-13 camera barcode scanner (with "Save and scan next"), manual entry (title + at least 1 **Autor**), cover replacement (external search, client-compressed upload to Vercel Blob, or typographic fallback), and 1-tap saving from **Recomendações**.
  - Reading lifecycle with preservation rules (`Lido` optional wrap-up, `Abandonado` 6-chip reason preserving progress, `Lido → Lendo` informal reread preserving **Avaliação**/**Favorito**/**Anotações**, `Abandonado → Lendo` preserving progress and **Anotações**, `→ Não iniciado` confirmation before clearing **Avaliação**/**Favorito**), plus **Páginas lidas** tracking.
  - **Biblioteca** views (`Todos`, **Acervo**, **Lista de desejos**, **Prateleiras**, **Séries**), instant accent/case-insensitive search, 7 combined filters, 5 sort modes, **Prateleira** batch book management, **Série** tracking with missing known volumes and orphan cleanup, and full JSON export.
  - **Recomendações** ("Para você" + "Porque você leu [Livro X]"), requiring at least 3 signaled books, post-validated against external book APIs, excluding all library books and silently dismissed items.
- **Durable constraints & explicit exclusions:**
  - Single-user private access only; no multi-user or social features.
  - Light mode only (no dark mode in current scope).
  - No annual reading goals/challenges, badges, gamification, loan tracking, separate reread history, bulk Goodreads/Skoob/CSV import, full-text search inside **Anotações**, dedicated **Autor**/**Gênero** pages, mood-based recommendation prompts, or manual drag-and-drop ordering inside **Prateleiras**.
  - Strictly online features (external search, ISBN lookup, cover search/upload, generating new **Recomendações**, refreshing **Séries**, server JSON export) must fail calmly when offline while preserving cached views and offline cataloging.
  - **Canonical terminology:** all UI copy, schemas, and code must follow `GLOSSARY.md` (**Biblioteca**, **Acervo**, **Lista de desejos**, **Prateleira**, **Livro**, **Autor**, **Série**, **Gênero**, **Formato**, **Situação de posse**, **Estado de leitura**, **Progresso de leitura**, **Páginas lidas**, **Avaliação**, **Média externa**, **Favorito**, **Motivo de abandono**, **Anotação**, **Recomendação**).

## Brand Commitments

- **Name:** `Biblioteca Pessoal` (installable PWA name and short name are environment-configurable via `VITE_APP_NAME` and `VITE_APP_SHORT_NAME`).
- **Voice & tone:** calm, warm, and discreet in Portuguese (PT-BR) — warm at reading milestones (such as finishing a **Livro**), quiet and unobtrusive in everyday use.
- **Assets:** existing PWA app icons in `public/` (`icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`).

## Evidence on Hand

- `GLOSSARY.md` — canonical PT-BR domain vocabulary and forbidden synonyms.
- `docs/spec/mvp.md` — full MVP specification, business rules, data model, offline strategy, and acceptance criteria.
- `docs/adr/0001-hardcover-como-provedor-primario-de-metadados-e-series.md` — decision record establishing Hardcover as primary metadata, **Média externa**, and **Série** provider (and removing Gemini from **Série** detection).
- Existing full-stack PWA implementation in `src/` with unit, API, and Playwright E2E test suites in `tests/`.
- **Do not fabricate:** there are no public user testimonials, press quotes, customer logos, or usage benchmarks.

## Product Principles

1. **Zero-friction capture and lookup:** recording a reading update, note, or newly discovered book should take seconds — including offline in a bookstore.
2. **Private reflection stays private:** free-text **Anotações**, **Avaliação** impressions, and **Prateleira** names belong strictly to the reader and never leave for external AI or social feeds.
3. **Calm, non-gamified reading companion:** celebrate real reading milestones gently without streaks, badges, goals, or social pressure.
4. **Canonical, unambiguous language:** use the exact PT-BR domain terms in `GLOSSARY.md` and keep ownership strictly decoupled from reading status.
5. **Graceful degradation at minimal cost:** rely on offline cache, typographic fallbacks, and clean provider fallbacks so the library remains dependable on free-tier infrastructure.

## Accessibility & Inclusion

- Target standard **WCAG AA** color contrast across all light-mode surfaces, text, badges, and interactive states.
- Full keyboard navigation and clear focus states for desktop use.
- Comfortable mobile touch targets suitable for one-handed phone use.
