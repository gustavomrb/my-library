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

<!-- impeccable:design-map -->
Name: Biblioteca Pessoal
Colors: primary: berry-bookmark #C04F6D; secondary: botanical-sage #2B6E54; tertiary: wishlist-rose #AE3F5D; neutral: rose-petal-canvas #FAF4F6; primary: deep-mulberry #A03B56 (+18 more in the sidecar)
Fonts: Plus Jakarta Sans (display, headline, title, card-title); Inter (body, label, caption)
Type sizes: display 2.5rem, headline 1.75rem, title 1.1875rem, card-title 0.9375rem, body 0.875rem, label 0.8125rem, caption 0.75rem
Spacing: xs 4px, sm 8px, md 12px, base 16px, lg 20px, xl 24px, 2xl 32px, 3xl 40px
Radius: xs 8px, cover 11px, sm 12px, md 14px, card-sm 18px, card 22px, modal 24px, pill 9999px
North Star: "The Private Reading Salon"
Rules:
- The No-Cold-Gray Rule. Never use pure neutral gray (`#808080`, Tailwind `gray-*`, or `slate-*`) for backgrounds, borders, shadows, or text; every neutral must carry the warm plum undertone defined in `:root`.
- (+3 more)
Elevation:
- Card Ambient (`--shadow-card`): 0 6px 24px rgba(96, 44, 64, 0.06), 0 1px 2px rgba(96, 44, 64, 0.04)
- Control Subtle (`--shadow-sm`): 0 2px 8px rgba(96, 44, 64, 0.05)
- Badge Subtle (`--shadow-badge`): 0 2px 6px rgba(34, 20, 26, 0.16)
- Popover Lift (`--shadow-popover`): 0 14px 36px rgba(60, 24, 38, 0.16), 0 2px 6px rgba(60, 24, 38, 0.06)
- Modal Lift (`--shadow-modal`): 0 20px 50px rgba(34, 20, 26, 0.22), 0 4px 12px rgba(34, 20, 26, 0.08)
- Book Cover Physical (`--shadow-cover`): 0 8px 20px rgba(34, 20, 26, 0.13)
- Primary Action Glow (`--shadow-accent` / `--shadow-accent-strong`): 0 8px 20px rgba(192, 79, 109, 0.25)
- Floating Glass Dock (`--shadow-dock` / `.soft-dock`): 0 10px 30px rgba(60, 24, 38, 0.14)
Don't:
- Don't introduce dark mode surfaces, pure black shadows, or cold gray utility classes (`gray-*`, `slate-*`, `zinc-*`).
- Don't add gamification visuals—no streak flames, trophy badges, progress-goal leaderboards, or social-feed avatars.
- Don't overload cards with multiple bright accents; keep Berry Bookmark (`#C04F6D`) focused on the single primary action per view or card.
- Don't let Média externa badges visually overpower or replace the reader's own half-star Avaliação.
- Don't crowd mobile bottom content behind the floating dock—always preserve bottom clearance (`pb-28` + safe-area inset) on scrollable pages.
Components (14): Primary Button (`.soft-btn-primary`), Text Input (`.soft-input`), Status Banner (`StatusBanner`), Navigation (`AppShell`), Signature Components, Primary Button, Secondary Soft Button, Text Input, Section Tab Pill, Ownership Status Badges, Floating Mobile Dock, Soft Card, Typographic Book Cover, Progress Ring
Map: GLOSSARY.md
Full: .impeccable/design-full.md (read a section when you need its detail)
