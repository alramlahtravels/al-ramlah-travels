---
version: "2.1"
name: "Al Ramlah Travels — Royal Midnight Petrol Teal & Champagne Gold"
description: "A single-theme, light-locked Haramain pilgrimage design system anchored to the official Al Ramlah Travels banner (public/brand/haramain-banner-bg.webp & public/logo-mark.png) — uniting Royal Midnight Petrol Teal (#0A2433 / #11374B / #071A26), Warm Canvas (#FAF9F6), Pure White Crisp Alabaster utility cards (#FFFFFF), Brushed Champagne Gold (#D4B06A), and WCAG AA Burnished Gold text (#8A6420) with unified Manrope UI and headings + tabular numerals, Marcellus (400) strictly for the AL RAMLAH brand wordmark, IBM Plex Sans Arabic / Amiri Arabic script, and Geist Mono for IATA/ART/PNR codes."

colors:
  primary: "#0A2433"
  primary-hover: "#11374B"
  on-primary: "#FFFFFF"
  gold: "#D4B06A"
  gold-text: "#8A6420"
  gold-foreground: "#071A26"
  gold-border: "#C9A55E"
  accent: "#F4E9D2"
  accent-foreground: "#0A2433"
  background: "#FAF9F6"
  card: "#FFFFFF"
  secondary: "#F3F5F6"
  foreground: "#122330"
  muted-foreground: "#4E606E"
  border: "#E1E6EA"
  input-border: "#8A99A5"
  destructive: "#B3000D"
  destructive-foreground: "#FAFAFA"
  sidebar: "#071A26"
  sidebar-foreground: "#F5F2EB"
  sidebar-primary: "#D4B06A"
  sidebar-accent: "#0F2B39"
  sidebar-border: "#153344"
  status-pending: "#92400E"
  status-pending-bg: "#FEF3C7"
  status-pending-dot: "#F59E0B"
  status-quoted: "#0369A1"
  status-quoted-bg: "#E0F2FE"
  status-quoted-dot: "#0EA5E9"
  status-approved: "#065F46"
  status-approved-bg: "#D1FAE5"
  status-approved-dot: "#059669"
  status-rejected: "#991B1B"
  status-rejected-bg: "#FEE2E2"
  status-rejected-dot: "#DC2626"
  status-cancelled: "#334155"
  status-cancelled-bg: "#F1F5F9"
  status-cancelled-dot: "#64748B"
  chart-teal: "#0A2433"
  chart-gold: "#D4B06A"
  chart-sky: "#1B7596"
  chart-amber: "#C98520"
  chart-slate: "#4E606E"

typography:
  display:
    fontFamily: "Marcellus, Georgia, serif"
    fontSize: "2rem"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "0.06em"
  headline:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  subhead:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  body:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  body-sm:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  button:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0em"
  label:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.02em"
  caption:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0em"
  mono-metric:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  mono-data:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  arabic-sacred:
    fontFamily: "Amiri, IBM Plex Sans Arabic, Noto Naskh Arabic, serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.7
    letterSpacing: "0em"

rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "18px"
  3xl: "22px"
  4xl: "26px"
  full: "9999px"

spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  3xl: "64px"

components:
  utility-strip:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.caption}"
    padding: "6px 16px"
  public-header:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body-sm}"
    height: "80px"
  admin-sidebar:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.sidebar-foreground}"
    typography: "{typography.body-sm}"
    padding: "{spacing.sm}"
  admin-topbar:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-sm}"
    height: "56px"
    padding: "0 24px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.primary}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  button-destructive:
    backgroundColor: "{colors.destructive}"
    textColor: "{colors.destructive-foreground}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "44px"
  card-surface:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: "{spacing.md}"
  card-summary-sticky:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.2xl}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "44px"
  status-badge-pending:
    backgroundColor: "{colors.status-pending-bg}"
    textColor: "{colors.status-pending}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  status-badge-quoted:
    backgroundColor: "{colors.status-quoted-bg}"
    textColor: "{colors.status-quoted}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  status-badge-approved:
    backgroundColor: "{colors.status-approved-bg}"
    textColor: "{colors.status-approved}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  status-badge-rejected:
    backgroundColor: "{colors.status-rejected-bg}"
    textColor: "{colors.status-rejected}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  status-badge-cancelled:
    backgroundColor: "{colors.status-cancelled-bg}"
    textColor: "{colors.status-cancelled}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  wizard-stepper-pill-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "6px 12px"
  whatsapp-fab:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    size: "56px"
  public-footer:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.on-primary}"
    typography: "{typography.body-sm}"
    padding: "64px 32px"
---

# Design System: Al Ramlah Travels — Sacred Haramain Luxury (`OD-15`)

## Overview

**Creative North Star: "The Haramain Sanctuary"**

Al Ramlah Travels (`سفريات الرملة`) embodies **Sacred Haramain Luxury**: a calm architectural balance between the reverence of the Two Holy Mosques, sunlit courtyard stone, and disciplined Pakistani hospitality. Rather than cold SaaS greys or flashy travel-portal clutter, every surface is anchored directly to the official Al Ramlah Travels banner (`public/brand/haramain-banner-bg.webp`) and emblem (`public/logo-mark.png`) — pairing deep nocturnal sanctuary petrol teal with brushed champagne gold and clean parchment surfaces.

The platform enforces a **single locked light theme** across all public storefront routes, interactive journey builders, admin operational hubs, transactional emails, Open Graph social cards, and printable confirmation vouchers. **Warm Canvas** (`{colors.background}` — `#FAF9F6` / `oklch(0.982 0.004 95)`) serves as the warm architectural floor so **Crisp Alabaster utility cards** (`{colors.card}` — `#FFFFFF` / `oklch(1 0 0)`), search widgets, flight schedule rows, and data tables maintain clean separation without muddy yellow tinting. **Royal Midnight Petrol Teal** (`{colors.primary}` — `#0A2433` / `#11374B` / `#071A26`) anchors authority headers, primary actions, and sanctuary hero/footer bands. **Brushed Champagne Gold** (`{colors.gold}` — `#D4B06A`) provides restrained ornamental highlights, while **Burnished Gold Text** (`{colors.gold-text}` — `#8A6420`) guarantees WCAG 2.2 AA readability wherever gold carries text on light surfaces.

