---
name: LiveMemory
description: Live Pulse — dark navy personal concert log with cyan focus and pink Going.
colors:
  canvas: "#081020"
  surface: "#111827"
  surface-alt: "#1F2937"
  border: "#263042"
  foreground: "#F9FAFB"
  muted: "#9CA3AF"
  going: "#FF4D8A"
  going-foreground: "#000000"
  focus: "#00D4FF"
  attended: "#9CA3AF"
  destructive: "#F87171"
typography:
  sans:
    fontFamily: "Public Sans, sans-serif"
  display:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  display-sm:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  meta:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.35
  label:
    fontFamily: "Public Sans, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.08em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  full: "9999px"
spacing:
  page-x: "16px"
  page-x-md: "24px"
  list-gap: "10px"
  chrome-safe: "88px"
  row-gap: "16px"
  action-gap: "8px"
components:
  button-primary:
    backgroundColor: "transparent"
    textColor: "{colors.going}"
    rounded: "{rounded.full}"
    height: "44px"
    padding: "0 24px"
  choice-chip:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 14px"
  choice-chip-selected:
    backgroundColor: "{colors.going}"
    textColor: "{colors.going-foreground}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 14px"
  attendance-going:
    backgroundColor: "transparent"
    textColor: "{colors.going}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 8px"
  attendance-attended:
    backgroundColor: "transparent"
    textColor: "{colors.attended}"
    rounded: "{rounded.full}"
    height: "24px"
    padding: "0 8px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
  concert-row:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  list-tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 14px"
  list-tab-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "44px"
    padding: "0 13px"
---

# Design System: LiveMemory (Live Pulse)

## Overview

**Creative North Star: "The Live Pulse Stage"**

LiveMemory should feel like a dark streaming music product, not a spreadsheet and not a social network. The canvas is deep navy; type is bright and scannable; cards lift slightly above the canvas; chrome frosts at the thumb. Without album art on list surfaces, contrast and type do the work imagery would do in a Tidal- or Spotify-family home.

Chroma is sparse and intentional: pink Going (`#FF4D8A`) for attendance and primary actions; cyan (`#00D4FF`) only for focus rings and active chrome. Most of the UI stays navy / white / muted. Do not invent a second brand or rainbow of badge colors.

**Key Characteristics:**

- Navy canvas `#081020` with navy surfaces `#111827` / `#1F2937`
- Cyan focus and selected chrome only; pink for Going / primary meaning
- Public Sans throughout; generous titles over dense rows
- `lm-*` primitives in `app/assets/css/main.css` as the implementation source of truth
- Frosted glass nav and sheets; flat tonal layering instead of card drop shadows

## Colors

Sparse dual-accent palette on a navy stage: pink carries Going meaning; cyan carries focus and selection.

### Primary

- **Going Pink** (`#FF4D8A`): Attendance Going, outline primary CTAs, filter chips, selected option chips (`--ui-primary` / `going-500`).
- **Going Ink** (`#000000`): Text on filled Going / selected choice chips.

### Secondary

- **Focus Cyan** (`#00D4FF`): `:focus-visible` rings, active nav (`aria-current="page"`), selected `.lm-list-tab` border. Never a second Going color.

### Neutral

- **Canvas** (`#081020`): Page background (`--bg`, `--ui-bg`).
- **Surface** (`#111827`): Cards, sheets, chrome wells (`--surface`).
- **Surface Alt** (`#1F2937`): Date stacks, concert-row wells (`--surface-alt`, `--well` mixes).
- **Border** (`#263042`): Card and chip outlines (`--border`).
- **Foreground** (`#F9FAFB`): Titles and primary text (`--fg`).
- **Muted** (`#9CA3AF`): Meta, Attended chips, quiet labels (`--muted`).

### Named Rules

**The Two Hues Rule.** Pink means Going / primary action. Cyan means focus / active chrome. No other brand hues as component colors (violet may appear only as a decorative atmosphere stop, never as a chip or button token).

**The Sparse Chroma Rule.** Most UI stays navy / white / muted. Pink appears as sparse touches by role (outline CTA, neon Going badge, filled select chip), never as a filled page theme.

