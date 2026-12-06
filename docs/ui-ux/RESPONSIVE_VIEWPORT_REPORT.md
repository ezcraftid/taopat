# TaoPat Responsive Viewport Implementation & QA Report

**Date:** 2026-12-07  
**Target App:** TaoPat (`public/index.html`, `public/css/style.css`)  
**Final Status:** **`CONDITIONAL`**  
*(All automated tests, 278-viewport Chromium idle & stress sweeps, top-level Chrome DevTools interactive scenarios, and Firefox DevTools cross-browser smoke tests **PASSED** with 0 overlaps and 0 horizontal overflow. Marked `CONDITIONAL` strictly because physical **Safari iOS (iPhone 14)** verification is **`NOT VERIFIED`** in this Linux environment.)*

---

## 1. Baseline Issues (iPhone 14 Portrait `390×844` & Responsive Root Cause)

> **Baseline Artifact Note:** The referenced file `references/iphone14-safari-baseline.jpeg` was not present in the workspace. Root-cause diagnosis was performed directly against the pre-fix DOM/CSS (`public/index.html`, `public/css/style.css`) and existing pre-fix capture [`before-mobile-390x844.png`](screenshots/before-mobile-390x844.png).

### Root Causes Identified
1. **P0 — Header Collision (`masthead` vs `topbar`):**  
   `.masthead` (`position: absolute; top; left`) and `.topbar` (`position: fixed; top; right`) lived in completely independent positioning contexts with no width budget on `.hint` (`"CLICK, TAP, OR PRESS SPACE TO PAT"`). At `390px` portrait width, `.hint` extended horizontally into `.status` (`LIVE`), `#collectionBtn` (`0/26`), and `#menuBtn` (~111 px overlap).
2. **P1 — Unbounded Hero vs HUD & Bottom Bar Spacing:**  
   `.tally`, `#combo`, and `#character` relied on absolute coordinates and manual `--char-size` estimates rather than a unified flex/grid flow. On short viewports, split-screen windows, and mobile landscape (`568×320`, `844×390`, `900×500`), HUD elements risked colliding with `#character` or the fixed bottom `.board`.
3. **P1 — Modal & Dropdown Viewport Safety:**  
   `#record` (Stamp Book) scrolled as one flat box, allowing `.record-head` and `#recordClose` to scroll out of view on short viewports; `.menu-panel` lacked explicit `max-width`/`max-height` viewport clamping.
4. **P2 — Dynamic Viewport & Safe Area Handling:**  
   `.stage` needed `100vh` → `100svh` → `100dvh` fallback progression and consistent `env(safe-area-inset-*)` padding across header, playfield, bottom board, and modals (while preserving `viewport-fit=cover` and never disabling pinch-zoom).

---

## 2. Changes Implemented

No new npm dependencies, CSS frameworks, or JS edits were needed; all existing DOM IDs, `#character`-only tap target isolation, Socket.IO, anti-cheat (`e.isTrusted`), BGM/SFX audio independence, and SEO/icon tags remain untouched.

### [`public/index.html`](../../public/index.html)
- Unified `.masthead` and `.topbar` inside a single `<header class="hud-header">` flow container inside `<main id="stage" class="stage">`.
- Grouped `.tally`, `.hero-zone` (containing `.seal` and `#character`), and `#combo` inside `<div class="playfield">`. `#character` stays a clean sibling (never an ancestor) of header controls, stats, and leaderboard.
- Wrapped Stamp Book content below `.collection-progress` in `<div class="record-body">` so `.record-head` (title + `#recordClose`) stays fixed and always accessible while `.record-body` scrolls internally.