**Key Characteristics:**

- **Single Light Theme Lock**: Enforced at CSS and layout root via `@custom-variant dark (&:where(.never-dark *));`, `color-scheme: light`, `forcedTheme="light"`, and `<html class="light">`.
- **Dual-Gold Contrast Split**: Ornamental Champagne Gold (`{colors.gold}` — `#D4B06A`) lives strictly on borders, stars, icons, and dark petrol backdrops; text on Warm Canvas (`#FAF9F6`) or Crisp Alabaster (`#FFFFFF`) exclusively uses Burnished Gold Text (`{colors.gold-text}` — `#8A6420` / `oklch(0.48 0.105 76)`, `>= 4.5:1` WCAG AA).
- **Unified Manrope + Wordmark-Only Marcellus Discipline**: `Manrope` (`font-heading` / `font-sans`) + `Geist Mono` (`tabular-nums`) unify all public headings, search widgets, faceted filters, flight/ticket schedule cards, hotel combination matrices, and admin tables; `Marcellus` (`400` normal weight via `--font-display`, `preload: false`) is reserved **strictly** for the `AL RAMLAH` brand wordmark; and zero nested tinted boxes-inside-boxes are permitted.
- **Two Tuned Surface Densities**: Generous `Persuade` / `Read` pacing on the public storefront and SEO spokes; crisp, high-density `Operate` workbenches across the 4-hub admin portal (`/admin/{studio,campaigns,desk,catalog,settings}`).

### Core Architectural Doctrines

**The Single Light Sanctuary Rule.** Dark mode switching and `dark:` utility overrides are strictly prohibited across the entire application. OS-level `prefers-color-scheme: dark` never inverts Warm Canvas (`#FAF9F6`) or Royal Midnight Petrol Teal (`#0A2433`) surfaces.

**The Unified Typography & Card Discipline.** All public headings (`font-heading`), search bars, faceted filters, flight/ticket schedule cards, hotel combination matrices, and admin tables MUST use `Manrope` paired with `Geist Mono` (`tabular-nums`) on flat, crisp Pure White (`#FFFFFF`) utility cards or clean hairline-separated bands (`1px` `--border`). `Marcellus` (`400`, `font-display font-normal`) is reserved **exclusively** for the `AL RAMLAH` brand wordmark (never faux-bolded). Never nest shadowed cards inside cards or tinted boxes inside tinted boxes.

**The Accessible Gold Rule.** Decorative Brushed Champagne Gold (`#D4B06A` / `oklch(0.77 0.095 82)`) achieves strong contrast on Royal Midnight Petrol Teal (`#0A2433`) and Midnight Sanctuary (`#071A26`) headers and dark cards, making it safe for text on petrol headers and dark banners, while falling below `4.5:1` on Warm Canvas (`#FAF9F6`). On light parchment or white surfaces, text and small icons MUST use Burnished Gold Text (`--gold-text` `#8A6420` / `oklch(0.48 0.105 76)` — `>= 4.5:1` WCAG 2.2 AA on both `#FAF9F6` and `#FFFFFF`).

**The Sacred Script Isolation Rule.** All Arabic religious invocations, Quranic phrases, Talbiyah, and Ziyarat Arabic titles MUST wrap in `<ArabicText>` (`lang="ar"`, `dir="rtl"`, `unicode-bidi: isolate`) so bidirectional layout and assistive screen readers render sacred text accurately without punctuation inversion.

**The Honest Tariff & Authentic Imagery Rule.** Visual pricing badges display fixed PKR totals solely for deterministic offerings (`Visa Only` and positive-priced fixed-departure group packages). Volatile multi-pillar configurations render `"Live Rate — Confirmed upon submission"`, and `0`-priced Mode B tiers render `"On Request"`. Internal wholesale SAR columns never serialize to public surfaces. Hotel galleries render real verified property photos only (never `/brand/` banners or stock mosque fallbacks), while city/hero visuals use verified locally hosted `/brand/*.webp` files.

---

## Colors

The palette derives straight from `web/app/globals.css` OKLCH definitions and `web/lib/constants/brand.ts`, calibrated for WCAG 2.2 AA text and UI component contrast (`>= 4.5:1` normal text, `>= 3.0:1` UI boundaries).

### Brand & Accent

- **Royal Midnight Petrol Teal** (`{colors.primary}` — `#0A2433` / `--primary: oklch(0.25 0.045 232)`): Authoritative brand primary sampled from the official Haramain banner. Used for primary CTAs, active stepper states, summary highlights, email headers, OG share cards, and printable verification QR codes (`> 14:1` on `#FAF9F6` and `#FFFFFF`).
- **Midnight Petrol Hover** (`{colors.primary-hover}` — `#11374B` / `--primary-hover: oklch(0.31 0.055 228)`): Interactive hover fill on primary buttons and elevated planner controls.
- **Brushed Champagne Gold (Decorative)** (`{colors.gold}` — `#D4B06A` / `--gold: oklch(0.77 0.095 82)`): Warm ornamental gold harmonized with banner calligraphy. Reserved strictly for hairlines, borders, star ratings, vector icons, and text/badges seated on Royal Midnight Petrol Teal (`#0A2433`) or Midnight Sanctuary (`#071A26`).
- **Burnished Gold Text (AA Text-Safe)** (`{colors.gold-text}` — `#8A6420` / `--gold-text: oklch(0.48 0.105 76)`): Calibrated dark burnished gold required for eyebrow pills, labels, Arabic subtitles, and highlighted microcopy over Warm Canvas (`#FAF9F6`) or Crisp Alabaster (`#FFFFFF`), maintaining `>= 4.5:1` WCAG AA contrast.
- **Gold Border & Foreground** (`{colors.gold-border}` — `#C9A55E` / `--gold-border: oklch(0.76 0.08 82)` and `{colors.gold-foreground}` — `#071A26` / `--gold-foreground: oklch(0.19 0.04 234)`): Hairline gold framing and high-contrast Midnight Sanctuary ink over gold pills and buttons.
- **Champagne Accent Wash** (`{colors.accent}` — `#F4E9D2` / `--accent: oklch(0.94 0.032 84)`): Soft warm highlight fill paired with `{colors.accent-foreground}` (`#0A2433`).

