# Product Requirements Document (PRD): CBT Quiz Arena

**Target Audience:** Product contributors & AI coding assistants  
**Project Goal:** Build a stateless, responsive, privacy-first, offline-ready client-side Computer Based Test (CBT) simulator modeled after official Gujarat Government exam portal **functionality** (e.g., GSSSB, GPSSB on `digialm.com`) — not visual styling — for **any subject and any language**.

---

## 1. Product Principles & Architecture Overview
* **100% Client-Side SPA:** No backend server, no login, and no quiz data leaving the user's device. Hosted as a static site (GitHub Pages using hash routing).
* **Plain, Subject-Agnostic Language:** Avoid developer jargon (such as `"PWA"`) in user-facing copy, SEO metadata, and share cards. Describe capabilities plainly (*"Works Offline"*, *"install from your browser"*), supporting any topic and language rather than limiting copy to Math or Gujarati.
* **Dual Client Storage:**
  * Active session, theme, font scale, locale, and single-tab lock metadata live in `localStorage`.
  * Completed attempt history and saved in-progress drafts live in native `IndexedDB` so large SVG-heavy quizzes (e.g., 200+ questions) never hit `localStorage` quota limits.
* **Rich Content Rendering:** Supports Markdown, LaTeX math (`$...$` and `$$...$$` via KaTeX), native UTF-8 scripts (English, Gujarati, Hindi, and others), and sanitized inline `<svg>` diagrams for Venn diagrams, geometry, and visual reasoning.
* **Multi-Format Exports:** Print-to-PDF, isolated interactive offline single-file HTML (with offline re-export after manual grading), and AI-ready structured Markdown (`.md` download & Copy for AI).

---

## 2. Quiz JSON Schema (Backward-Compatible)

All optional fields degrade gracefully so minimal legacy JSON files keep working unchanged. Per-question `marks` / `negativeMarks` are intentionally **omitted** to keep AI output simple and reliable; marking weights are quiz-level only.

```json
{
  "title": "Geometry & Reasoning Practice",
  "duration": 30,
  "marksPerQuestion": 1,
  "negativeMarks": 0.25,
  "questions": [
    {
      "id": 1,
      "topic": "Right Triangles",
      "question": "Find the value of $x$:\n\n<svg viewBox='0 0 180 110' width='180' height='110'><polygon points='35,85 145,85 35,20' fill='none' stroke='#1e293b' stroke-width='2'/><text x='75' y='102' font-size='12' fill='#1e293b'>4 cm</text><text x='4' y='56' font-size='12' fill='#1e293b'>3 cm</text><text x='95' y='48' font-size='12' fill='#2563eb'>x</text></svg>",
      "options": {
        "A": "<svg viewBox='0 0 90 40' width='90' height='40'><rect x='4' y='4' width='82' height='32' rx='6' fill='none' stroke='#1e293b' stroke-width='1.5'/><text x='28' y='24' font-size='12' fill='#1e293b'>5 cm</text></svg>",
        "B": "6 cm",
        "C": "7 cm",
        "D": "12 cm"
      },
      "answer": "A",
      "explanation": "By Pythagoras theorem, $x = \\sqrt{3^2 + 4^2} = 5$ cm."
    },
    {
      "id": 2,
      "topic": "Gujarat GK",
      "question": "ગુજરાતનું પાટનગર કયું છે?",
      "options": {
        "A": "અમદાવાદ",
        "B": "ગાંધીનગર"
      },
      "answer": "B"
    },
    {
      "id": 3,
      "topic": "History",
      "question": "દાંડી કૂચ વિશે ટૂંકનોંધ લખો.",
      "options": {},
      "answer": ""
    }
  ]
}
```

### Schema & Validation Rules
* **`title`** *(optional)*: Short test name/subject. Editable on Home before starting.
* **`duration`** *(required)*: Test duration in minutes.
* **`marksPerQuestion`** *(optional, default `1`)*: Positive marks per correct answer (`> 0` and `<= 100`).
* **`negativeMarks`** *(optional, default `0.25`, clamped `<= marksPerQuestion`)*: Positive deduction magnitude per incorrect MCQ (e.g., `0.25` means `-0.25`). Must be `> 0` and `<= marksPerQuestion`. Omit if no negative marking.
* **`questions`** *(required, non-empty array)*:
  * `id`: Unique `number` or non-empty `string` (duplicates rejected).
  * `question`: Non-empty `string` (supports Markdown, KaTeX, inline `<svg>`).
  * `options`: Plain object of string values (`0` to `N` entries; `{}` denotes a subjective question).
  * `answer`: Must match an existing key in `options` for MCQs, or `""` for subjective questions.
  * `topic` *(optional)*: Tag for topic-wise accuracy breakdown and AI feedback.
  * `explanation` *(optional)*: Shown post-test on Result Page and in HTML/PDF/AI exports.
