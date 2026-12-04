# Shared visual style — Grok Bot–inspired (not a Grok / xAI / Cursor theme)

A single design spec for restyling Aba's apps so they feel like one family: dark-first, warm monochrome, quiet chrome, inverted primary buttons, and one blue used sparingly.

**This is a visual-style guide, not a brand kit.** Each app keeps its **own name, wordmark, and logo**. Do not copy, redraw, or ship the Grok slashed-ring mark, the xAI wordmark, SpaceX / SpaceXAI marks, the Cursor logo, Grok Bot avatars, or the names “Grok”, “Grok Bot”, “xAI”, “SpaceXAI”, or “Cursor” as UI chrome. Do not embed licensed Grok / xAI / Cursor font files (`xVf`, Universal Sans, Cursor Gothic, `cursorDisplay`).

Apps this spec is written for:

| App | Stack | Apply to |
| --- | --- | --- |
| fiveshare | Next.js | Entire web UI |
| su-camp-front-end | Vue 3 | Entire web UI |
| Visuad | iOS SwiftUI | Entire app; use `tokens.swift` |
| front-end-christmas | Static HTML/CSS | Page chrome, typography, cards |
| peric / Egyir | libGDX | Menus, HUD, pause/settings only — not gameplay art or level skins |

Machine-readable tokens sit beside this file: `tokens.css`, `tokens.json`, `tokens.swift`.

---

## 1. The look in one breath

Warm near-black canvas (`#181716`) with a faint brown cast, not cool blue-grey. Surfaces lift a little (`#1D1C1B`, then `#201F1D`). Type is a nearly-white warm grey (`#FCFCFC`) in a variable humanist sans. Primary actions are inverted — light fill on dark, dark fill on light — not blue pills. One accent blue (`#1084FE`) is reserved for links, focus, selection, and “on” controls. Corners are soft but not bubbly: 10px controls, 12px list rows, ~20–22px composer and message cards, full pills for chips and primary buttons. Sidebar and canvas share the same ground, split by a hairline. The mood is stark, calm, and teammate-like: a messaging app, not a dashboard or a marketing site.

Light mode exists and should follow the system when the user hasn't pinned a theme (`prefers-color-scheme`, plus `[data-theme="light"|"dark"]` / SwiftUI color scheme).

---

## 2. Branding and trademarks (required)

- Keep each product's existing name and logo. If an app has no logo, use a simple typographic wordmark in the shared typeface — never a Grok or Cursor stand-in.
- Do not use Grok / xAI / SpaceX / Cursor trademarks, mascots, or the slashed-ring mark in icons, splash screens, favicons, or store listings.
- Voice: short, sentence-case labels. No exclamation marks and no emoji in chrome. Personality can live in *content*, not in the chrome.

---

## 3. Color palette

Hex values below are **official `--gc-*` tokens** from live grok.com CSS, fetched 3 Dec 2026 (America/New_York). The official “Designing Grok Bot” product figures bind `--fig-*` to these same `--gc-*` tokens, so this is the closest published palette to the Grok Bot desktop UI.

The machine-readable copies are `tokens.css` and `tokens.json`. Do not invent extra brand colors in chrome.

### Dark (default)

| Role | Token | Hex | Official source token |
| --- | --- | --- | --- |
| Background / sidebar | `--color-bg` | `#181716` | `--gc-bg-muted`, `--gc-bg-sidebar`, `--gc-card-surface` |
| Surface (cards, inputs) | `--color-surface` | `#1D1C1B` | `--gc-card-surface-2` |
| Elevated (menus, sheets, composer) | `--color-elevated` | `#201F1D` | `--gc-bg-elevated` |
| Deeper canvas (optional) | `--color-bg-deep` | `#131211` | converted from `.dark .grok-home --card: 30 5% 7%` |
| Border / divider | `--color-border` | `#FFFFFF0F` | `--gc-border` |
| Border strong (inputs) | `--color-border-strong` | `#FFFFFF14` | `--gc-border-control` |
| Text primary | `--color-text` | `#FCFCFC` | `--gc-fg-primary` |
| Text secondary | `--color-text-secondary` | `#9E9E9E` | `--gc-fg-secondary` |
| Text muted / placeholder | `--color-text-muted` | `#858585` | `--gc-fg-tertiary` |
| Text faint | `--color-text-faint` | `#636363` | `--gc-fg-quaternary` |
| Primary button fill | `--color-primary` | `#FCFCFC` | inverted ink |
| On-primary text | `--color-on-primary` | `#181716` | canvas |
| Accent | `--color-accent` | `#1084FE` | `--gc-fg-brand` |
| Success | `--color-success` | `#00C972` | `--gc-success` |
| Warning | `--color-warning` | `#FF9800` | approximated; see section 11 |
| Danger | `--color-danger` | `#FF263C` | `--gc-palette-red` |