### Surface

- **Warm Canvas** (`{colors.background}` — `#FAF9F6` / `--background: oklch(0.982 0.004 95)`): Warm, sunlit resting page floor providing crisp visual separation for `#FFFFFF` search bars, flight cards, and data tables across both public and admin workspaces.
- **Pure White Utility Card** (`{colors.card}` — `#FFFFFF` / `--card: oklch(1 0 0)`): Elevated flat utility surface for search widgets, faceted filters, flight/ticket schedule cards, hotel combination matrices, interactive wizard steps, group package cards, admin Kanban cards, tables, modals, and popovers.
- **Alabaster Mist Secondary** (`{colors.secondary}` — `#F3F5F6` / `--secondary: oklch(0.96 0.006 220)`, `--muted: oklch(0.958 0.006 220)`): Recessed neutral surface for secondary buttons, inactive tab rails, and table headers without muddy yellow tinting.
- **Clean Hairline Border & Input Stroke** (`{colors.border}` — `#E1E6EA` / `--border: oklch(0.895 0.008 225)` and `{colors.input-border}` — `#8A99A5` / `--input: oklch(0.64 0.018 228)`): Crisp cool-neutral hairline dividers (`--border`) paired with `>= 3.3:1` calibrated control outlines (`--input`) satisfying WCAG 1.4.11 non-text contrast against both `#FFFFFF` and `--background`.
- **Midnight Sanctuary Petrol (Header, Footer & Admin Sidebar)** (`{colors.sidebar}` — `#071A26` / `--sidebar: oklch(0.19 0.04 234)`): Deep nocturnal sanctuary teal anchoring the sticky storefront header/footer, dark persuade hero bands, and the admin sidebar (`--sidebar-foreground: oklch(0.96 0.008 85)`, `--sidebar-primary: oklch(0.77 0.095 82)`, `--sidebar-accent: oklch(0.25 0.048 232)`, `--sidebar-border: oklch(0.26 0.038 232)`).

### Text

- **Deep Petrol Ink** (`{colors.foreground}` — `#122330` / `--foreground: oklch(0.21 0.025 232)`): Primary heading and body ink exceeding WCAG AAA on Warm Canvas (`#FAF9F6`) and Crisp Alabaster (`#FFFFFF`).
- **Muted Slate Ink** (`{colors.muted-foreground}` — `#4E606E` / `--muted-foreground: oklch(0.44 0.022 232)`): Calibrated secondary metadata ink (`>= 6.0:1` on Warm Canvas and White, staying `>= 4.5:1` across compact captions).
- **On-Petrol White** (`{colors.on-primary}` — `#FFFFFF` / `--primary-foreground: oklch(0.99 0.003 90)`): Crisp white ink over Royal Midnight Petrol Teal (`#0A2433`) and Midnight Sanctuary (`#071A26`).
- **Crimson Alert** (`{colors.destructive}` — `#B3000D` / `--destructive: oklch(0.48 0.2 27)`): Form validation errors, destructive confirmations, and overdue escalation (`>= 6.5:1` on Warm Canvas).

### Pipeline & Semantic

The quoting and booking desk standardizes on five distinct semantic pipeline stages implemented in `components/layout/status-badge.tsx`, alongside calibrated CSS status tokens (`--status-success*`, `--status-warning*`, `--status-danger*`, `--status-info*`) reused by `components/ui/badge.tsx`:

| Stage             | Key             | Badge Text (`Hex`) | Badge Fill (`Hex`) | Indicator Dot | Min Contrast | Meaning                                  |
| ----------------- | --------------- | ------------------ | ------------------ | ------------- | ------------ | ---------------------------------------- |
| **Pending Quote** | `pending_quote` | `#92400E`          | `#FEF3C7`          | `#F59E0B`     | `6.37:1`     | Request logged; awaiting desk rates      |
| **Quoted**        | `quoted`        | `#0369A1`          | `#E0F2FE`          | `#0EA5E9`     | `5.17:1`     | Itemized PKR quote dispatched            |
| **Approved**      | `approved`      | `#065F46`          | `#D1FAE5`          | `#059669`     | `6.78:1`     | Confirmed; group seats atomically locked |
| **Rejected**      | `rejected`      | `#991B1B`          | `#FEE2E2`          | `#DC2626`     | `6.80:1`     | Declined (inventory or eligibility)      |
| **Cancelled**     | `cancelled`     | `#334155`          | `#F1F5F9`          | `#64748B`     | `9.45:1`     | Withdrawn by pilgrim or expired          |

- **SLA Overdue Escalation Badge**: Applications in `pending_quote` exceeding `slaOverdueHours` (default `2` hours in `status-badge.tsx`, configurable up to `24` hours in agency settings) trigger a crimson-tinted pill (`#FEE2E2` fill, `#991B1B` text, `#DC2626` dot with `motion-reduce:animate-none` pulse) reading `SLA Overdue (Nh+)`.
- **Recharts Data Visualization Tokens**: `--chart-1` Petrol Teal (`oklch(0.25 0.045 232)`), `--chart-2` Champagne Gold (`oklch(0.74 0.105 82)`), `--chart-3` Sky Teal (`oklch(0.48 0.11 210)`), `--chart-4` Amber (`oklch(0.66 0.14 70)`), `--chart-5` Slate (`oklch(0.46 0.03 232)`).