### [`public/css/style.css`](../../public/css/style.css)
- **Viewport Height Progression:** `.stage` uses `display: flex; flex-direction: column; height: 100vh; height: 100svh; height: 100dvh;` with `padding-bottom: calc(var(--bar-h) + env(safe-area-inset-bottom))`.
- **Collision-Proof Unified Header (`.hud-header`):** Single flex row on wide/landscape viewports (`justify-content: space-between`); stacks cleanly into **Row 1 (`.masthead`) + Row 2 (`.topbar` with `flex-wrap: wrap` and `.menu { margin-left: auto }`)** on portrait mobile (`<= 639px` width and `>= 521px` height).
- **Container-Query Auto-Sizing Hero (`.hero-zone`):** Uses `container-type: size` with `width/height: min(84cqmin, var(--char-max))` (plus `--char-fallback` fallback) so `.seal` and `#character` dynamically size to fit remaining playfield space without ever touching header, tally, combo, or `.board`.
- **Overflow Protection:** `.tally-count` uses fluid `clamp()` sizing + `overflow-wrap: anywhere`; `.menu-panel` clamps `max-width` & `max-height` with internal scroll; `.board[data-open="true"] .board-panel` constrains `max-height` against `100dvh` minus header, bar, and safe areas; `.record` uses flex column with scrollable `.record-body` (`overscroll-behavior: contain; touch-action: pan-y`).
- **Touch Targets & Accessibility:** Portrait controls maintain `44×44px` minimum (`#menuBtn`, `#collectionBtn`), landscape short viewports use `40×40px` (`36×36px` at extreme `<= 380px` height); `prefers-reduced-motion: reduce` disables idle motion and transitions.

---

## 3. Final Breakpoints & Rationale

Breakpoints are driven by layout geometry (available width and height), not hardcoded device models:

| Breakpoint | Layout Behavior | Technical Rationale |
|---|---|---|
| **Default (`>= 900px` wide, `>= 521px` tall)** | Single-row `.hud-header`, 3-column `.playfield` (`tally \| hero \| combo`), `--char-max: 520px` | Preserves original editorial desktop composition, side counter, right combo, and `Next Stamp` cue. |
| **`(max-width: 899px) and (min-height: 521px)`** | Single-row `.hud-header` (640–899px), 2-row `.playfield` (`tally combo` / `hero hero`), `.goal-cue` hidden | Gives tablet & mobile portrait full horizontal width for `.hero-zone` while keeping tally + combo readable above the hero. |
| **`(max-width: 639px) and (min-height: 521px)`** | 2-row `.hud-header` (`.masthead` above `.topbar`), `.stage::before` hairline inset `6px`, 1-col stamp grid & 2-col stats in `#record` | Guarantees 0px overlap between `.hint` and `LIVE` / `0/26` / menu controls across all portrait phones (`320–639px`). |
| **`(max-width: 360px)`** | Tighter horizontal padding (`12px`), compact `.status`/`.pill-btn`, hides `.bar-rank`/`.bar-tag` in collapsed bottom bar | Keeps `320px`–`360px` viewports spacious with 0 horizontal overflow and intact `44px` touch heights. |
| **`(max-height: 520px)`** | Single-row compact `.hud-header` (`--bar-h: 46px`, `40px` controls), 3-column `.playfield` (`minmax(0, 1fr) minmax(136px, 1.35fr) minmax(0, 1fr)`) | Maximizes vertical playfield height on mobile landscape (`568×320`–`932×430`) and short split-screen windows. |
| **`(max-height: 520px) and (max-width: 680px)`** | Hides `.hint` in header | Prevents header crowding on compact landscape phones (`568×320`, `667×375`) while keeping brand + controls in one row. |
| **`(max-height: 520px) and (max-width: 520px)`** | Switches `.playfield` to compact 2-row stacked grid (`tally combo` / `hero hero`) | **Added after sweep QA:** prevents 3-column grid from pushing `#combo` off-screen (`oob:combo`) on short-and-narrow square/split windows (`320×320`–`390×520`). |
| **`(max-height: 520px) and (max-width: 380px)`** | Tighter header gaps/padding | Keeps single-row compact header inside `320px–380px` width on short square viewports. |
| **`(max-height: 380px)`** | Compact `36px` header buttons, `30px` status pill, 2-col `#record` stats | Preserves a `>= 176×176px` hero target even at `568×320` (320px tall). |
| **`(min-width: 1800px)`** | `--char-max: 580px` | Balanced hero scale on `1920×1080` and `2560×1440` displays. |