### Light

| Role | Token | Hex |
| --- | --- | --- |
| Background | `--color-bg` | `#F9F8F7` |
| Surface / elevated | `--color-surface`, `--color-elevated` | `#FEFEFC` |
| Tinted card | `--color-surface-tinted` | `#F2F0EE` |
| Border | `--color-border` | `#E6E5E3` |
| Text primary | `--color-text` | `#2C2C2B` |
| Primary button fill | `--color-primary` | `#2C2C2B` |
| On-primary | `--color-on-primary` | `#FEFEFC` |
| Accent | `--color-accent` | `#1084FE` |

Light washes mix a warm brown (`#2B1C00` / `#3B1400`), not black. Full light and dark values, including hover, selected, and shadows, are in `tokens.css` and `tokens.json`.

### Accent rule

Default chrome stays monochrome. Primary buttons are ink or paper, never blue. Use `#1084FE` for links, focus rings, text selection, toggles in the on state, and one accent button when a view truly needs a colored action (for example “Register on the school site”). A per-entity accent may tint that entity's cards and avatar chips only, at most a 4px edge. It must not recolor the sidebar, app bar, or primary buttons.

---

## 4. Typography

Do not embed `xVf`, Universal Sans, Cursor Gothic, or `cursorDisplay`.

- UI and body: Inter (OFL), variable. Fallback: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- iOS: SF Pro via `Font.system`. Inter is allowed if the OFL files are bundled.
- Mono: Geist Mono or IBM Plex Mono (OFL).

| Role | Size | Weight | Line height |
| --- | --- | --- | --- |
| Display | 28px | 525 | 1.15 |
| Title | 20px | 525 | 26px |
| Title small | 17px | 650 | 22px |
| Body | 15px | 425 | 24px |
| Chrome | 14px | 425 / 525 | 20px |
| Section label | 13px | 650 | 16px |
| Hint | 12px | 425 | 16px |

If Inter is not variable, map 425 to 400, 525 to 500, and 650 to 600. Sentence case for UI labels. No bold display type.

---

## 5. Radius, spacing, shadow, motion

Radius: 4, 6, 8, 10 (controls), 12 (rows), 16 (cards), 20 (event cards), 22 (composer), 24 (dialogs), 9999 (pills).

Spacing is a 4px scale: 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48. Sidebar 256px, collapsed rail 56px, row height 40px. Reading column 800px. Event grids may use up to 1120px.

Prefer hairlines over heavy shadows. Motion is 120 / 180 / 320ms, `cubic-bezier(.2, 0, 0, 1)`. Honor `prefers-reduced-motion`.

---

## 6. Icons

Lucide, outline, 16–20px, stroke 1.5–1.75, `currentColor`. No filled brand-color icons in the nav.

---

## 7. Layout

1. Left sidebar, same ground as the canvas, hairline on the trailing edge. Search and the main objects (schools and regions). Account at the bottom. Collapse to a 56px rail. On small screens, an overlay drawer.
2. Main column. One job at a time.
3. Optional right inspector for the open event.
4. Search sits in a rounded island.
5. Appearance follows the system until the user pins light or dark.

---

## 8. Components

- Primary button: inverted fill, pill, 14px weight 525. Not blue.
- Secondary / ghost: wash fill.
- Accent button: `#1084FE` fill, white text, only for the official registration link.
- Inputs: 40px, 10px radius, strong border, accent focus ring.
- Cards: surface fill, 1px border, 16–20px radius, 16px padding.
- Chips: pill, wash fill.
- Empty states: 28px sentence, then the action. No clip art.

---

## 9. Platform notes

- **fiveshare:** the live UI follows the 2021 browse boards (black field, orange italic wordmark, Fraunces and Outfit). These tokens are the previous shared system and are not imported by the app.
- **Visuad:** `tokens.swift` (`Color.gb*` and `Font.gb*`). There is no iOS target in this repository; the file sits beside the other tokens for the Visuad app to copy into its target.
- Other apps in the table use the same files. This repository only restyles fiveshare.

---

## 10. Sources

Fetched or read on 3 Dec 2026 (America/New_York). Numeric colors are the official `--gc-*` tokens from grok.com CSS linked from the design article, plus the independent product-UI type scale and radii named in the original spec. Warning yellow is approximated and is not a named `--gc-warning` token. Do not treat hover greys, the 22px island radius, or the 10px control radius as first-party named tokens. Prefer the hex values in `tokens.css` when a description and a token disagree.

## 11. Approximated

- Warning `#FF9800` / `#D77F02`.
- Dark primary hover `#FFFFFF` and pressed `#E6E5E3`.
- Type scale weights 425 / 525 / 650 and the 22px / 10px / 20px radii, from product captures rather than a named token in the CSS fetched that day.