### Gradients & Geometric Patterns

- **Haramain Lattice Watermarks**: `.bg-haramain-pattern` (`24×24px` dual radial dot lattice combining `--haramain-pattern-gold` and `--haramain-pattern-petrol` over light Warm Canvas bands) and `.bg-haramain-dark-pattern` (`28×28px` gold dot lattice via `--haramain-pattern-dark-gold` over Midnight Sanctuary footers and `"persuade-petrol"` hero stages).
- **Brushed Champagne Gold Gradient Accents**: `.text-gold-gradient` (`135deg`, `#e5cfa0` -> `#f4e6c4` -> `#b68e4e`), `.bg-gold-gradient` (`135deg`, `#d4b06a` -> `#ebd5a6` -> `#967236`), and `.border-gold-gradient` (`#d4b06a` -> `#f8f2e4` -> `#d4b06a`) reserved sparingly for hero and print accents where contrast permits.

**The Semantic Status Discipline Rule.** Never invent raw Tailwind utility colors (`bg-red-100`, `text-red-900`, `text-teal-600`, `bg-blue-600`, `text-gray-500`) for badges, error icons, or planner hints. Always route through `<StatusBadge>` or semantic CSS variables (`--primary`, `--gold-text`, `--muted-foreground`, `--status-danger*`, `--destructive`).

---

## Typography

### Font Families

Five purposefully paired Google Fonts load via `next/font/google` in `web/app/layout.tsx` (`display: "swap"`, exposing CSS variables `--font-sans`, `--font-display`, `--font-mono`, `--font-arabic-ui`, and `--font-arabic`):

1. **Manrope** (`--font-sans` & `--font-heading`, weights `400`, `500`, `600`, `700`, `800`, preloaded): Clean geometric-humanist sans carrying **all** public and admin headings (`font-heading`), search widgets, faceted filters, flight/ticket schedule cards, hotel combination matrices, body prose, navigation, buttons, form controls, and tables.
2. **Marcellus** (`--font-display`, weight `400`, `preload: false`): Classical flared serif reserved **strictly** for the `AL RAMLAH` brand wordmark (`font-display font-normal`, zero faux-bolding via `font-bold` or `font-semibold`).
3. **Geist Mono** (`--font-mono`, weights `400`, `500`, `600`, `preload: false`): Precision monospace with mandatory `tabular-nums` (`font-variant-numeric: tabular-nums`) preventing horizontal layout jitter on prices, IDs, distances, and timers.
4. **IBM Plex Sans Arabic & Amiri** (`--font-arabic-ui` `400–700`, `--font-arabic` `400`/`700`, `subsets: ["arabic"]`, `preload: false`): Reverent Naskh and modern Arabic typefaces backed in CSS by `"Noto Naskh Arabic", serif` for crisp Arabic and Urdu rendering across web and vouchers.

### Hierarchy

| Token                        | Family        | Size                 | Weight | Line Height | Tracking & Use                                                        |
| ---------------------------- | ------------- | -------------------- | ------ | ----------- | --------------------------------------------------------------------- |
| `{typography.display}`       | Marcellus     | `1.25rem` (`20px`)   | `400`  | `1.1`       | `0.06em` · Strictly `AL RAMLAH` brand wordmark (`font-normal`)        |
| `{typography.headline}`      | Manrope       | `3rem` (`48px`)      | `700`  | `1.08`      | `-0.025em` · Homepage & hub `<h1>` hero headlines (`font-heading`)    |
| `{typography.title}`         | Manrope       | `1.5rem` (`24px`)    | `700`  | `1.2`       | `-0.02em` · Section `<h2>` headings, modal & voucher titles           |
| `{typography.subhead}`       | Manrope       | `1.125rem` (`18px`)  | `600`  | `1.35`      | `-0.01em` · Builder step titles, card titles, FAQ questions           |
| `{typography.body-lg}`       | Manrope       | `1rem` (`16px`)      | `400`  | `1.6`       | `0em` · Answer-first SEO lead paragraphs (`< 60` words)               |
| `{typography.body}`          | Manrope       | `0.9375rem` (`15px`) | `400`  | `1.6`       | `0em` · Default reading copy (`65ch–75ch` max line measure)           |
| `{typography.body-sm}`       | Manrope       | `0.875rem` (`14px`)  | `400`  | `1.5`       | `0em` · Dense admin tables, form inputs, summary breakdowns           |
| `{typography.button}`        | Manrope       | `0.875rem` (`14px`)  | `600`  | `1.2`       | `0em` · Primary, secondary, and outline action labels                 |
| `{typography.label}`         | Manrope       | `0.75rem` (`12px`)   | `600`  | `1.3`       | `0.02em` · Minimum public UI text floor (`>= 12px` / `text-xs`)       |
| `{typography.caption}`       | Manrope       | `0.75rem` (`12px`)   | `400`  | `1.4`       | `0em` · Field descriptions, timestamps, SLA warnings, legal footnotes |
| `{typography.mono-metric}`   | Geist Mono    | `1rem` (`16px`)      | `600`  | `1.15`      | `-0.01em` · PKR fixed visa totals, group price tiers, KPI readouts    |
| `{typography.mono-data}`     | Geist Mono    | `0.8125rem` (`13px`) | `500`  | `1.4`       | `0em` · `ART-...` codes, E.164 phones, hotel meters, AST/PKT times    |
| `{typography.arabic-sacred}` | Amiri         | `1.25rem` (`20px`)   | `700`  | `1.7`       | `0em` · Bismillah, Talbiyah, `سفريات الرملة`, Ziyarat Arabic titles   |

### Tabular Numerals & Financial Precision

