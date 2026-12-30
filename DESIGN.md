# DESIGN.md — AlcoNote

How AlcoNote looks, moves and feels. Written for AI design/coding agents
(Google Stitch DESIGN.md format) and for humans.

> **Source of truth = the code.** Every value below is copied from
> `proto/shared.jsx` (`THEMES`, `MOTION`, `CAT_DEFAULT`, primitives),
> `proto/stats.jsx` (`Card`, `StatCell`, `StatSection`…) and
> `proto/stats-charts.jsx` (`CHART`). If this file and the code disagree,
> the code wins — fix this file. `tools/tests/unit-design-doc.test.js`
> enforces it for `THEMES`, `MOTION`, the font stacks and `CAT_DEFAULT`
> (every token documented, every full value identical).
>
> **Split of responsibilities.** This file = *what it looks like* (values,
> scales, intent). `CLAUDE.md` § « Direction artistique » = *how to code it*
> (hooks, primitives, static checks) — it does not repeat the values.
>
> **Never write a literal colour in a component.** The values below are here
> so you can *understand* the system; in code, always go through `T.*`,
> `catColor()` / `catBg()`, `bacZoneColor()`, `MOTION.*`, `CHART.*`.

---

## 1. Visual Theme & Atmosphere

**A warm, quiet notebook for the evening.** AlcoNote is a personal drinks
journal (French UI) used mostly at night, in bars, one-handed, often a bit
tipsy. The design answers that context:

- **Warm, low-glare darkness.** Dark theme = espresso background with ivory
  ink; light theme = cream paper with brown-black ink. Every neutral is
  slightly warm (OKLCH hue 50–85, chroma ≤ 0.014). Never pure black, never
  cold grey.
- **One amber light.** A single amber accent (the colour of beer in a glass)
  marks what is actionable or live: the "+" button, the active tab, my blood
  alcohol (BAC) pill, star ratings. Everything else stays neutral, so the
  accent always means something.
- **Editorial numbers.** Key figures use *Instrument Serif italic*, like a
  hand-written note in a journal; tabular data uses Geist Mono; everything
  else is Geist. Calm text, expressive numbers.
- **Native-feeling motion.** Sheets slide up from the bottom, pages push in
  from the right, everything follows the finger. No bounce or overshoot, and
  nothing flashy.
- **Data that is honest.** Charts never invent, clip or overlap; when there
  is no data, the UI says so in a muted italic serif sentence.

Keywords: *warm · nocturnal · editorial · tactile · calm · precise*.

---

## 2. Color Palette & Roles

Colours are **OKLCH** (perceptually uniform: same L = same perceived
lightness across hues). Tokens live in `THEMES.dark` / `THEMES.light` and
are read through the mutable proxy `T`.

### 2.1 Neutrals (surfaces & ink)

| Token | Dark | Light | Role |
|---|---|---|---|
| `bg` | `oklch(16% 0.008 50)` | `oklch(98% 0.006 85)` | App background, tab bar, sheet body |
| `surface` | `oklch(20% 0.01 55)` | `oklch(100% 0 0)` | Sections (`StatSection`) |
| `surface2` | `oklch(24% 0.012 55)` | `oklch(96% 0.006 85)` | Cards, stat blocks, inputs, secondary buttons |
| `surface3` | `oklch(28% 0.014 55)` | `oklch(93% 0.008 80)` | Sub-blocks inside a card |
| `rule` | `oklch(30% 0.01 55)` | `oklch(90% 0.008 80)` | Every border and divider (1 px) |
| `ink` | `oklch(96% 0.008 85)` | `oklch(22% 0.012 55)` | Primary text, key figures |
| `ink2` | `oklch(78% 0.008 80)` | `oklch(38% 0.01 60)` | Secondary text, values in rows, legends |
| `muted` | `oklch(55% 0.008 70)` | `oklch(52% 0.008 65)` | Micro-labels, hints, icons at rest |
| `scrim` | `rgba(0,0,0,0.65)` | `rgba(40,30,20,0.35)` | Overlay veil behind sheets |
| `metaColor` | `#100c0a` | `#faf8f4` | sRGB twin of `bg` for `<meta theme-color>` only |
| `shadow` | `0 60px 120px rgba(0,0,0,0.5)` | `0 20px 60px rgba(60,40,20,0.12)` | Reserved — not consumed today; dialogs use `DIALOG_SHADOW` |