---

## 4. Viewport Matrix Verification Results (32 Unique Viewports)

All 32 unique viewports from the QA matrix (`1024×768` covers both Tablet Landscape and Desktop Small) were audited in Chromium for horizontal/vertical overflow, element overlaps (`masthead↔topbar`, `hint↔controls`, `hud↔playfield`, `tally↔combo`, `tally/combo↔character`, `character↔board`), viewport bounds, `#character` minimum size (`>= 96px`), and `#userTaps` clipping in both **Idle** and **Worst-Case Stress** states (`999,999,999` taps, `18.4 pats/s`, `+42 syncing…`, `Reconnecting`, Tier 4 Combo `×128 BLAZING · MAX`).

| Class | Viewport | Header H | Hint Vis | `#character` | `#collectionBtn` | `#menuBtn` | Idle | Stress (9-digit + Combo) |
|---|---|---:|:---:|---|---|---:|:---:|:---:|
| Mobile Portrait | `320×568` | 110px | Yes | `249×249` | `67×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `360×640` | 112px | Yes | `282×282` | `67×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `375×667` | 115px | Yes | `291×291` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `390×844` | 116px | Yes | `304×304` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `393×852` | 116px | Yes | `307×307` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `402×874` | 117px | Yes | `314×314` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `412×915` | 118px | Yes | `323×323` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `430×932` | 119px | Yes | `338×338` | `79×44` | `44×44` | PASS | PASS |
| Mobile Portrait | `440×956` | 120px | Yes | `346×346` | `79×44` | `44×44` | PASS | PASS |
| Mobile Landscape | `568×320` | 48px | No | `176×176` | `79×36` | `36×36` | PASS | PASS |
| Mobile Landscape | `667×375` | 48px | No | `210×210` | `79×36` | `36×36` | PASS | PASS |
| Mobile Landscape | `740×360` | 48px | Yes | `217×217` | `79×36` | `36×36` | PASS | PASS |
| Mobile Landscape | `844×390` | 52px | Yes | `239×239` | `79×40` | `40×40` | PASS | PASS |
| Mobile Landscape | `852×393` | 52px | Yes | `241×241` | `79×40` | `40×40` | PASS | PASS |
| Mobile Landscape | `896×414` | 52px | Yes | `259×259` | `79×40` | `40×40` | PASS | PASS |
| Mobile Landscape | `932×430` | 52px | Yes | `272×272` | `79×40` | `40×40` | PASS | PASS |
| Tablet | `600×960` | 120px | Yes | `400×400` | `79×44` | `44×44` | PASS | PASS |
| Tablet | `768×1024` | 67px | Yes | `460×460` | `79×44` | `44×44` | PASS | PASS |
| Tablet | `820×1180` | 67px | Yes | `460×460` | `79×44` | `44×44` | PASS | PASS |
| Tablet / Desktop | `1024×768` | 74px | Yes | `349×349` | `79×44` | `44×44` | PASS | PASS |
| Tablet | `1180×820` | 78px | Yes | `406×406` | `79×44` | `44×44` | PASS | PASS |
| Desktop | `1280×720` | 81px | Yes | `443×443` | `79×44` | `44×44` | PASS | PASS |
| Desktop | `1366×768` | 81px | Yes | `475×475` | `79×44` | `44×44` | PASS | PASS |
| Desktop | `1440×900` | 81px | Yes | `502×502` | `79×44` | `44×44` | PASS | PASS |
| Desktop | `1920×1080` | 81px | Yes | `580×580` | `79×44` | `44×44` | PASS | PASS |
| Desktop | `2560×1440` | 81px | Yes | `580×580` | `79×44` | `44×44` | PASS | PASS |
| Split / Short | `320×720` | 110px | Yes | `249×249` | `67×44` | `44×44` | PASS | PASS |
| Split / Short | `480×800` | 120px | Yes | `380×380` | `79×44` | `44×44` | PASS | PASS |
| Split / Short | `600×700` | 120px | Yes | `341×341` | `79×44` | `44×44` | PASS | PASS |
| Split / Short | `768×600` | 67px | Yes | `288×288` | `79×44` | `44×44` | PASS | PASS |
| Split / Short | `900×500` | 52px | Yes | `288×288` | `79×40` | `40×40` | PASS | PASS |
| Split / Short | `1024×480` | 52px | Yes | `300×300` | `79×40` | `40×40` | PASS | PASS |