- **Mandatory `font-mono tabular-nums`**: Every PKR/SAR currency figure, application reference (`ART-YYYY-XXXX`), passport/bed/seat counter, Haram proximity distance (`50 m`, `350 m`), flight departure timestamp, phone hotline (`+92 327 4029701`), and SLA countdown timer MUST carry `font-mono tabular-nums`.
- **Right-Aligned Ledger Columns**: Admin quoting worksheets and payment tables right-align numeric amounts (`text-right font-mono tabular-nums`) so unit columns stack cleanly during live markup arithmetic.

### Sacred Arabic & Urdu RTL Isolation

- Every Arabic invocation or bilingual title MUST render inside `<ArabicText>` (`lang="ar"`, `dir="rtl"`, `unicode-bidi: isolate`, `.font-arabic`) — never bare raw Arabic strings inside LTR spans or broken JSX newlines inside parenthetical labels.

---

## Layout

### Spacing System

- **4px / 8px Spatial Rhythm**: `{spacing.xxs}` `4px` · `{spacing.xs}` `8px` · `{spacing.sm}` `12px` · `{spacing.md}` `16px` · `{spacing.lg}` `24px` · `{spacing.xl}` `32px` · `{spacing.2xl}` `48px` · `{spacing.3xl}` `64px`.
- **Card & Form Gaps**: Builder option cards and modal surfaces breathe at `16px`–`24px` internal padding (`p-4` to `p-6`); `<FieldGroup>` controls stack with `gap-4` or `gap-5`; major public marketing sections separate cleanly at `48px`–`80px` vertical rhythm (`py-10 sm:py-16`).

### Grid & Container

- **Capped Centered Measure**: Public sections center inside `max-w-7xl` (`1280px`) or `max-w-6xl` (`1152px`) with `px-4 sm:px-6 lg:px-8`; legal and reading articles constrain prose to comfortable `65ch–75ch` measures. At `1920px`, outer gutters expand while grids and line lengths stay capped.
- **Custom Journey Builder Split**: Uses a 12-column desktop grid (`lg:grid-cols-12 gap-6 sm:gap-8`): left 8 columns (`lg:col-span-8`) render the active wizard step (`WizardStepperHeader` + flat hairline-separated modules + `WizardBottomNav`), while right 4 columns (`lg:col-span-4`) pin `<LiveSummaryCard>` at `sticky top-20` on desktop (paired with a pinned compact mobile summary sheet below `lg`).
- **Fluid Grid Safeguards**: Image-bearing grids avoid overflow via `min-w-0` and `minmax(0, 1fr)`; pages prevent horizontal scrollbars (`scrollWidth <= innerWidth`) across every viewport from `320px` upward.

### Surface Modes: Public Storefront vs. 4-Hub Admin IA

#### 1. Public Storefront Shell (`web/app/(public)/layout.tsx` — `Persuade` / `Read`)

- **Midnight Sanctuary Header (`public-header.tsx`)**: `h-20` (`80px`) bar (`bg-sidebar` `#071A26` sticky on inner pages; fixed transparent transitioning to `bg-sidebar/95 backdrop-blur-xl` on `/`) pairing `public/logo-mark.png`, `AL RAMLAH` (`font-display font-normal` `Marcellus` `400`) + `TRAVELS` wordmark, 5 concise primary links + `Explore` dropdown, `Track Booking`, direct Phone/WhatsApp quick links (tagged with `data-wa-surface`), one `"Plan Custom Umrah"` gold pill button (hidden on `/custom-umrah`), and a mobile `<Sheet>` drawer below `xl`. Offline Umm al-Qura Haramain Salah schedule renders cleanly for assistive tech (`sr-only`).
- **4-Column Midnight Sanctuary Footer (`public-footer.tsx`)**: `#071A26` backdrop with `.bg-haramain-dark-pattern` lattice watermark, verified Askari 10 NAP & contact block (`data-wa-surface="footer"`), **Umrah & Departures** hub links, **Popular Flight Corridors**, **Haramain Hotels & Agency**, dynamic DB-gated accreditation strip (`DTS`, `MoRA / HGO`, `IATA`, `NTN` pills **only** when configured by `super_admin`), and canonical legal links (`/privacy`, `/terms`, `/refund-policy`, `/cancellation-charges`, `/chargeback-policy`).
- **Calm Floating WhatsApp Concierge FAB (`whatsapp-fab.tsx`)**: Fixed `bottom-6 right-6 z-30` `56×56px` circular Royal Midnight Petrol Teal (`#0A2433`) action badge with crisp Champagne Gold (`#D4B06A`) ring, zero pulsing `animate-ping` dot, hover desktop tooltip, `data-wa-surface="fab" data-wa-self-tracked="true"`, and **hidden (`null`) on `/custom-umrah`, `/contact`, `/voucher`, `/documents`, and `/quote`**.

#### 2. Admin Portal Shell (`web/app/admin/(dashboard)/layout.tsx` — High-Density `Operate`)

- **Midnight Sanctuary Petrol Sidebar (`admin-sidebar.tsx`)**: Anchored on `--sidebar` (`#071A26`) with `AL RAMLAH` (`font-display font-normal` `Marcellus` `400`), consolidated into three operational groups across five primary destinations (`D-07` retired `/admin/campaigns`):
  1. **Command Overview**: **Executive Dashboard** (`/admin`) — pipeline KPIs, overdue counts, and operational metrics.
  2. **Daily Operational Hubs**:
     - **Package & Poster Studio** (`/admin/studio` — tabs `studio`, `vault`, `packages`): Supplier inventory staging, markup rules, and direct group package / ticket publishing.
     - **Pilgrim Inbox & Quote Desk** (`/admin/desk` — tabs `pipeline` Kanban/table + `/admin/applications/[id]` quoting worksheet & payment ledger, `web_messages` website & hotel inquiries) with live combined pending/unread count badge.
  3. **Inventory & Administration**:
     - **Catalog & Suppliers** (`/admin/catalog` — tabs `hotels`, `visa`, `transport`, `ziyarat`, `flights`, `hajj`, `suppliers`, `cms`, `messages`): Full rate matrices and CMS content.
     - **Settings & Governance** (`/admin/settings` — tabs `agency`, `health`, `staff`, `audit-logs`): Askari 10 NAP & corporate IBAN verification gate, `super_admin` staff RBAC, immutable audit logs, and deep health checks.
  - Legacy direct routes (`/admin/applications`, `/admin/groups`, `/admin/hotels`, `/admin/messages`, etc.) resolve as clean server-side `redirect()` stubs into their unified hub tabs.