Elevation is expressed by **stepping up the surface ladder**
(`bg → surface → surface2 → surface3`), not by shadows.

### 2.2 Accent & semantic colours

| Token | Dark | Light | Role |
|---|---|---|---|
| `accent` | `oklch(72% 0.15 65)` | `oklch(50% 0.15 50)` | Amber — primary action, active state, *my* data, ratings |
| `accentInk` | `oklch(16% 0.008 50)` | `oklch(100% 0 0)` | Text/icon on a solid accent fill |
| `accentSoft` / `accentSoftBorder` | `30% 0.04 65` / `38% 0.05 65` | `95% 0.04 65` / `85% 0.08 65` | Tinted chip/pill backgrounds (my BAC pill) |
| `accent2` | `oklch(68% 0.14 30)` | `oklch(48% 0.18 30)` | Warm red-orange secondary (soft-danger text) |
| `good` | `oklch(72% 0.10 155)` | `oklch(55% 0.12 155)` | Green — the *friend* side (favourite friend's BAC, Compare right side), sober zone |
| `goodSoft` / `goodSoftBorder` | same L/C as `accentSoft`, hue 155 | idem | Friend pill background (same visual weight as amber) |
| `deltaPos` / `deltaPosBg` | `78% 0.16 155` / `28% 0.05 155` | `42% 0.14 155` / `95% 0.04 155` | Δ% badge, increase |
| `deltaNeg` / `deltaNegBg` | `74% 0.20 30` / `28% 0.06 30` | `48% 0.20 30` / `95% 0.04 30` | Δ% badge, decrease |
| `dangerBg` | `oklch(45% 0.18 25)` | `oklch(45% 0.18 25)` | Red layer revealed behind a row swiped to delete (Historique) |
| `dangerBtn` / `dangerBtnInk` | `oklch(55% 0.20 25)` / white | idem | Destructive confirm button |
| `dangerSoftBg` / `dangerSoftBorder` | `35% 0.10 25 / 0.15` / `45% 0.15 25 / 0.4` | idem | Error notice, soft-danger button |
| `bacWarn` / `bacDanger` | `72% 0.16 60` / `68% 0.20 25` | `58% 0.16 55` / `54% 0.20 25` | BAC chart zones (> 200 mg/L / > 500 mg/L) |
| `medalGold` / `medalGoldSoft` | `oklch(80% 0.14 85)` / `oklch(30% 0.05 85)` | `oklch(58% 0.13 85)` / `oklch(95% 0.05 90)` | Leaderboard podium, 1st (text/dot, soft background) |
| `medalSilver` / `medalSilverSoft` | `oklch(80% 0.01 250)` / `oklch(30% 0.01 250)` | `oklch(55% 0.01 250)` / `oklch(94% 0.006 250)` | Podium, 2nd |
| `medalBronze` / `medalBronzeSoft` | `oklch(70% 0.11 50)` / `oklch(29% 0.05 50)` | `oklch(52% 0.11 50)` / `oklch(94% 0.03 55)` | Podium, 3rd |

Light-theme accents are **darkened** so they still pass WCAG AA (≥ 4.5:1)
as text on cream.

### 2.3 Category palette

Each drink category owns a hue. Defaults (`CAT_DEFAULT`):

| Category | Hue | Chroma |
|---|---|---|
| Bière | 80 (golden) | 0.16 |
| Vin | 15 (wine red) | 0.18 |
| Spiritueux | 300 (violet) | 0.14 |
| Cocktail | 180 (teal) | 0.13 |
| Autre | 240 (blue) | 0.10 |

- Foreground: `oklch(L c hue)` with L = `dark_l` (~70–72) in dark mode,
  `light_l` (~48–55) in light mode → `catColor(name)`.
- Background tint: dark `oklch(bg_l% c·0.5 hue)`, light
  `oklch(94% c·0.25 hue)` → `catBg(name)`.
- Unknown names get a **deterministic hashed hue** (chroma 0.12), so a custom
  category is stable across reloads.
- The user can override **only the hue** (twelve swatches, `CAT_HUES`). Lightness and
  chroma stay from the system to keep the harmony.

### 2.4 Colour rules

- One amber per screen region. Amber = *me / act now*; green = *my friend /
  OK*; red = *danger / irreversible*. Don't swap these meanings.
- Category colour tints the **dot, icon and chip** of a category item,
  never a whole surface.
- Text in a chart legend stays in ink (`ink2`), never tinted by the series.

---

## 3. Typography Rules

Three families, self-hosted in `assets/fonts/` (`fonts.css`, OFL licences alongside):

| Token | Stack | Use |
|---|---|---|
| `fontSans` | `"Geist", ui-sans-serif, system-ui, sans-serif` | Default: UI text, labels, buttons, inputs |
| `fontSerif` | `"Instrument Serif", "Times New Roman", serif` — **italic** | Screen titles, key figures, expressive empty states |
| `fontNum` | `"Geist Mono", ui-monospace, monospace` + `tabular-nums` | Every tabular number: volumes, %, mg/L, times, dates, durations, Δ% |

Scale (px — it's a dense mobile UI, so sizes are small and precise):

| Role | Font | Size | Weight | Tracking | Notes |
|---|---|---|---|---|---|
| Screen title (header) | Serif italic | 20 | 400 | — | e.g. « Catégories » |
| Key figure (`StatCell`) | Serif italic | 22 | 400 | −0.3 to −0.4 | `lineHeight: 1` |
| Donut centre value | Serif italic | 20 | 400 | — | `CHART.font.centerValue` |
| Body / input | Sans | 14 | 400 | −0.1 | |
| Primary button | Sans | 13 | 600 | 0.1 | |
| Section title (`StatSection`) | Sans | 12.5 | 500 | 0.2 | |
| Pill / chip | Sans | 12 | 400 (500 active) | −0.1 | |
| Stat row | Sans 11 + Mono value | 11 | 400 | 0.1 | |
| Section subtitle | Sans | 10.5 | 400 | 0.1 | `muted` |
| **Micro-label** | Sans | 9.5–10 | 500 | 0.3 (field labels 1.4) | `UPPERCASE`, `muted` |
| Tab label | Sans | 10 | 400 (600 active) | 0.2 | |
| Δ% badge | Mono | 9.5 | 600 | 0 | |
| Chart ticks / refs / tooltip | Mono | 9 / 8.5 / 10 | — | — | `CHART.font` |

Rules: `<button>` and `<input>` inherit the font (`fontFamily: 'inherit'`).
Never put a number in the sans font if it sits in a column or updates live.

---

## 4. Component Stylings

Always **reuse** these primitives; extend them with props instead of
creating a look-alike.

### Containers

- **`StatSection`** — collapsible section: `surface`, radius **16**,
  `1px solid rule`, header ≥ 46 px with title 12.5/500, optional subtitle and
  chip, then a 12 px chevron on the right (rotates −90° when closed). Content
  sits directly in the section (`4px 14px 14px`), no card inside the card.
- **`Card`** — `surface2`, radius **14**, padding 14, `1px solid rule`.
- **`StatCell`** — `surface2`, radius **12**, padding `12px 10px`, left
  aligned; serif 22 figure above a 9.5 px uppercase muted label, then the
  `DeltaBadge`. With `onSelect` it is a toggle that drives the chart below:
  selected = `accentSoft` fill + `accent` border.
- **`Meter`** — 6 px bar, radius 99, `surface3` track: rankings and
  current / previous comparisons.
- **`MoreButton`** — accent text, 44 px high, unfolds what comes second
  (« Voir tout (n) » / « Réduire »).
- **`StatRow`** — label (muted) ↔ value (Mono, `ink2`), 11 px, separated
  by a **dashed** top rule.
- **`ScopeChip`** — small tag on any card whose content ignores the selected
  period (« En direct », « 12 derniers mois »).

### Buttons

- **Primary** — `background: accent`, `color: accentInk`, radius 12,
  padding 14, 13/600, glow `0 4px 18px accent@0.4`, no border.
- **Secondary** — `surface2`, `ink2`, `1px solid rule`, radius 12, 13/400.
  Typical footer: `[Annuler flex 1] [Enregistrer flex 2]`.
- **Danger** — `dangerBtn` fill + `dangerBtnInk`; soft variant uses
  `dangerSoftBg` / `dangerSoftBorder` with `accent2` text.
- **Icon button (header)** — 38 × 38, radius 12, `surface2`, rule border.
- **Ghost** — `...ghostButton` (transparent, no border, padding 0,
  inherits font/colour).
- **« + » of the tab bar** — 56 × 46, radius 14, `accent` fill, no glow,
  centred **inside** the bar (middle of five equal columns). Nothing floats
  over content. Open: `surface2`, rule border, `ink`, icon turned 45° (×).
- **Add panel** — slides up from behind the bar, `bg`, top radius 22,
  padding 18, gap 10: one 54 px `accent` button (Boisson, or « Boisson dans
  Vin »), then three 72 px `surface2` tiles (Repas, Vomi, Éthylotest).
- **Size pill** (`QuickAddButton text`) — « 25 cL + »: 40 px high, radius 12,
  `surface2`, Mono 12 `ink`, amber plus. One tap = one drink.
- **`Pill`** (filters, period) — radius 99, padding `8px 12px`, 12 px;
  rest = transparent + rule border + `ink2`; active = **inverted** (`ink`
  background, `bg` text) — not amber.
- **`Segmented`** — exclusive choice between 2–4 views of the same data:
  `surface2` track, radius 12, 40 px segments, active = inverted like `Pill`.
- **Stats view tabs** (also the session page) — 44 px, 13 px text, active = `ink` 600 with a 2 px
  `accent` underline. The period row below fills the active one in `accent`.

### Historique and session page

- **Ink figures** — a session is drawn in `ink` (white in dark, near-black in
  light) over a `surface3` area; colour is kept for meaning only: the peak dot
  (level) and the drinks (category). Stats keeps its own colours.
- **Session card** — `surface`, radius 16, rule border, serif italic title 20,
  Mono range 11; **selected** (picked in the calendar) = `ink` border. Same
  ring for a day of the Journal and for calendar days (2 px).
- **Selected tile** on the session page (`StatCell ink`) = `surface3` + `ink`
  border, not amber, to match its figures.
- **Who with** — 52 px round serif initials, 5 per row; chosen = `ink` fill and
  a 20 px amber check. « Autre » and « Avec qui ? » are dashed (`muted`).
- **Editable title** — serif italic 30, underlined, no box; the placeholder is
  the date the session is currently called.

### Categories tab

- **Rail** — horizontal row of 62 px columns: 52 × 52 tile, radius 14,
  `catBg` / `catColor` glyph 24, label 11 px. Selected = 2 px ring in the
  category colour + label `ink` 600. First tile « Toutes » on `surface2`,
  last one « Nouvelle » dashed. Side padding 13 so tiles align at 18.
- **Drink list** — one `surface` block, radius 16, rows split by `rule`:
  name 14.5/500, Mono 11 meta (« 5,2° · 46 verres »), size pills on the right,
  or on their own full-width line from three sizes.
- **Category sheet** — live 64 px preview next to the name (serif italic 22),
  twelve hue swatches (`CAT_HUES`, 28 px dot, `ink` ring when selected), 5 × 3
  icons; the selected icon is painted in the **chosen** hue.

### Status & data atoms

- **`BacPill`** — `accentSoft` (me) or `goodSoft` (favourite friend)
  background, 6 px glowing dot, Mono 11/600 value in mg/L. `compact`
  variant (10 px, radius 8) when two are stacked; the header slot stays
  **38 px high** whatever happens.
- **`DeltaBadge`** — radius 99, Mono 9.5/600, arrow icon 9 px, green up /
  red down / muted flat (< 0.5 %). Always **in the flow under the label**,
  never absolutely positioned over a value.
- **`Stars`** — 5 stars, filled = `accent`, empty = `rule`; touch cell
  padded to ≥ 22 px.

### Forms

- **`FieldGroup`** — 10 px uppercase muted label (tracking 1.4, margin 7),
  field below, 14 px between groups.
- **Input** (`inputBaseStyle()`) — `surface2`, `1px solid rule`, radius 12,
  padding `12px 14px`, 14 px, `ink`.
- **`NumberField`** for every number (decimal keypad, accepts `,` and `.`);
  `CategoryChips`, `UnitToggle` (cL / L / EcoCup), `RatingField`,
  `TimeField` (**native** time picker — never a custom wheel), native date.

### Overlays

- **Bottom sheet** — `bg`, top radius **22**, slides up its full height,
  drag-to-dismiss, separate fading scrim.
- **Drawer** (Paramètres) — from the left. **Page** (friend, session) —
  pushes from the right.
- Dialog shadow `0 30px 60px rgba(0,0,0,0.5)` (`DIALOG_SHADOW`).
- **Confirm** via `Confirm.ask({ title, message, confirmText, danger })`;
  **Toast** via `Toast.show(msg, { undo })`.

### Icons

Line icons, 24-unit viewBox, `stroke="currentColor"`, **stroke 1.6**
(1.8–2 for tiny glyphs such as close/plus/check), round caps and joins.
Rendered via `<SvgIcon icon={Ic.xxx} size={N} />`; usual sizes 12–20.
New icon ⇒ add it to `Ic`, never inline an `<svg>`.

### Charts

All charts come from `stats-charts.jsx` primitives, geometry from the frozen
`CHART` spec: Mono ticks 9 px; grid 0.6 px dashed `2 3`; semantic dashes
(future `5 4`, forecast `2 3`, threshold `3 3`, reference `4 4`…); lines 1.8 px, past BAC
2.4 px; bars at 68 % width, radius 2, stacked by category with a 1.5 px gap when
the parts matter. Single Y axis, labels thinned so that
**no two texts ever overlap**, scrub + `ChartTooltip` (no HTML overlay),
legend only from 2 series. BAC zones: `good` < 200 < `bacWarn` < 500 <
`bacDanger` mg/L. Calendar heatmap = `accent` at 5 alpha bands
(0 / .28 / .5 / .72 / 1).

---

## 5. Layout Principles

- **Portrait phone only.** Single column, full width; landscape is blocked
  (orientation lock + "rotate your device" veil). On desktop the app sits in
  a centred phone frame. Never design a screen that needs width.
- **Shell:** header (safe-area top + 14 px, 18 px sides; menu button · serif
  title · BAC pill stack) → scrolling tab content → bottom tab bar with the
  « + » in its middle (`bg`, top rule, amber 20 × 3 px indicator with glow, safe-area bottom).
- **Spacing scale (even numbers only):** 4 · 6 · 8 · 10 · 12 · 14 · 16 ·
  18 · 22. Default inner padding 12–14, gap between sections 14.
- **Radius scale:** 99 (pills, badges) · 12 (inputs, buttons, mini stats,
  icon buttons) · 14 (cards, « + », category tiles) · 16 (sections) · 22
  (sheet top).
- **Touch targets** ≥ 40–44 px (calendar cells `minCell: 44`); small
  visuals get padded hit areas.
- Tabs are persistent (kept mounted); long lists render progressively.

---

## 6. Depth & Elevation

Mostly **flat**: depth = surface step + 1 px `rule` border.

| Level | Treatment |
|---|---|
| 0 Page | `bg` |
| 1 Section | `surface` + rule border |
| 2 Card / stat / input | `surface2` + rule border |
| 3 Sub-block | `surface3` |
| Primary button | coloured glow of the accent itself, not a grey shadow |
| Overlay (sheet, dialog) | `scrim` veil + `DIALOG_SHADOW` |

"Live" things glow softly: the BAC dot (`0 0 8px`), the active-tab
indicator. Use glow only for live state, not for decoration.

---

## 7. Motion

Single source: **`MOTION`**.

| Token | Value | Use |
|---|---|---|
| `fast` | 180 ms | **Every exit** |
| `base` | 220 ms | Micro-entrances, list items |
| `page` | 300 ms | Page push (friend, session) |
| `sheet` | 340 ms | Sheet / drawer travel |
| `stagger` | 38 ms | Delay between list items (first 12 only) |
| `pulse` | 1000 ms | One beat while waiting (locating) |
| `ease` | `cubic-bezier(.2,.6,.2,1)` | Neutral |
| `easeOut` | `cubic-bezier(.32,.72,0,1)` | What **arrives** (fast start, soft landing) |
| `easeIn` | `cubic-bezier(.4,0,1,1)` | What **leaves** |
| `press` | scale 0.97, in 90 ms / out 260 ms | Tap feedback (`usePressScale`, CSS-driven) |

Rules: animate only `transform` and `opacity`; **no bounce**; gestures
follow the finger 1:1 and decide on release (position + velocity); exits
restart from the current position; theme switch is a cross-fade; every
animation respects `prefers-reduced-motion`. `haptic()` only at the moments
that matter.

---

## 8. Do's and Don'ts

**Do**
- Use `T.*` tokens, `catColor()`/`catBg()`, `MOTION`, `CHART` — always.
- Put key numbers in serif italic, tabular numbers in Geist Mono.
- Use uppercase 10 px muted micro-labels above values.
- Reuse `Card`, `StatCell`, `StatSection`, `StatRow`, `DeltaBadge`,
  `Pill`, `Stars`, `BacPill`, `SvgIcon`, form primitives.
- Say when something is empty, out of period (`ScopeChip`) or hidden.
- Make every one-tap add undoable (toast « Annuler »).
- Check both themes; call `useTheme()` / `useCatPalette()` in memoised
  components that read tokens.

**Don't**
- Hard-code `#hex`, `rgb()` or `oklch()` in a component.
- Inline an `<svg>`; use `<input type="number">`; use `window.confirm`.
- Use odd paddings (13 px) or new radii outside the scale.
- Add a second accent colour, gradients on surfaces, or grey drop shadows on
  cards.
- Bounce, overshoot, or animate `width`/`height`/`left`.
- Draw overlapping chart labels, a double Y axis, or values on every bar.
- Copy another brand's visual identity.

---

## 9. Responsive Behavior

- Target: phones 360–430 px wide, portrait. Charts measure their real width
  (`ChartAutoWidth`), square charts cap with `maxWidth`.
- Below 360 px, the facts of the drink sheet that don't fit (the rating) wrap to
  a second line, 12 px below. Stars never shrink.
- Safe areas: `env(safe-area-inset-top/bottom)` on header, tab bar.
  iOS status bar style = `default` (opaque, tinted by `theme-color`).
- Virtual keyboard: sheets pin to the visible viewport and shrink; the
  focused field scrolls into view; top dialogs never move.
- Page zoom is disabled (the map keeps its own pinch-zoom).
- Wide screens: same single column in a centred phone frame — no
  multi-column layout.
- Map height ≤ `min(45vh, 320px)` so the page always stays scrollable.

---

## 10. Agent Prompt Guide

Paste-ready brief for generating new AlcoNote UI:

> Build this screen for **AlcoNote**, a French mobile PWA drinks journal
> (React 18 UMD, inline styles, no CSS framework). Warm nocturnal notebook
> aesthetic: espresso background (light theme: cream), ivory ink, a single
> **amber** accent for actions and "my" live data, **green** for a friend.
> Use only tokens from `T` (`bg`, `surface`, `surface2`, `surface3`,
> `rule`, `ink`, `ink2`, `muted`, `accent`, `accentInk`, `good`…), category
> colours via `catColor(name)` / `catBg(name)`. Fonts: Geist for UI,
> *Instrument Serif italic* for titles and key figures (22 px, tracking
> −0.3, line-height 1), Geist Mono for every tabular number. Micro-labels:
> 10 px uppercase, tracking 0.3, `muted`. Compose with `StatSection`
> (radius 16), `Card` (14), `StatCell` (12), `StatRow`, `DeltaBadge`,
> `Pill`, `BacPill`, `SvgIcon` + `Ic`, `FieldGroup`, `NumberField`.
> Borders are always `1px solid T.rule`; spacing in even steps (4–22);
> depth via surface steps, not shadows. Overlays are bottom sheets
> (`SheetOverlay`, radius 22, `useSheetClose`). Motion via `MOTION`
> (exits 180 ms easeIn, arrivals easeOut, no bounce, transform/opacity
> only). Portrait phone only, single column, touch targets ≥ 44 px.
> Check both dark and light themes.

Quick reference:

```
bg        dark oklch(16% .008 50)   light oklch(98% .006 85)
surface2  dark oklch(24% .012 55)   light oklch(96% .006 85)
ink       dark oklch(96% .008 85)   light oklch(22% .012 55)
accent    dark oklch(72% .15 65)    light oklch(50% .15 50)
good      dark oklch(72% .10 155)   light oklch(55% .12 155)
radius    99 · 12 · 14 · 16 · 20 · 22
spacing   4 6 8 10 12 14 16 18 22
motion    180 exit · 220 base · 300 page · 340 sheet · no bounce
```

---

## 11. Wrapped (period recap in full-screen cards)

The Wrapped (`proto/wrapped.jsx`) is the only "stories" screen. **All of its
look lives in one frozen object, `WRAPPED_STYLE`** — screen and exported
image read the same values. To restyle the Wrapped, edit that object (and
this table): the card builders produce style-free content models and never
change. `tools/tests/unit-design-doc.test.js` keeps this table identical
to the code.

| Key | Value | Role |
|---|---|---|
| `color.bg` | `bg` | Page background (screen and image) |
| `color.ink` | `ink` | Card title |
| `color.ink2` | `ink2` | Unit next to the figure, sentences |
| `color.muted` | `ink2` | Notes, axis labels, row labels (image) |
| `color.rule` | `rule` | Card border, row separators (image) |
| `color.accent` | `accent` | Kicker, key figure, bars |
| `color.track` | `surface3` | Progress segment, empty part |
| `color.progress` | `accent` | Progress segment, filled part |
| `size.kicker` | `10` | Uppercase kicker (tracking 2) |
| `size.title` | `52` | Card title, serif italic, 2 lines max |
| `size.figure` | `84` | Key figure, serif italic, accent |
| `size.unit` | `16` | Unit after the figure |
| `size.line` | `14` | Explanatory sentence |
| `size.row` | `13` | Rows of the exported image |
| `size.note` | `11` | Method note under the card |
| `story.ms` | `6500` | Auto-advance per card (none in reduced motion) |
| `story.holdMs` | `260` | Long press = pause |
| `export.width` | `1080` | Exported image width |
| `export.height` | `1920` | Story height, including top and bottom margins |
| `export.scale` | `3` | Image px per CSS px |

Colours are **token names**, resolved against `T` at render time (both
themes for free, never a literal). Fonts are roles (`serif` / `sans` /
`num`). Card chrome on screen reuses `StatRow` and `SvgBarChart`;
transitions between cards use the existing `slideLeft` / `slideRight`
keyframes with `MOTION.base` / `MOTION.easeOut` (`WRAPPED_STYLE.motion`).

Each chapter pairs a centred headline with a two-ink illustration drawn by
`drawWrappedPrint` or the period chart. Each selected chapter gets a 9:16 story.
Two or more chapters end with a matching recap showing one headline
stat per chapter and the observed period below.