---

## 5. Continuous Sweep, Breakpoint Boundaries & Overlap/Overflow Findings

### Methodology & Exact Counts
- **Sweep Scope:** **278 unique `(width, height)` combinations** evaluated in Chromium via an isolated same-origin viewport harness (driving true CSS media queries, container queries, and `100dvh`/`100vw` layout):
  - **32** matrix viewports
  - **Breakpoint boundary checks:** widths `{359, 360, 361, 638, 639, 640, 641, 679, 680, 681, 898, 899, 900, 901, 1799, 1800, 1801}` × heights `{380, 520, 521, 768}`, plus heights `{320, 379, 380, 381, 519, 520, 521, 700, 900}` × widths `{320, 390, 640, 844, 900}`
  - **Continuous resize sweep:** widths `320px` → `1440px` in `40px` increments × heights `{360, 480, 600, 768, 900}`
- **Overlay Matrix:** **10 representative viewports** (`320×568`, `375×667`, `390×844`, `568×320`, `844×390`, `768×1024`, `1366×768`, `1440×900`, `900×500`, `1024×480`) × **3 overlays** (`#menuPanel`, `#record` with scroll-to-bottom, `#board` expanded) = **30/30 PASS**.

### Findings Caught & Fixed During Sweep QA
| Run | State | Passed / Total | Findings & Resolution |
|---|---|---:|---|
| Sweep #1 (Pre-fix) | Idle | `278 / 278` | 0 overlaps, 0 overflow. |
| Sweep #1 (Pre-fix) | Stress (`#combo` active) | `256 / 278` | **22 failures (`oob:combo`)** on short-and-narrow viewports (`W <= 390` and `H <= 520`, e.g., `320×360`, `360×480`, `390×520`). Root cause: `@media (max-height: 520px)` enforced `minmax(112px, 1fr) minmax(136px, 1.35fr) minmax(112px, 1fr)` (minimum `408px` total width). **Fixed** by changing 3-col tracks to `minmax(0, 1fr)` and adding `@media (max-height: 520px) and (max-width: 520px)` to stack `.tally` + `#combo` above `.hero-zone`. |
| Sweep #2 (Final) | Idle | **`278 / 278`** | **0 overlaps, 0 overflowX, 0 overflowY, 0 out-of-bounds.** |
| Sweep #2 (Final) | Worst-Case Stress (`#userTaps="999,999,999"`, `#pendingQueue="+42 syncing…"`, `#connectionText="Reconnecting"`, `#comboCount="×128"`, `#comboTierMeta="BLAZING · MAX"`) | **`278 / 278`** | **0 overlaps, 0 overflowX, 0 overflowY, 0 clipping, 0 out-of-bounds.** |
| Overlay Audit (Final) | Menu / Stamp Book / Leaderboard | **`30 / 30`** | `#menuPanel` within viewport, `#recordClose` always visible & `.record-body` scrollable to bottom, `#board` stays below `.hud-header` (`boardTop: 215px` vs `headerBottom: 52px` at `844×390`). |