- **Executive Topbar (`admin-topbar.tsx`)**: Sticky `56px` Crisp Alabaster header (`bg-card border-b border-border`) housing sidebar toggle, route breadcrumb, `Search Post Ref / Price (⌘K)` trigger for the lazy-loaded `<CommandPalette>`, live SLA status pill (`All Quotes Within SLA` vs. `N Overdue Quote(s)`), notifications popover, and role-badged staff account menu.

---

## Elevation & Depth

Al Ramlah avoids harsh pure-black drop shadows. Depth comes primarily from **tonal separation** (`#FAF9F6` Warm Canvas floor -> `#FFFFFF` Crisp Alabaster Utility Card -> `#0A2433` / `#071A26` Royal Midnight Petrol Teal hero/summary bands), crisp `1px` hairline borders (`#E1E6EA` / `ring-1 ring-foreground/10`), and **petrol-tinted ambient shadows**:

| Level                    | Treatment                                                                                                | Use                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **0 — Canvas Flat**      | No shadow; separated by Warm Canvas vs. Crisp Alabaster fill or `1px` `{colors.border}`                  | Default page bands, reading guides, legal documents, flat header/spec strips         |
| **1 — Card Rest**        | `0 1px 3px 0 rgba(10, 36, 51, 0.04), 0 1px 2px -1px rgba(10, 36, 51, 0.04)` (`shadow-xs` / `shadow-2xs`) | Hotel cards, flight schedule cards, transport segment cards, KPI tiles, Kanban cards |
| **2 — Interactive Lift** | `0 10px 25px -5px rgba(10, 36, 51, 0.08), 0 8px 10px -6px rgba(10, 36, 51, 0.04)`                        | Hovered package cards, sticky `LiveSummaryCard` (`shadow-lg shadow-primary/5`)       |
| **3 — Overlay & Sheet**  | `0 20px 30px -10px rgba(10, 36, 51, 0.12)` + subtle backdrop scrim (`bg-black/10 backdrop-blur-xs`)      | Dialogs, quote drawers, mobile navigation drawer, WhatsApp FAB                       |

**The Soft Ambient Depth Rule.** Never stack heavy grey drop shadows, nest shadowed cards inside shadowed cards, or place nested tinted boxes inside tinted boxes. Utility cards rest flat on `#FFFFFF` with crisp `1px` `--border` hairlines and clean horizontal or vertical dividers.

---

## Shapes

### Border Radius Scale

Driven by `--radius: 0.625rem` (`10px`) in `web/app/globals.css`:

| Token            | CSS Formula                 | Pixel Value   | Use                                                                  |
| ---------------- | --------------------------- | ------------- | -------------------------------------------------------------------- |
| `{rounded.sm}`   | `calc(var(--radius) * 0.6)` | `6px`         | Micro tags, keyboard `<kbd>` badges, compact transit date chips      |
| `{rounded.md}`   | `calc(var(--radius) * 0.8)` | `8px`         | Form inputs, selects, buttons, tabs, dropdown menu items             |
| `{rounded.lg}`   | `var(--radius)`             | `10px`        | Standard shadcn controls, dialog close rings, logo frames            |
| `{rounded.xl}`   | `calc(var(--radius) * 1.4)` | `14px`        | Standard `Card`, planner segment/hotel cards, summary panels         |
| `{rounded.2xl}`  | `calc(var(--radius) * 1.8)` | `18px`        | `LiveSummaryCard`, `WizardStepperHeader`, modal hero callouts        |
| `{rounded.3xl}`  | `calc(var(--radius) * 2.2)` | `22px`        | SEO hub page mastheads, printable QR voucher frame, bento containers |
| `{rounded.4xl}`  | `calc(var(--radius) * 2.6)` | `26px`        | Pill-rounded `<Badge>` primitives                                    |
| `{rounded.full}` | `9999px`                    | Pill / Circle | Step pills, status badges, circular WhatsApp FAB                     |

### Sacred Geometry, Off-Site Brand Cards & Print Framing

- Architectural watermarks apply `24px`/`28px` dot-lattice patterns at subtle opacity across Warm Canvas and Midnight Sanctuary Petrol bands without competing with typography.
- **Off-Site Brand Surfaces (`og-card.tsx`, `mailer.ts`, `google-review-qr.ts`, `local-authority-kit-card.tsx`)**: All `1200×630` Open Graph cards, transactional Resend emails, and Google Review QR SVGs/placards (`#0A2433` on `#FAF9F6`) share the identical Royal Midnight Petrol Teal (`#0A2433` / `#11374B` / `#071A26`) and Brushed Champagne Gold (`#D4B06A`) identity.

---

## Components

Every UI primitive in `web/components/ui/` runs on **shadcn/ui `base-nova` over `@base-ui/react`** (`components.json`: `"style": "base-nova"`, `"iconLibrary": "lucide"`, `"rtl": false`).

### Base UI Composition Rules

