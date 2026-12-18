---
name: "Academic Workspace"
description: "Warm editorial, tactile, and restrained academic learning workspace with espresso-on-cream contrast and clear hierarchy."
---

## Overview

The Academic Workspace design system balances editorial calm with production clarity for returning students. Warm cream and oatmeal surfaces reduce visual fatigue during long study sessions, while high-contrast espresso cards anchor the primary action without decorative clutter, gradients, or gamified noise.

- **Style:** Warm editorial minimalism with tactile shapes, 1px hairline borders, and minimal shadows.
- **Audience:** University and independent learners resuming coursework, reviewing mistakes, and tracking concrete activity completion.

## Colors

The palette pairs a warm cream canvas (`#F7F4EE`) and oatmeal sidebar grouping (`#EDE7DC`) with crisp white content cards (`#FFFFFF`) and deep espresso (`#1F1A17`) for primary ink, active navigation, and the hero continuation card. Terracotta (`#A85A32`) is reserved for focus rings and inline links. Semantic status tokens always pair an icon with a text label.

```yaml
colors:
  canvas: "#F7F4EE"
  on-canvas: "#1F1A17"
  surface: "#FFFFFF"
  on-surface: "#1F1A17"
  surface-secondary: "#EDE7DC"
  on-surface-secondary: "#1F1A17"
  primary: "#1F1A17"
  on-primary: "#FFFFFF"
  secondary-text: "#626A78"
  muted-ink: "#4A515E"
  accent: "#A85A32"
  on-accent: "#FFFFFF"
  border: "#DDD5C7"
  success: "#2E6F40"
  success-container: "#E2F1E6"
  on-success-container: "#2E6F40"
  pending: "#8B4D0A"
  pending-container: "#FDF1DF"
  on-pending-container: "#8B4D0A"
  error: "#B91C1C"
  error-container: "#FEE2E2"
  on-error-container: "#B91C1C"
```

## Typography

Editorial display titles use **Source Serif 4** (substituting for Georgia, which is not hosted on Google Fonts, while preserving the exact 32/40 desktop and 28/34 mobile scale). All UI controls, body copy, and metadata use **Inter**, and code or formula snippets use **JetBrains Mono**. Serif is reserved strictly for editorial greetings and major page titles—never for UI labels or buttons.

Icons: Lucide

```yaml
typography:
  display-lg:
    fontFamily: "Source Serif 4"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 40px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: "Source Serif 4"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.01em
  title-sm:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  code-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop targets 1440px with a fixed 232px left navigation sidebar and a main content container capped at 1200px with 32px horizontal gutters. Tablet (768px / 1024px) and mobile (390px, 16px gutters) collapse multi-column grids to a single column and move sidebar navigation into a bottom bar or accessible drawer. All interactive targets maintain a minimum 44px height/width.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
```

## Elevation & Depth

Hierarchy relies on tonal surface stepping (`#F7F4EE` canvas, `#EDE7DC` sidebar/grouping, `#FFFFFF` cards, `#1F1A17` hero continuation card) and crisp 1px `#DDD5C7` borders rather than drop shadows. Avoid gradients, glassmorphism, or nested card-inside-card chrome.

## Shapes

Cards use a generous 16px corner radius, interactive controls (buttons, inputs, nav items) use 10px, and status badges use full pill rounding.

```yaml
rounded:
  control: 10px
  card: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are subtle (120–180ms) and limited to color, opacity, and transform. Respect `prefers-reduced-motion` and avoid decorative or looping animations.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, direct, academic, and encouraging without hype or gamification.
- **Capitalisation:** Sentence case for headings, buttons, and status labels; title case only for course/topic names.
- **Action labels:** Verb-led and specific (`Resume Attempt`, `Review 3 Mistakes`, `Open Topic`), never generic (`Submit`, `Continue`).
- **Status & metrics:** Honest, concrete counts (`9 of 15 questions`, `3 mistakes due`) with no fabricated streaks or misleading mastery percentages.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **List** → `@components/list.html` — `list-single`, `list-two-line`, `list-leading-icon`, `list-trailing-action`, `list-interactive`, `list-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