* **No silent stripping of markdown wrappers:** If pasted text contains accidental ```` ```json ```` fences or prose around the JSON, display a clear error instructing the user how to remove them rather than silently modifying input.

---

## 3. Homepage, Import & Test Configuration

### 3.1 Onboarding & Discovery
* **Hero Section:** Plain-language value proposition (free, private, offline-ready, any subject/language, math & diagrams, AI exports, no login), paired with **Load Demo Quiz** and **Download Demo JSON** buttons.
* **3-Step How It Works Strip:** `1. Generate with AI` → `2. Import & Practice` → `3. Review & Improve`.
* **FAQ Accordion:** Native `<details>`/`<summary>` answers aligned with JSON-LD `FAQPage` metadata (including practical sharing guidance: send `.json` file or text first; use JSONBin, npoint, or GitHub for clickable links).

### 3.2 Extensible 3-Method Quiz Importer
Presented as an accessible single-row 3-tab selector (extensible for future input methods):
1. **Upload File:** Drag-and-drop or click-to-browse `.json` upload with extension, syntax, and schema validation.
2. **From Link:**
   * Input box for any public `http://` or `https://` JSON quiz URL.
   * Auto-converts GitHub `blob/` URLs (`github.com/.../blob/...`) to `raw.githubusercontent.com/...` URLs for loading and sharing.
   * Auto-selects and auto-loads when `?test=<URL>` is passed (supporting both `/#/?test=...` and `/?test=...#/`).
   * Displays a **Shareable direct test link** with one-click **Copy Share Link** (never polluted with cache-busting query params).
   * Uses `cache: 'no-cache'` revalidation on load, switches the single action button cleanly between **`Load Quiz`** (new URL) and **`Refresh`** (same loaded URL, bypassing edge caches), and displays a compact refresh icon + `Fetched at <time>` on its own line inside the loaded banner.
   * Clear, dismissible error messages on invalid URL, network/CORS error, HTTP status failure, invalid JSON, or schema failure; falls back cleanly to manual import.
3. **Paste JSON:** Direct textarea for AI-generated JSON with automatic syntax & schema validation as soon as JSON is valid (no separate "Load" button needed) and clear guidance if markdown code fences are pasted.

### 3.3 Universal AI Output Format Prompt
* Single unrestricted prompt designed to be appended right after whatever the user asks an AI (any topic, language, question count, or difficulty — no language dropdowns or feature checkboxes).
* Kept in English for optimal AI JSON accuracy, documenting optional `title`, `marksPerQuestion`, `negativeMarks`, `topic`, `explanation`, Markdown/LaTeX, subjective `{}` questions, and a single concise inline `<svg>` example.
* Presented with a 3-step micro-guide, slim `Copy Prompt` bar above a tall scrollable template block (`max-h-[480px]`), and quick-open links (`ChatGPT`, `Gemini`, `Claude`).

### 3.4 Test Configuration & Collapsible Advanced Settings
* Locked inside a native `<fieldset :disabled="!quizData">` with helper text until a quiz is loaded; explicit file/link/demo loads auto-scroll and briefly highlight the section.
* **Primary Visible Controls:**
  * `Test Name (optional)` — pre-filled from JSON `title`, editable.
  * `Duration (minutes)` — pre-filled from JSON `duration`, editable.
  * `Marks per Question` — pre-filled from JSON (default `1`), validated (`> 0 && <= 100`).
  * `Enable Negative Marking` (**default: ON**) paired visually with `Negative Marks (deducted)` (default `0.25`, clamped to `<= marksPerQuestion` when switching quizzes; greyed out/disabled when negative marking is unchecked; validated `> 0 && <= marksPerQuestion` when enabled).
  * **`Strict exam clock`** (**default: OFF / Flexible Practice Mode**) — short inline hint below + pinned hover/tap **`(i)`** tooltip explaining ON vs OFF behavior (see Section 5).
  * `Start Test` button (disabled while validation errors exist).