- **Strict `render` Prop (NO Radix `asChild`)**: Triggers (`DialogTrigger`, `SheetTrigger`, `DropdownMenuTrigger`, `Button`) compose children via Base UI's `render` prop, passing `nativeButton={false}` whenever wrapping a `<Link>` or non-button element (`Button` infers `nativeButton={false}` automatically when `render` is supplied, and explicit `nativeButton={false}` keeps intent unambiguous).
- **Declarative Button Icons**: Icons inside `<Button>` carry `data-icon="inline-start"` or `data-icon="inline-end"` instead of manual margin classes (`mr-2` / `w-4 h-4`).
- **Semantic Card & Field Anatomy**: Cards compose `<Card>`, `<CardHeader>`, `<CardTitle>`, `<CardDescription>`, `<CardAction>`, `<CardContent>`, `<CardFooter>`; forms compose `<FieldGroup>`, `<Field>`, `<FieldLabel>`, `<FieldDescription>`, and `<FieldError>` rather than bare `div`s with `space-y-*`.

### Buttons

- **Primary (`default`)**: `#0A2433` (`bg-primary`) fill, `#FFFFFF` text, `8px`–`10px` radius (`rounded-lg` in `button.tsx` / `rounded-xl` on major planner CTAs), subtle gold border on hero/header CTAs, hover `bg-primary/80` or `#11374B` (`bg-primary-hover`), `:focus-visible` `3px` ring (`ring-ring/50`).
- **Secondary**: `#F3F5F6` (`bg-secondary`) fill with `#0A2433` text, subtle hover mix (`color-mix(in oklch, var(--secondary), var(--foreground) 5%)`).
- **Outline / Ghost / Destructive**: Transparent or Warm Canvas fill with `border-border` outline; subtle `bg-muted` hover on ghost; soft crimson tint (`bg-destructive/10 text-destructive`) on destructive actions.
- **Badge (`badge.tsx`)**: `destructive` variant maps to semantic `border-status-danger-border bg-status-danger-bg text-status-danger [a]:hover:bg-status-danger-bg/80` (zero raw `red-*` utilities).

### Cards & Interactive Builder Tiles

- **Default Card (`Card`)**: Crisp `#FFFFFF` Alabaster background, `14px` radius (`rounded-xl`), `1px` `ring-foreground/10` or `border-border` hairline, `16px` `--card-spacing`.
- **Interactive Planner Option Card**: Rests on `#FFFFFF` with `border-border` hairline; hovers to `#D4B06A` (`border-gold`) border; active/selected switches to `2px` Royal Midnight Petrol Teal border, subtle petrol tint, and primary check indicator.
- **Sticky Live Itinerary Summary Card (`live-summary-card.tsx`)**: `rounded-2xl` Alabaster card framed with `border-gold/50`, `bg-secondary` parameter recap pill box, itemized service rows, and dual-mode pricing panel (`PKR` tabular total for `Visa Only` vs. Royal Midnight Petrol Teal `"Live Rate — Confirmed upon submission"` pill for volatile services).
- **Transport Segment Card (`segment-card.tsx`)**: Displays `Leg N` petrol badge, Private/Shared/Private-Only mode toggle, transit date & distance pills, Haramain High-Speed Rail station connection callout, and conditional historical **Via Badr Detour** upgrade banner.

### Inputs & Forms

- **Control Anatomy**: `border-input` (`>= 3.3:1` contrast on Warm Canvas/White), transparent/white interior, `rounded-lg` (`10px`), `px-2.5 py-1`, `:focus-visible` petrol ring (`ring-3 ring-ring/50`), and `aria-invalid` crimson validation outline + `<FieldError role="alert">`.

### Navigation, Badges & Print Surfaces

- **Status Badges (`<StatusBadge>` + `<TabularPrice>`)**: Pill badges (`rounded-full`) combining semantic background/text pairs, a `6px` status dot, and conditional `SLA Overdue (Nh+)` alert.
- **Public Hero (`public-page-hero.tsx`)**: Supports `"persuade-petrol"` (Midnight Sanctuary `#071A26` with `.bg-haramain-dark-pattern`), `"persuade-ivory"` (Warm Canvas / Secondary band), and `"read"` (flat Warm Canvas header).
- **Signed QR Confirmation Voucher (`/voucher/[token]`)**: `rounded-3xl` printable article (`print:rounded-none print:border print:shadow-none`) crowned by a Royal Midnight Petrol Teal header, gold rule, centered `<ArabicText>` Bismillah, crisp QR verification card (`#0A2433` QR modules on `#FFFFFF` / `#FAF9F6`), and `print:hidden` action bar.

---

## Do's and Don'ts

### Do

- **Do** route all colors and fonts through `globals.css` semantic tokens (`bg-primary`, `bg-background`, `text-foreground`, `text-muted-foreground`, `text-gold-text`, `border-border`, `border-input`, `font-heading`, `font-sans`, `font-mono`, `font-arabic`), keeping `font-display font-normal` (`Marcellus` `400`) strictly on the `AL RAMLAH` brand wordmark and `font-heading` (`Manrope`) on all public headings.
- **Do** enforce **1 primary web CTA per page** (no competing primary buttons or redundant inline hero WhatsApp buttons next to primary booking/planning CTAs).
- **Do** keep the WhatsApp concierge **calm and non-pulsing** (`WhatsAppFab` with static `#0A2433` fill and gold ring, zero `animate-ping` dot), **hidden on `/custom-umrah`, `/contact`, `/voucher`, `/documents`, and `/quote`**, and tagged with `data-wa-surface` for delegated non-PII click tracking.
- **Do** use Burnished Gold (`--gold-text` / `#8A6420`) for gold-toned text or small labels on `#FAF9F6` or `#FFFFFF`, reserving `#D4B06A` strictly for borders, large icons, and text on `#0A2433` / `#071A26`.
- **Do** format every currency amount, `ART-...` code, hotel meter count, phone number, date, and SLA timer in `font-mono tabular-nums`, and keep public UI copy/micro-labels at `>= 12px` (`text-xs` minimum).
- **Do** wrap every Arabic phrase in `<ArabicText>` (`lang="ar"`, `dir="rtl"`, `unicode-bidi: isolate`).
- **Do** use Base UI `render` prop composition (with `nativeButton={false}` on non-button elements), `data-icon` button attributes, semantic `<FieldGroup>` / `<Field>` forms, and `flex gap-*` layout stacks.
- **Do** enforce `:focus-visible` rings, `prefers-reduced-motion: reduce` fallbacks, capped `max-w-7xl` containers, and `overflow-x: clip` / zero horizontal overflow across `320px`–`1920px`.

