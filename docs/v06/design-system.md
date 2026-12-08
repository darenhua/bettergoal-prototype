# Terminal Agent UI design system (user-supplied, 2026-12-08)

The user supplied this design system for the v0.6 dashboard. It is binding. The visual language follows the claude.dev site and the Claude Code CLI, re-tuned two ways: Columbia blue replaces the orange accent, and all spacing is tighter. Every decision is made. Do not invent colors, sizes or radii. When something is not covered, pick the denser, plainer option.

User notes for this dashboard:
- **The default scheme is light** (`:root[data-scheme="light"]`, warm paper). Dark remains the alternate.
- **The send button is solid Columbia blue with white text.** It uses the light-scheme `--accent` (#2F6690, darkened Columbia blue) as the fill and #FFFFFF as the text, at about 6.3:1 contrast. True Columbia blue (#B9D9EB) with white text is about 1.5:1 and is unreadable, so it stays a tile, selection and flash tint only. This is a user override of the "primary is paper" rule.
- The start screen and the main page look like the Claude Code UI.
- Animations are very quick and subtle, for example a brief flash when a row changes. They must never be overpowering.
- Brand: the product is `better-goal`. Use an original pixel mascot. Never use Anthropic's or Claude's logo, mascot, fonts or product names as this product's brand.

The look in one sentence: warm near-black surfaces, a mono/sans type pairing, uppercase mono labels with bracketed keyboard hints, hairline dividers made from translucent ink, zero border radius, 1-bit pixel-art icons on solid accent tiles, and one Columbia blue accent.

## 2. Tokens

```css
:root {
  --bg: #141413; --bg-raised: #1A1A18; --bg-panel: #1E1D1B;
  --hover-row: rgba(250, 249, 245, 0.045);
  --ink: #FAF9F5; --ink-2: #B0AEA5; --ink-3: #87867F; --ink-4: #5E5D59;
  --line: rgba(250, 249, 245, 0.16); --line-soft: rgba(250, 249, 245, 0.09);
  --accent: #B9D9EB; --accent-deep: #8FBFDB; --tile: #B9D9EB; --tile-ink: #141413;
  --accent-bg: rgba(185, 217, 235, 0.10);
  --paper: #FAF9F5; --paper-ink: #141413;
  --ok: #9AC29A;   --ok-bg: rgba(120, 190, 120, 0.07);
  --err: #D48A8A;  --err-bg: rgba(190, 120, 120, 0.07);
  --warn: #D8BF7A; --warn-bg: rgba(216, 191, 122, 0.08);
  --diff-add: #9AC29A; --diff-add-bg: rgba(120, 190, 120, 0.07);
  --diff-del: #C29A9A; --diff-del-bg: rgba(190, 120, 120, 0.07);
  --code-kw: #B9A3E0; --code-fn: #8FBFDB; --code-str: #A9C98A; --code-num: #D8BF7A;
  --code-cm: #6B6A64; --code-pl: var(--ink-2);
  --sans: "Inter", "Geist", ui-sans-serif, system-ui, -apple-system, sans-serif;
  --mono: "JetBrains Mono", "Geist Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --radius: 0; --gutter: 20px; --nav-h: 48px;
  --ease-out: cubic-bezier(.19, 1, .22, 1); --ease-swift: cubic-bezier(.55, 0, .1, 1); --dur: 120ms;
}
:root[data-scheme="light"] {
  --bg: #FAF9F5; --bg-raised: #F3F1EA; --bg-panel: #EEEBE2; --hover-row: rgba(20, 20, 19, 0.035);
  --ink: #141413; --ink-2: #3D3D3A; --ink-3: #73726B; --ink-4: #A3A199;
  --line: rgba(20, 20, 19, 0.16); --line-soft: rgba(20, 20, 19, 0.08);
  --accent: #2F6690; --accent-deep: #234E6F; --tile: #B9D9EB; --tile-ink: #141413;
  --accent-bg: rgba(47, 102, 144, 0.08); --paper: #141413; --paper-ink: #FAF9F5;
  --ok: #3E7A3E;  --ok-bg: rgba(80, 150, 80, 0.09);
  --err: #A04545; --err-bg: rgba(180, 90, 90, 0.09);
  --warn: #8A6A12; --warn-bg: rgba(200, 160, 60, 0.12);
  --diff-add: #3E7A3E; --diff-add-bg: rgba(80, 150, 80, 0.09);
  --diff-del: #A04545; --diff-del-bg: rgba(180, 90, 90, 0.09);
  --code-kw: #7A3FA8; --code-fn: #2F6690; --code-str: #567527; --code-num: #8A6A12; --code-cm: #8C8A82;
}
*, *::before, *::after { border-radius: 0 !important; }
html { font-size: 15px; }
body { font: 400 1rem/1.55 var(--sans); background: var(--bg); color: var(--ink); -webkit-font-smoothing: antialiased; }
::selection { background: var(--tile); color: var(--tile-ink); }
* { scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
```

In light mode, true Columbia blue (#B9D9EB) is used only as a fill (tiles, selection) with dark ink on it, never as text on paper.

### Color rules
- 95% of any screen is `--bg`, the `--ink` ramp and the two line tokens.
- Columbia blue appears only as: pixel-art tiles, the active nav or filter marker, link hover, caret, spinner, the selected-option marker in agent views, focus outlines, and the selection highlight.
- The primary button is paper-inverted, not blue.
- Status colors are desaturated and used only for real outcomes, always paired with a glyph or word.
- No gradients, shadows, glows or blur. Elevation is `--bg-raised` plus a `--line-soft` edge.

## 3. Typography

Use two families. Mono is for the brand title, labels, navigation, dates, meta, tags, hints, code and anything technical. Sans is for readable titles and body copy.

| Role | Family | Size / LH | Weight | Case |
|---|---|---|---|---|
| page title | mono | 24/28 | 400 | as written |
| featured row title | sans | 22/26 | 500 | -0.01em |
| h2 | sans | 20/26 | 500 | |
| h3 | sans | 17/24 | 500 | |
| row title | sans | 14/20 | 400 | |
| body | sans | 15/24 | 400 | |
| label / nav / section header | mono | 11/16 | 400 | UPPERCASE +0.02em |
| meta | mono | 12/16 | 400 | tabular nums, `--ink-3` |
| tag / chip | mono | 10/14 | 400 | |
| caption / chrome | mono | 11/16 | 400 | `--ink-3` |
| code | mono | 12.5/20 | 400 | ligatures off |

- Use weights 400 and 500 only. Hierarchy comes from the family switch, size and the ink ramp, not from boldness.
- The brand title is lowercase mono at weight 400, optionally prefixed with `#` in `--ink-4`.
- Uppercase is for mono labels only.

## 4. Pixel-art iconography
- Icons are 1-bit glyphs on a 16x16 grid: inline SVG made only of `<rect>` elements, with `shape-rendering: crispEdges`, color `--ink-3`, and `--ink` on hover.
- Tiles are solid `--tile` with the glyph in `--tile-ink`, at 32, 48, 64 or 96px.
- The mascot is an original pixel character, 24–28px tall in the nav, drawn in `--tile`.
- Arrows and hints are text glyphs: ↗ → ← ↓ ⏎. No emoji.

## 5. Layout and spacing

The base unit is 4px. Allowed values: 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 48, 64.

- The nav is 48px tall.
- List rows are 36px, buttons and filter rows 28px.
- Block gaps are at most 24px. Page padding is 20px.

## 6. Components (summary)
- Every interactive element gets `transition: color, background-color, border-color var(--dur) var(--ease-out); :focus-visible { outline: 1px solid var(--accent); outline-offset: 2px }`.
- **Nav items:** uppercase mono labels with bracketed shortcut letters (`[P] PLAY`). The bracket is in `--ink-4` and the word in `--ink-3`. The active item has its letter in `--accent`. Pressing the letter performs the action.
- **Primary button:** 28px tall, padding `0 10px 0 12px`, bg `--paper`, text `--paper-ink`, sans 13px. **Secondary button:** transparent with a 1px `--line` border.
- **Filter bar:** 28px tall, uppercase mono 11px. The active item has a 1px `--accent` underline.
- **Card or panel:** `--bg-raised`, 1px `--line-soft` border, 12px padding, with an optional legend-style title tab in mono 11px `--ink-3`. Adjacent cards share edges.
- **Table:** header in uppercase mono 11px `--ink-3`, 28px tall. Rows are 32px with a `--line-soft` bottom border and `--hover-row` on hover.
- **Tag chips:** 16px tall, mono 10px, either solid (`--ink` on `--bg`) or outline (`--line`).
- **Menu:** `--bg-raised`, 1px `--line`, 28px items, with a leading `›` in `--accent` on the highlighted item.
- **Modal:** 520px wide, `--bg-raised`, 1px `--line`. The overlay is rgba(10,10,9,0.7) with no blur.
- **Toast:** bottom right, 320px, `--bg-raised`.
- **Code block:** `--bg-panel`, mono 12.5/20.
- **Docs tree:** uses `├─ └─` glyphs in `--ink-4` with sans 13px labels. The active item is `--ink` with a `›` in `--accent`. Use this for the subagent file tree.

## 7. Agent view components (CLI-style)

These are all mono 13/20, with rows snapping to 20px.
- **User message:** a strip on `--bg-raised` with a `>` prefix in `--ink-4`.
- **Assistant text:** a `●` prefix with a 2ch hanging indent.
- **Tool call:** `● Read(src/app.ts)`. Result lines are indented 2ch behind `⎿`, at most 3 lines, then `… +18 lines`. The bullet is `--ok`, `--err`, or a spinner in `--accent` while running.
- **Spinner:** braille frames ⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏ at 80ms in `--accent`, with the verb `Working…` and a hint in `--ink-4`.
- **Todos:** ☒ done, ◐ current (`--accent`), ☐ pending.
- **Prompt box:** 1px `--line` border, padding 4px 8px, a `>` prefix in `--accent`, a block caret in `--accent`, and the focus border in `--accent`. A status line below in mono 11px `--ink-4`: model · cwd · branch · context %.
- **Choice prompt:** a card with a title tab and an `--accent` border, numbered options in 20px rows, the selected row marked with `❯` in `--accent`, and the hint `↑↓ select · ⏎ confirm · esc cancel`.

## 9. Motion
- Hover and focus color changes take 120ms `--ease-out`. No scale, lift or bounce.
- Menus take 120ms; modals 160ms, opacity only.
- Change flash for this dashboard: when a row is replanned, re-specced or goes stale, sweep a bar across it from the left edge (`--accent-bg`, or `--warn-bg` for stale, or `--err-bg` for rejected; `--ease-out`) and fade it out, 420ms in all. Reduced motion shows a static 1px marker instead. It plays once per change.
- Respect `prefers-reduced-motion`: no stagger and no spinner rotation (show a static ●). Flashes become a static 1px marker.

## 11. Self-check (fix every "no")
- Border radius is 0 everywhere.
- Only token colors are used.
- Columbia blue is used only as allowed.
- Lines are translucent ink; there are no shadows, gradients or blur.
- Mono is used for labels and meta, sans for titles and body; weights are 400/500.
- Density is tight: rows 36px, buttons 28px, nav 48px, root 15px.
- Key hints are shown and the shortcuts work.
- Icons are pixel glyphs; there is no emoji.
- The brand is original.
- Body text contrast is at least 4.5:1.
- Both schemes are checked at 375, 768 and 1280px.

Anti-patterns: rounded corners, pills, shadows, glassmorphism, cool blue-gray neutrals, generous spacing, accent-filled buttons, blue body text, emoji, bold headlines, title-case labels.