## Typography

**Body Font:** Public Sans (`--font-sans`). Clean neo-grotesque; tabular nums on dates and year headings.

### Hierarchy

- **Display** (700, 34px, −0.02em): Event / hero titles.
- **Display SM** (700, 24px): Secondary page titles.
- **Title** (600, 16px): Card and row titles (artist / Event name).
- **Body** (400, 15px): Supporting copy.
- **Meta** (400–600, 13px): Place, time, stage, quiet labels.
- **Label** (600, 11px, wide tracking): Sheet eyebrows, date-stack weekday/month.

## Layout

Mobile-first column capped at `--max-w: 768px` with `--page-x: 16px` (24px from 768px up). Bottom glass chrome needs `--chrome-safe: 88px` content padding. List rhythm uses ~10px gaps between cards; concert rows use 16px internal gap and 8px action gaps. Prefer single-column Operate layouts; avoid dashboard grids on personal log surfaces.

## Elevation & Depth

Flat tonal layering: canvas → surface → surface-alt / well. No ambient card drop shadows. Depth comes from 1px borders, glass (`backdrop-filter` on nav and sheets), and restrained Going glow on confirmed Going attendance chips only (`0 0 8px` at ~40% alpha; dropped under reduced motion).

**Shadow Vocabulary**

- **Going chip glow:** `0 0 8px #FF4D8A66` — confirmed Going attendance only.
- **Elsewhere:** none; use border and surface steps.

## Shapes

Corners are soft but not playful: 12px for rows/tabs/chips, 16px for cards and form panels, 24px for glass chrome, full pills for attendance chips and icon buttons (44×44 header icons). Borders are 1px `--border` by default; selected list tabs use a 2px cyan border; primary outline CTAs use a 2px Going border.

## Components

**Glass nav (`.lm-chrome`)** — Frosted bottom bar (desktop left rail). Active item: cyan glyph/label plus cyan ring tint. Add is a Going outline circle. Targets include Home, Souvenirs, Concerts, Add, optional Assistant, Profile.

**Cards (`.lm-card`)** — Surface fill, 1px border, 16px radius. Interactive cards lighten the border on hover; focus uses cyan outline tokens.

**Concert row (`.lm-concert-row`)** — Well background, 12px radius, 16px gap; trailing actions in `.lm-concert-actions`.

**Attendance chips** — 24px pills. Confirmed Going: hollow pink + glow. Confirmed Attended: muted outline. Unset: dashed pink outline showing the next-state word (Going or Attended). Focus rings use cyan.

**List tabs (`.lm-list-tab`)** — 44px; selected state is 2px cyan border with faint cyan wash — not pink.

**Option / filter chips** — Selected option chips fill Going pink with black label. Filter chips stay hollow pink / dashed pink.

**Sheets (`.lm-sheet-shell`, `.lm-form-panel`)** — Navy glass, cyan field focus, pink outline primary. Drag handle eyebrow on sheet head.

**Date stack (`.lm-date-stack`)** — Compact calendar block on surface-alt; large variant for heroes/headers.

**Sound wave (`.lm-sound-wave`)** — Fixed atmospheric backdrop using cyan and pink glows; paused under reduced motion. Decorative only (`pointer-events: none`).

## Do's and Don'ts

### Do:

- **Do** keep Live Pulse tokens (`--bg`, `--surface`, `--focus`, Going `#FF4D8A`) and `lm-*` primitives when extending UI.
- **Do** use cyan only for focus rings and active/selected chrome.
- **Do** use pink for Going meaning, outline primary CTAs, and selected choice chips.
- **Do** honor `prefers-reduced-motion` for atmosphere and Going glow.
- **Do** route non-trivial compositions through Design before workers ship UI.

### Don't:

- **Don't** invent a new palette, font stack, or card language outside Live Pulse.
- **Don't** use cyan as a Going / primary fill or pink as the active-nav color.
- **Don't** nest cards inside cards or add decorative radial halos that fight scan.
- **Don't** wire `npx impeccable detect` into CI without an explicit later decision.
- **Don't** draw held product chrome (friends, tickets, photos, discovery search, filled glowing primary as default Save).