### Don't

- **Don't** render fake stock hotel photos (e.g. Unsplash mosque pictures) or `/brand/` banners (such as `/brand/og-share-1200x630.png`) in hotel cards or hotel galleries; always render verified local `/brand/*.webp` files for city/hero visuals and keep hotel galleries photo-optional when empty.
- **Don't** apply `font-bold` or `font-semibold` (faux-bolding) to `Marcellus` (`font-display`), and don't use `font-display` on headings (`H1`–`H6`) anywhere on the public storefront.
- **Don't** add a dark mode toggle, write `dark:` Tailwind classes, or allow OS dark-mode colors to invert light surfaces.
- **Don't** use Radix `asChild`, `space-x-*` / `space-y-*` utilities, raw Tailwind `red-*` / `blue-*` / `green-*` status pills outside `<StatusBadge>`, or legacy uncalibrated hardcoded hex colors outside `globals.css` semantic tokens.
- **Don't** render `transition: all`, animate layout geometry (`width`, `height`, `top`, `left`), use `100vw` width traps, nest shadowed cards inside shadowed cards, or style a single italic word inside a roman display heading.
- **Don't** use purple-to-blue gradients, emojis as UI icons, decorative status dots (`animate-ping`) lacking real state, or unrequested `font-mono` body prose.
- **Don't** fabricate regulatory license numbers (`DTS`, `MoRA`, `IATA`, `NTN`), star ratings for unrated hotels (`null` star rating never prints `"Economy"`), unverified IBANs, testimonials, review scores, or instant checkout prices on volatile/Hajj surfaces, and **don't** expose manual visa-duration selectors to pilgrims.

---

## Responsive Behavior

| Viewport Tier    | Breakpoint                    | Public Storefront & Builder                                                                                                                                            | 4-Hub Admin Portal                                                                                                    |
| ---------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Small Mobile** | `320px`–`639px`               | Single-column stacks, mobile `<Sheet>` drawer, full-width step pills (`grid-cols-2`), pinned compact summary bar below `lg`, zero horizontal overflow (`320×640`, `375×812`) | Collapsible off-canvas sidebar (`SidebarTrigger`), compact `Search` button, scrollable Kanban columns / table wrapper |
| **Tablet**       | `640px`–`1023px` (`sm`/`md`)  | 2-up package/hotel cards, horizontal `WizardStepperHeader` (`grid-cols-3` / `sm:grid-cols-4`), responsive header controls                                              | Topbar breadcrumbs + compact SLA pill (`(2h+)`), split-pane tabs in `/admin/desk` & `/admin/studio`                   |
| **Desktop**      | `1024px`–`1439px` (`lg`/`xl`) | Full 12-column builder split (`8` wizard + `4` sticky `LiveSummaryCard`), horizontal `xl:flex` primary nav, 4-column footer                                            | Persistent collapsible petrol sidebar (`icon` mode), full SLA label, multi-column `@dnd-kit` Kanban board             |
| **Wide**         | `1440px`–`1920px` (`2xl`+)    | `max-w-7xl` / `max-w-6xl` capped measure centered on Warm Canvas (`#FAF9F6`); outer margins grow cleanly without stretched reading lines                               | Fixed-width sidebar + capped/balanced workspace panels without stretched reading measures                             |

### Pilgrim Touch & Accessibility Guardrails

- Interactive buttons, primary CTAs, drawer nav links, and form fields target comfortable `44×44px` minimum touch areas (`min-h-11` / `h-11` on mobile touch targets, `min-h-6` on compact utility links where spacing prevents crowding).
- `HeroSlider` / `HomeSearchHero` lazily hydrate slides `1..N` after SSR so Slide `0` paints immediately for LCP, and auto-rotation pauses whenever `prefers-reduced-motion: reduce`, keyboard focus, or pointer hover is active.

---

## Iteration & Quality Gates

Before handing back any UI, route, or stylesheet change in `web/`, run the verified verification pipeline (targeting `.env.audit` when running DB-backed checks — never live `.env`):

1. **CDD Specification Sync**: Ensure surface behavior matches `PRODUCT.md` and visual tokens match `DESIGN.md` and `web/app/globals.css`. Run `npm run cdd:check` from `web/`.
2. **Hallmark Mechanical Anti-Slop Floor**: Run `npm run ui:lint -- <modified-files>` (wraps `.agents/skills/hallmark/scripts/sloplint.mjs`) — resolve all `FAIL` findings and resolve or document every `REFLEX` finding on new surfaces.
3. **Impeccable Design & Accessibility Audits**: Run Impeccable design-token, contrast, and pattern checks (`detect` / `audit` / `polish`) on edited UI components; confirm zero hardcoded uncalibrated colors, zero missing reduced-motion fallbacks, and clean RTL `<ArabicText>` isolation.
4. **TypeScript, ESLint & Standalone Build**: Run `npx next typegen && npm run typecheck && npm run lint && npm run build` inside `web/` (`0` errors, `0` `@ts-ignore`/`any`/`asChild`).
5. **Playwright E2E & `@axe-core/playwright` WCAG 2.2 AA**: Run `npm run test:e2e` against `.env.audit` (`J1`–`J26` covering `1440×900`, `375×812`, `320×640`, OS dark-mode light-theme lock, and `0` serious/critical Axe WCAG 2.2 AA violations).