* **Collapsible `Advanced Settings` (default collapsed, 2×2 grid, `"N customized"` badge, pinned `(i)` tooltip on each option):**
  * `Allow custom "Other" answer on MCQs` — **default: ON** (`true`).
  * `Enable keyboard shortcuts` — **default: OFF** (`false`, so exam candidates don't form habits unavailable on real portals).
  * `Shuffle question order` — **default: OFF** (`false`).
  * `Shuffle MCQ options` — **default: OFF** (`false`, automatically remaps correct `answer` key).

---

## 4. CBT Test Engine Interface (GSSSB / GPSSB Parity)

### 4.1 Test Instructions Modal
* Auto-shown **once** when starting a new test (`hasSeenInstructions` prevents re-showing on refresh).
* **Timer wait rule:** On initial open only, neither the main timer nor per-question timer starts until the candidate clicks **`I Understand — Begin Test`**.
* Re-openable anytime during the active test via the **`Instructions`** button in the header (does **not** pause the timer when reopened).
* Dynamically displays duration (proper singular/plural `1 minute` vs `N minutes`), question count, strict vs flexible timer rules (including the `Pause` button when flexible), marking scheme, 5-state palette legend table (noting *"will be considered for evaluation"* on Answered & Marked), answering/clear/unsaved-navigation warning, and keyboard shortcut legend (only when shortcuts are enabled). Includes a compact language switcher.

### 4.2 Header & Layout
* **Desktop / Tablet (`sm+`):** Single-row `HeaderBar` — Brand (`CBT Quiz Arena`), centered Quiz Name, segmented/cycle Font Size toggle (`A-` / `A` / `A+`), `Instructions`, **`Pause`** *(Flexible mode only)*, Timer pill (`HH:MM:SS` countdown / orange `+HH:MM:SS` overtime / amber paused pill), `End Test`, Dark Mode toggle.
* **Mobile (`< sm`):** Compact 2-row `HeaderBar` so long quiz titles stay readable — Row 1: Quiz Name + Dark Mode toggle; Row 2: Timer pill + compact `Pause` icon *(Flexible mode only)* + Font cycle + `Instructions` + `End Test` (fits cleanly at `375px` width across `en`, `gu`, and `hi` without wrapping or horizontal overflow).
* **Test Area:** Desktop side-by-side Question Panel + right-hand Question Palette sidebar; Mobile Question Panel + Palette bottom Sheet opened from a button inside the `QuestionDisplay` header (no overlapping floating button).
* **Explicit Exclusions:** No progress bar and no live per-question stopwatch shown to the candidate (time per question is tracked silently in the background).

### 4.3 Question Display & Action Bar
* Renders sanitized Markdown, KaTeX, UTF-8 text, and inline `<svg>` scaled by the persisted font preference.
* Appends optional **`Other (Write Answer)`** choice on MCQs (when `allowOtherOption` is enabled, without any `"OTHER."` literal prefix). Selecting `"Other"` or viewing a subjective question (`options: {}`) reveals a text area.
* Visual/SVG options render in a balanced 2×2 grid on `sm+` screens.
* Shows a subtle non-blocking **Overtime mode** notice strip above the question once overtime is active.
* **Bottom Action Bar (official `digialm.com` alignment):**
  * **Left side:**
    1. **`Mark for Review & Next`** *(single merged button — replaces separate Save & Mark)*: If an answer is selected/typed, **saves it** with status `ANSWERED_AND_MARKED` (*will be evaluated*) and advances; if blank, flags `MARKED_FOR_REVIEW` and advances. On the last question, opens the Submit Confirmation Dialog.
    2. **`Clear Response`**: Clears current selection and text response, setting status to `NOT_ANSWERED`.
  * **Right side:**
    3. **`Previous`** *(disabled on Q1)*: Steps back one question (strict parity: discards unsaved selection).
    4. **`Save & Next`** *(becomes **`Save & Preview Submit`** on the last question)*: Saves selection (`ANSWERED` or `NOT_ANSWERED` if blank) and advances (or opens Submit Confirmation Dialog on last question).

### 4.4 Question Palette (5-State Strict CBT Standard)
* Unrestricted jump navigation to any question.
* **Strict unsaved-selection discard (intentional GSSSB/GPSSB parity):** Clicking another question in the palette or `Previous` without clicking `Save & Next` or `Mark for Review & Next` discards any unsaved selection/text on the current question.
* **Color Coding:**
  * ⬜ White: `Not Visited`
  * 🟥 Red: `Not Answered`
  * 🟩 Green: `Answered`
  * 🟪 Purple: `Marked for Review` (no answer saved)
  * 🟪🟢 Purple with Green Dot: `Ans. & Marked (evaluated)`
* Global **`Submit Test`** button pinned at the bottom of both desktop sidebar and mobile Sheet.

### 4.5 Optional Keyboard Shortcuts (Default: OFF)
Active only when `enableKeyboardShortcuts` is enabled, ignored inside inputs/textareas/contenteditable elements and while modals are open (except `P` toggling pause/resume):
* `A–D` / `1–4` (up to `A–Z` / `1–9` matching options): Select option
* `Enter`: Save & Next
* `←`: Previous
* `M`: Mark for Review & Next
* `C`: Clear Response
* `P`: Pause / Resume *(Flexible mode only, after instructions)*
* `?`: Open Instructions

### 4.6 Submit Confirmation Dialog
* Triggered by `End Test`, `Submit Test`, or final-question submit actions. Never auto-submits from a button click without explicit **`Final Submit`**.
* Displays **mutually exclusive counts** that visibly sum to total questions (`Answered` with `incl. X marked` sub-label, `Not Answered`, `Marked (No Answer)`, `Not Visited`), plus a 1-line overtime summary when in overtime.
* Actions: **`Return to Test`** (no side effects; opens `Time's Up!` if flexible mode hit `00:00:00` while undecided, or stays paused if opened from the paused overlay) and **`Final Submit`**.

---

## 5. Flexible Practice Mode: `Strict exam clock`, Overtime & Explicit Pause / Resume

| Behavior | `Strict exam clock: OFF` *(Default — Flexible Practice)* | `Strict exam clock: ON` *(Real Exam Mode)* |
| :--- | :--- | :--- |
| **In-test `Pause` button** | Shown after initial Instructions until `Time's Up!` / submit | **Hidden** and blocked in logic |
| **Tab close / crash / `Resume Later`** | Timer pauses at last recorded remaining/overtime second | Countdown keeps running in real wall-clock time |
| **At `00:00:00`** | Non-dismissible **`Time's Up!`** prompt: `Submit Test` vs `Continue in Overtime` | Immediate auto-submit (no overtime allowed) |
| **Overtime tracking** | Counts `+HH:MM:SS` separately (`overtimeSec`); recorded in History, Result & AI `.md` | Disabled |

### Explicit Pause & Resume Rules (`strictExamClock: false`)
* **Triggering Pause:** Available from the `HeaderBar` (`Pause` button) and optional `P` shortcut after initial Instructions are dismissed and outside `Time's Up!`. Blocked in Strict mode and at the undecided `00:00:00` boundary (syncs first so `Time's Up!` opens instead).
* **Full Unmount (Anti-Peek / A11y / Print):** While paused, the question, options, action bar, and question palette are **unmounted** (not just covered with translucent CSS) — preventing squinting, `Ctrl+F` matches, keyboard focus leaks, screen-reader leaks, and printing question text.
* **Clocks & Unsaved State Frozen:** Both the overall countdown / overtime clock and per-question `timeSpentSec` freeze immediately. Unsaved selections/text stay intact across pause, reload, and resume (palette status unchanged until saved).
* **`Exam Paused` Overlay:** Centered card in light & dark mode showing localized title/message, frozen status chip (`Time remaining: MM:SS` or `Overtime: +MM:SS` + `Answered: X / Y`), inline draft-save error if storage fails, and 3 English actions:
  1. **`Resume Test`** / **`Resume in Overtime`** *(primary)*
  2. **`Save for Later`** *(secondary — flushes elapsed pause duration, saves draft with `isPaused: false` so resuming from Recent Attempts opens straight into the active question without double-pausing)*
  3. **`End Test`** *(subtle ghost — opens `Submit Test?`; clicking `Return to Test` returns to the paused overlay)*
* **Header Controls While Paused:** `Pause`, `Font Size`, `Instructions`, and `End Test` are hidden; timer pill displays amber paused styling; **Dark Mode toggle** remains usable.
* **Multi-Tab, Reload & Recovery:** Reloading `/#/test` stays on `Exam Paused` with zero question flash. Tab 2 sees `Active test open (Paused)` and taking over routes directly to `/#/test` showing `Exam Paused`. Closing the tab and reopening `/` shows a **`Test Paused`** recovery modal with `Timer paused by you.` / `Overtime paused by you.`.
* **Pause Telemetry:** Records optional `pauseCount` and `totalPausedSec` (clamped `>= 0` against backward system clock changes). Shown as `Paused X× (duration)` (or `Paused X×` / `Timer paused / resumed` fallback) on the Result Page, standalone HTML, `Resumed` tooltip in `Recent Attempts`, and AI `.md` `Timer Note`.

---

## 6. Resiliency, History & Single-Active-Tab Lock

### 6.1 Drift-Free Timer & Crash Recovery
* While a tab stays open (active or backgrounded), remaining and overtime seconds derive from a wall-clock `endsAt` epoch timestamp synced on tick, `visibilitychange`, and `focus`.
* Opening `/` with an active unfinished session opens a **locked** recovery modal (no close `X`; Escape and outside-click disabled so undecided `Time Up` sessions are never silently stranded):
  * **Strict mode (2 states):** *In-Progress* (live countdown until `HH:MM`) | *Time Expired* (`Submit & View Result` / `Discard`).
  * **Flexible mode (4 states):** *Instructions not started* | *Paused mid-test / Test Paused* | *Time Limit Reached* (`Submit & View Result`, `Continue in Overtime`, `Save for Later`, `Discard & Start New`) | *Paused in Overtime*.

### 6.2 `Recent Attempts` (IndexedDB-Backed)
* **Saved In-Progress Drafts (separate store, up to 5 drafts):** Immune to `Clear History`. Active sessions are automatically stashed as drafts if the user opens another draft/result/retake from `Recent Attempts`. Status badges: `In Progress`, `Paused`, `Time Up`, `Overtime`, `Time Expired`. Zero-answered drafts discard immediately; answered drafts ask confirmation.
* **Completed Attempts (rolling cap of last 20 non-favorites):**
  * Users can **star/favorite** any attempt so it is exempt from automatic cap pruning and `QuotaExceededError` eviction.
  * Badges: non-default `+X / -Y` marking scheme, `N to grade` (with tooltip — blank/skipped subjective & empty `"Other"` count as Unattempted, not pending), `+Xm Ys overtime`, and `Resumed` (with `Paused X× (duration)` tooltip).
  * Actions: `Favorite`, `View Result`, `Retake` (preserves full config), `Delete` (asks confirmation for favorites), and `Clear History` (mixed-history modal stacks `Clear Non-Favorites`, `Delete All (incl. Favorites)`, and `Cancel` cleanly; drafts are untouched).

### 6.3 Strict Route Guards & Single-Active-Tab Lock
* **Route Guards:** Unstarted `/#/test` or `/#/result` redirects to `/`; mid-test `/#/result` redirects back to `/#/test` (prevents answer leaks); completed `/#/test` redirects to `/#/result` (prevents flash).
* **Single Active Tab (all routes):** Opening a second tab shows a lock screen (`Move Test to This Tab` when the other tab is on `/#/test`, else `Use This Tab Instead`, plus `Keep Other Tab Active`). Shows `(Paused)` when the other tab is paused. Taking over flushes the previous tab, rehydrates state fresh, syncs locale/history, and routes `/` straight to `/#/test` when moving an active test (so `Time's Up!` or `Exam Paused` never appears on the Homepage). Standalone offline `.html` files are unaffected.

---

## 7. Result Page, Analytics, Retake & Exports

* **Title & Status Pills:** `{Test Name} - Result`, plus optional `+Xm Ys overtime` and `Paused X× (duration)` / `Timer paused / resumed` pills.
* **Primary KPI Row & Outcome Strip:** `Total Score`, `Score Percentage`, `MCQ Accuracy` (attempted MCQs only), `Time Spent` *(when duration > 0, noting overtime)*, plus `Total Questions`, `Correct`, `Incorrect`, `Unattempted`, and `Pending Grading` (`All Graded` when all subjective/custom responses are graded).
* **Marking Scheme Banner:** Shows exact active `+marks` / `-penalty` (or no-negative-marking note).
* **Topic-wise Accuracy Breakdown:** Rendered when questions include `topic` tags, with color-coded progress bars.
* **Multi-Select Outcome Filter + Composable Marked Toggle:** Filter by `Correct`, `Incorrect`, `Unattempted`, `Subjective` *(when present)*, and `Marked for Review` *(when present)*, with counts, `Clear Filters`, friendly empty filter state, and a print-only active-filter header (`print:hidden` chips).
* **Question-wise Review & Manual Grading:**
  * Shows `Q#`, `topic` pill, `Marked` badge, silent `timeSpentSec` badge, option highlighting (solid green correct, solid red wrong, dashed green missed correct — no empty radio circles), blockquote for Subjective/`Other` answers, and optional `explanation` block.
  * Blank subjective and empty `"Other"` responses are treated as **Unattempted (0 marks)**.
  * **Quick Grade** (`Incorrect (-neg / 0)`, `Correct (+marks)`, and `Partial` numeric input bounded to `[-neg, +marks]` with `step="any"`), updating dashboard totals live and persisting to IndexedDB (immediate for Quick Grade buttons, debounced + flushed on unmount for `Partial` input).
* **Live Retake Loop:** **`Retry Incorrect & Skipped (N)`** (scales duration proportionally from configured `duration`, appends `— Retry` to title) and **`Retake Full Quiz`**, both preserving custom weights and settings.
* **Export Result Menu:**
  * **`Download PDF`:** `window.print()` with print-optimized styles and collision-resistant filename `<test_name>_test_result_<YYYY-MM-DD_HH-mm>`.
  * **`Download HTML` / `Save Updated HTML`:** Single-file offline interactive review snapshot (100% isolated from live app `localStorage`/`IndexedDB`). In standalone mode, re-exports the pristine pre-mount snapshot with updated `manualScore`, `locale`, `isDarkMode`, and telemetry.
  * **`Download text summary` (`.md`)** *(with `(i)` info note)* & **`Copy for AI`:** AI-ready Markdown containing tutor instructions, test summary, overtime pacing cue, pause telemetry (`Paused X× (total Y) / resumed`), marking scheme, topic breakdown, per-question `Time Spent`, options, student/correct answers, and explanations.
* **`Exit to Home`:** Confirmation dialog summarizing saved history status (or storage error warning) before clearing the active session.

---

## 8. Multi-Language Support (i18n)
* Supports **English (`en`)**, **ગુજરાતી (`gu`)**, and **हिन्दी (`hi`)**, designed for easy extension.
* Language switcher available in `PageHeader` and `InstructionsDialog`, persisted to `localStorage` (and carried into standalone HTML exports without modifying live preferences when opened offline).
* Uses Western Arabic digits (`0–9`) consistently across locales (`-u-nu-latn`), Indic-safe fonts and matra-safe line heights.
* **Kept in English intentionally:** Core CBT action buttons (`Save & Next`, `Mark for Review & Next`, `Clear Response`, `Previous`, `End Test`, `Submit Test`, `Final Submit`, `Return to Test`, `Continue in Overtime`, `Pause`, `Resume Test`, `Resume in Overtime`, `Save for Later`, `Instructions`, `I Understand — Begin Test`, `Close Instructions`), the `aiPrompt` template body, and AI `.md` exports.
* Zero changes required to the quiz JSON schema.

---

## 9. Non-Functional Requirements & Accessibility
* **Responsive & Dark Mode:** Crisp contrast and zero horizontal overflow on Desktop (`1280×800`) and Mobile (`375×812`) across light & dark themes and all 3 locales.
* **Accessibility:** Semantic heading hierarchy (`h1` → `h2` → `h3`), proper labels on all inputs and icon-only buttons, `aria-pressed` on filter/font toggles, `aria-current="step"` on active palette button, `role="tabpanel"` / `aria-controls` on import tabs, keyed `<RadioGroup>` avoiding stale `aria-label` reuse, `SheetDescription` on mobile drawer, and touch-friendly controls (`>= 36–44px`).
* **SEO & Installability:** Canonical URL, Open Graph (`1200×630` `og-image.jpg`), Twitter cards, JSON-LD (`WebApplication` + `FAQPage`), `<noscript>` fallback, `robots.txt`, `sitemap.xml`, dynamic localized `document.title`, Web App Manifest, and service worker offline caching.
* **Safe Failure Modes:** All `localStorage`, `IndexedDB`, and clipboard calls handle exceptions gracefully with user-visible feedback.

---

## 10. Future Backlog (Not Yet Implemented)
* **Standalone HTML → Live App "Retake Quiz" Redirect:** Launch the live app directly from an offline saved `.html` file with the quiz preloaded (via compressed URL hash for smaller quizzes or fallback `.json` download for large SVG-heavy quizzes).