---

## 6. Chrome DevTools & Firefox DevTools Results

### Chrome DevTools (Top-Level Emulation + Live Interactive QA)
- **Top-level viewports verified:** `320×568`, `375×667`, `390×844`, `844×390`, `768×1024`, `1366×768`, `1440×900` (with DPR, `mobile`, `touch`, `landscape` flags).
- **Interactive scenarios verified on `390×844` & `844×390`:**
  - Tap target isolation: clicking `#menuBtn`, `#collectionBtn`, and `#boardToggle` produced `0` tap increments (`isolationNoTapOnControls: true`).
  - Anti-cheat integrity: untrusted synthetic `PointerEvent`s were ignored (`isTrusted` gate intact); real trusted `Space` presses incremented `#userTaps` (`0 → 5`), unlocked First Pat (`0/26 → 1/26`), and drove `#comboCount` (`×5`) with `0` overlaps.
  - Menu & Audio controls: toggling `#musicBtn`, `#muteBtn`, and `#quietBtn` produced `0px` header/layout shift (`audioZeroShift: true`); `Escape` closed `#menuPanel`.
  - Stamp Book modal: opened cleanly, `#recordClose` visible, `.record-body` scrolled to bottom and back, category chip filters updated `aria-pressed`, `Escape` closed modal and restored focus cleanly to trigger button.
  - Orientation switch (`390×844` ↔ `844×390`): smooth transition, expanded leaderboard stayed below header (`boardTop: 215px > headerBottom: 52px`).
  - `prefers-reduced-motion: reduce`: verified `getComputedStyle(#characterStage).animationName === "none"`.
  - Offline network emulation: `.status` switched to `data-state="offline"` (`"Offline"`) with `headerNoOverlap: true` and `overflowX: false`.
- **Console Errors:** `0` runtime/CSS/404 errors during normal operation (only expected `net::ERR_INTERNET_DISCONNECTED` during intentional Offline emulation).

### Firefox DevTools (Cross-Browser Gecko Smoke Test)
Verified directly via `firefox-devtools` `set_viewport_size` + DOM geometry evaluation:

| Viewport | `overflowX` | `overflowY` | Overlaps | `#character` | Header H | Result |
|---|:---:|:---:|---|---:|---:|:---:|
| `320×568` | `false` | `false` | `0` | `249×249` | `110px` | **PASS** |
| `390×844` | `false` | `false` | `0` | `304×304` | `116px` | **PASS** |
| `844×390` | `false` | `false` | `0` | `239×239` | `52px` | **PASS** |
| `768×1024` | `false` | `false` | `0` | `460×460` | `67px` | **PASS** |
| `1440×900` | `false` | `false` | `0` | `502×502` | `81px` | **PASS** |

- **Firefox Console Messages:** `0` total messages (`0` errors, `0` warnings).
- Gecko dimensions matched Chromium to the pixel across all 5 tested viewport classes, confirming CSS Container Queries (`cqmin`), Flexbox/Grid, and `100dvh` work consistently across engines.

### Automated Regression Suite
- `npm test`: **98 / 98 passing** (`0` fail, `0` cancelled), covering root `/` and subpath `/TaoPat/` routing, asset URLs, BGM Web Audio API, SEO/OG/icons, anti-cheat, stamps, SQLite persistence, and shutdown.
- `node scripts/_check_ids.js`: **PASS** (all required DOM IDs present exactly once).

---

## 7. Physical Safari iOS (iPhone 14) Status & Manual Verification Checklist

**Status:** **`NOT VERIFIED`**  
*(Chrome/Firefox emulation cannot reproduce Safari iOS dynamic bottom address bar collapse/expand, physical notch/Dynamic Island safe-area insets, WebKit momentum scrolling, or iOS AudioContext tap-unlock acoustics.)*

### Manual Checklist for Physical iPhone 14 (Safari iOS)
- [ ] **Portrait initial load (`390×844`):** Verify `TaoPat` + `"CLICK, TAP, OR PRESS SPACE TO PAT"` sit cleanly above `LIVE`, Stamp Book pill, and hamburger menu with zero overlap and comfortable notch/status-bar clearance (`env(safe-area-inset-top)`).
- [ ] **Bottom bar & Home Indicator:** Verify collapsed Leaderboard bar sits cleanly above the iOS home indicator (`env(safe-area-inset-bottom)`) without accidental swipe-home interference.
- [ ] **Dynamic Safari toolbar (`100dvh`):** Scroll/interact and verify the stage adapts cleanly without unwanted rubber-band page scroll or cut-off bottom bar when Safari's address bar expands or collapses.
- [ ] **Rapid multi-tap gameplay:** Tap Hu Tao rapidly with one or two thumbs; confirm no accidental double-tap zoom (`touch-action: manipulation`), no text selection, and smooth BGM/SFX audio unlock on first tap.
- [ ] **Landscape rotation:** Rotate iPhone 14 between portrait and landscape (both notch-left and notch-right); verify `safe-area-inset-left/right` keeps `TaoPat`, counter, controls, and `#combo` clear of the notch/Dynamic Island.
- [ ] **Overlays:** Open Menu, Stamp Book (scroll all the way to the bottom stamp, verify `×` close button stays sticky), and Leaderboard (expand/collapse in both portrait and landscape).
- [ ] **Pinch-to-zoom accessibility:** Verify user pinch-to-zoom remains enabled (`user-scalable` is not restricted).

---

## 8. Screenshots (Before / After & Required Matrix Captures)

### Before vs After Comparison (iPhone 14 Portrait `390×844`)
- **Before (pre-fix):** [`before-mobile-390x844.png`](screenshots/before-mobile-390x844.png)
- **After (fixed):** [`responsive-iphone14-390x844.png`](screenshots/responsive-iphone14-390x844.png)

### Required Viewport & Overlay Captures (`docs/ui-ux/screenshots/`)
1. **iPhone 14 Portrait (`390×844`):** [`responsive-iphone14-390x844.png`](screenshots/responsive-iphone14-390x844.png)
2. **iPhone SE / Small Portrait (`375×667`):** [`responsive-iphonese-375x667.png`](screenshots/responsive-iphonese-375x667.png)
3. **Minimum Mobile Portrait (`320×568`):** [`responsive-min-320x568.png`](screenshots/responsive-min-320x568.png)
4. **iPhone 14 Landscape (`844×390`):** [`responsive-landscape-844x390.png`](screenshots/responsive-landscape-844x390.png)
5. **Tablet Portrait (`768×1024`):** [`responsive-tablet-768x1024.png`](screenshots/responsive-tablet-768x1024.png)
6. **Laptop (`1366×768`):** [`responsive-laptop-1366x768.png`](screenshots/responsive-laptop-1366x768.png)
7. **Desktop (`1440×900`):** [`responsive-desktop-1440x900.png`](screenshots/responsive-desktop-1440x900.png)
8. **Stamp Book Open on Mobile (`390×844`):** [`responsive-stampbook-mobile-390x844.png`](screenshots/responsive-stampbook-mobile-390x844.png)
9. **Leaderboard Open on Short Landscape (`844×390`):** [`responsive-leaderboard-landscape-844x390.png`](screenshots/responsive-leaderboard-landscape-844x390.png)

---

## 9. Remaining Issues & Next Steps

- **No open layout, overlap, clipping, overflow, or regression defects** remain in Chromium (`278/278` idle + `278/278` stress + `30/30` overlays) or Firefox (`5/5` viewports, `0` console errors).
- **Pending Physical Verification:** Run the Section 7 manual checklist on a physical **iPhone 14 (Safari iOS)** after deployment to upgrade status from `CONDITIONAL` to `PASS`.
