# CBT Quiz Arena — Full Revamp Plan & Tracker

> **Purpose:** Single source of truth and stage-wise implementation tracker for the SEO, UI/UX, Accessibility, CBT Parity, and Product Architecture revamp of CBT Quiz Arena.
>
> **Status:** Stage 1, Stage 2, Stage 3, Stage 4A, Stage 4C, Stage 4D & Stage 4E complete and verified live on Chrome (Desktop + Mobile, Light + Dark, two-tab tested). Stage 4B (optional i18n/schema/IndexedDB) and Stage 5 (Future Backlog) remain.

---

## 1. Confirmed Product & CBT Behavior Decisions (GSSSB / GPSSB Parity)

These rules mirror the **functionality** (not visual styling) of the official GSSSB / GPSSB CBRT portal (`digialm.com`) and reflect explicit project decisions:

- **Single `Mark for Review & Next` button (remove `Save & Mark for Review`):**
  - If the current question has an answer selected/typed → **save it**, set status to `ANSWERED_AND_MARKED` (*"will also be evaluated"*), and advance to the next question (or open Submit Confirmation Dialog on the last question).
  - If the current question has **no** answer → set status to `MARKED_FOR_REVIEW`, and advance to the next question (or open Submit Confirmation Dialog on the last question).
  - Fixes the current bug where `markForReviewAndNext()` in `src/composables/useCbtEngine.ts` unconditionally wipes `selectedOption` and `textResponse`.
- **Action Bar layout (matching official `digialm.com` screenshot alignment):**
  - **Left side:** `Mark for Review & Next`, `Clear Response`
  - **Right side:** `Previous` *(disabled on Q1)*, `Save & Next` *(changes to `Save & Preview Submit` on the last question)*
- **Strict palette & `Previous` navigation (keep existing behavior):**
  - Clicking another question in the palette (or `Previous`) **without** clicking `Save & Next` / `Mark for Review & Next` clears the unsaved selection (`clearUnsavedResponse()`). This intentionally mirrors GSSSB/GPSSB behavior and will **not** be converted to auto-save.
- **Test Instructions Modal (official portal parity):**
  - Automatically shown **once** when a user starts a new test (`hasSeenInstructions` prevents re-showing on page refresh mid-test).
  - **Timer wait rule:** On initial open only, the countdown timer waits until the user clicks **`I Understand — Begin Test`**, so reading instructions does not consume exam time.
  - A compact **Instructions** button in `HeaderBar.vue` lets the user re-open the modal anytime during the test (does **not** pause the timer when reopened).
  - Covers (inspired by official GSSSB/GPSSB instructions): dynamic total duration, auto-submit at `00:00`, 5-state palette legend table (with *"will also be evaluated"* note on `Answered & Marked`), answering/clear/review rules, strict unsaved-selection warning, dynamic negative-marking note (`-0.25` when enabled vs none), and keyboard shortcuts list (shown only if enabled).
- **Test screen inclusions & exclusions:**
  - Excluded: progress bar, Pause button, live per-question countdown/stopwatch shown to the candidate.
  - Included: **Font Size toggle (`A-` / `A` / `A+`)** and **silent per-question time tracking (`timeSpentSec`)** displayed on Result Page and in exported `.md` summary.
- **Primary `Test Configuration` controls & collapsible `Advanced Settings` (default collapsed):**
  - Primary visible controls: `Test Name (optional)`, `Duration (minutes)`, `Enable Negative Marking (-0.25)` *(default: `true`)*, **`Strict exam clock`** *(default: `false` / OFF — short inline hint below + pinned `(i)` tooltip with full explanation)*, and `Start Test`.
    - **`Strict exam clock` ON (Real Exam Mode):** Timer keeps running if tab is closed or `Resume Later` is chosen; auto-submits at `00:00:00` with no overtime allowed.
    - **`Strict exam clock` OFF (Default — Flexible Practice Mode):** Timer pauses if tab is closed/crashed or `Resume Later` is chosen; at `00:00:00`, prompts user with **`Submit Test`** vs **`Continue in Overtime`**, recording overtime separately until submitted.
  - Under collapsed **`▸ Advanced Settings`** (symmetrical 2×2 grid, small badge when any option differs from default, pinned `(i)` tooltip on each setting):
    - `Allow custom "Other" answer on MCQs` — **default: `true` (ON)**
    - `Enable Keyboard Shortcuts` — **default: `false` (OFF)** *(so exam candidates don't build habits that don't exist in the real GSSSB/GPSSB portal)*
    - `Shuffle Questions` — **default: `false` (OFF)**
    - `Shuffle Options` — **default: `false` (OFF)**
- **AI Prompt UX (universal, zero restrictions):**
  - Do **not** restrict users with language dropdowns or feature checkboxes.
  - Keep **one universal, copy-pasteable Output Format Prompt** designed to be appended right after whatever the user asks the AI (any topic, any language, any difficulty, any count), including optional `explanation` and `topic` fields.
  - Present it with a concise 3-step micro-guide (`1. Ask AI for your quiz` → `2. Paste this format prompt after your message` → `3. Paste JSON into "Paste JSON" tab`) and quick-open links (`ChatGPT`, `Gemini`, `Claude`).
- **Dependencies approved:**
  - Install `@tailwindcss/typography` (so `prose prose-sm` properly styles Markdown).
  - Remove unused duplicate dependencies `@lucide/vue` and `radix-vue`.
- **Standalone HTML enhancements:**
  - **Re-download updated HTML** after editing manual subjective grades offline → included in **Stage 3**.
  - **Retake Wrong / Full Quiz from live app** → included in **Stage 3**.
  - **Retake from standalone HTML via redirect to live app with preloaded quiz** → deferred to **Stage 5 (Future Backlog)**.
- **Negative marking default:**
  - `Enable Negative Marking (-0.25)` is **enabled (`true`) by default** on Home `Test Configuration`.
- **Non-technical, subject-agnostic copy:**
  - Avoid developer jargon like `"PWA"` in user-facing UI/SEO/share cards (use plain language like `"Works Offline"` / `"install as an app from your browser"`).
  - Frame the app broadly for **any subject and any language** (not limited to Math or Gujarati).
- **Local Quiz History retention decision:**
  - Store the last **20 non-favorite completed attempts** (newest first) in `localStorage` with graceful quota-error pruning (drops oldest **non-favorite** entries first).
  - Users can **star/favorite** any attempt (`isFavorite?: boolean`); favorited attempts are **never auto-deleted** unless manually deleted.
  - Per-attempt **Favorite**, **View Result**, **Retake**, and **Delete** actions, plus **Clear History** (defaults to non-favorites; explicit confirmation before deleting favorites). No complex auto-delete-by-days setting.

---

## 2. Updated Optional Schema Extensions (Backward-Compatible)

All new fields are optional so existing quiz JSON files keep working unchanged. Per-question `marks` / `negativeMarks` and quiz-level custom mark weights are intentionally **omitted** to keep the schema and AI output simple and reliable (`+1` / optional `-0.25`).

### `QuizConfig` (`src/types/index.ts`)
- `title?: string` *(already implemented)*
- `duration: number`
- `questions: RawQuestion[]`

### `RawQuestion` (`src/types/index.ts`)
- `id: number | string`
- `question: string`
- `options: Record<string, string>`
- `answer: string`
- `explanation?: string` *(new — shown on Result Page and in HTML/PDF/AI exports)*
- `topic?: string` *(new — enables topic-wise accuracy breakdown and stronger AI feedback)*

### `AttemptRecord` (`src/types/index.ts`)
- `questionId: number | string`
- `selectedOption: string | null`
- `textResponse: string | null`
- `status: QuestionStatus`
- `manualScore?: number`
- `timeSpentSec?: number` *(new — silent cumulative seconds spent viewing this question)*

### `SessionState` / `ExportedResultPayload`
- `endsAt?: number` *(new — wall-clock epoch ms timestamp replacing drift-prone decrementing interval)*
- `hasSeenInstructions?: boolean` *(new — ensures initial Instructions modal appears once per test)*
- `config.allowOtherOption?: boolean` *(default `true`)*
- `config.enableKeyboardShortcuts?: boolean` *(default `false`)*
- `config.shuffleQuestions?: boolean` *(default `false`)*
- `config.shuffleOptions?: boolean` *(default `false`)*
- `config.strictExamClock?: boolean` *(default `false` — replaces `pauseOnClose` with Option A clean break; `true` = continuous clock + auto-submit, `false` = pause on close/crash + optional overtime at `00:00:00`)*
- `overtimeSec?: number` *(default `0` — tracks elapsed overtime separately so `timeRemainingSec === -1` stays reserved as the legacy "unknown time" sentinel)*
- `overtimeAccepted?: boolean` *(default `false` — on `SessionState` / `InProgressDraft`; distinguishes undecided `Time Up` prompt from active overtime)*
- `wasPausedOrResumed?: boolean` *(optional flag powering a subtle notice tag on Result Page, `Recent Attempts`, and AI `.md` summary when an attempt was paused/resumed — kept separate from overtime badges)*

---

## 3. Stage-Wise Implementation Plan & Tracker

### Stage 0 — Live Chrome Audit Baseline
- [x] Run full desktop (~1280px) & mobile (~375px) inspection on `http://localhost:5173/#/` via Chrome DevTools.
- [x] Record exact visual, overflow, contrast, console, network, and a11y observations in **Section 4** below.
- [x] Prioritize all newly discovered live rendering issues into Stage 1, Stage 2, and Stage 3.

---

### Stage 1 — Dependencies, Core Fixes, Dark Mode, A11y & GSSSB Test Parity (P0)

**Goal:** Fix all confirmed live bugs, dark mode contrast failures, accessibility issues, dependencies, and align Test Page behavior strictly with official GSSSB/GPSSB functionality.

#### 1A. Dependencies & Repository Hygiene
- [x] Install `@tailwindcss/typography` and register it in `tailwind.config.js` so `prose prose-sm` formats Markdown properly.
- [x] Remove unused duplicate packages `@lucide/vue` and `radix-vue` from `package.json`.
- [x] Fix favicon path in `index.html` (`./favicon.png` instead of root-relative `/favicon.png`, and converted/resized the 376 KB JPEG-as-PNG into a genuine 38 KB 192×192 PNG).
- [x] Remove unused Vite template files (`public/icons.svg`, `public/favicon.svg`, `src/assets/hero.png`).

#### 1B. CBT Engine, Timer & Silent Per-Question Time Tracking
- [x] Merge `saveAndMarkForReview` and `markForReviewAndNext` into a single `markForReviewAndNext()` in `src/composables/useCbtEngine.ts`:
  - If `hasResponded()` → save with `QuestionStatus.ANSWERED_AND_MARKED` and advance (or open Submit dialog on last question).
  - If not responded → set `QuestionStatus.MARKED_FOR_REVIEW` and advance (or open Submit dialog on last question).
- [x] Add `previousQuestion()` in `src/composables/useCbtEngine.ts` (delegating to `goToQuestion(currentIndex - 1)`, preserving strict `clearUnsavedResponse()` parity; disabled on Q1).
- [x] Keep `clearUnsavedResponse()` behavior on palette clicks (strict GSSSB parity).
- [x] Update palette legend wording for `ANSWERED_AND_MARKED` to `"Ans. & Marked (evaluated)"`.
- [x] Fix timer drift in `src/composables/useTimer.ts` & `src/stores/testSession.ts`:
  - Persist `endsAt` (epoch ms) when the user begins the test (after closing initial Instructions modal).
  - Compute `timeRemainingSec = Math.max(0, Math.round((endsAt - Date.now()) / 1000))` on each tick and on `visibilitychange` / `focus`.
  - Keep backwards compatibility for legacy `localStorage` sessions missing `endsAt`.
- [x] Add silent **per-question time tracking (`timeSpentSec`)**:
  - Track `activeQuestionStartedAt` in memory while on `/test` (flushing elapsed seconds into `store.attempts[q.id].timeSpentSec` on question change, visibility hide, submit, and unmount; paused during initial pre-test Instructions modal).
  - Do **not** display a live question stopwatch on the Test screen.
- [x] Add optional **keyboard shortcuts** on `/test` (active **only** when `store.config.enableKeyboardShortcuts === true`, ignored inside `<input>`/`<textarea>`):
  - `1–4` / `A–D` select option
  - `Enter` Save & Next
  - `ArrowLeft` Previous
  - `M` Mark for Review & Next
  - `C` Clear Response
  - `?` Toggle Instructions modal

#### 1C. Action Bar, Instructions Modal, Font Size & Mobile Test Polish
- [x] Update `src/components/layout/ActionBar.vue`:
  - Remove the second review button (`Save & Mark for Review`).
  - Layout: **Left** → `Mark for Review & Next`, `Clear Response` | **Right** → `Previous`, `Save & Next` (changes to `Save & Preview Submit` on last question).
  - No progress bar, no Pause button.
  - Fix 375px mobile layout so buttons don't orphan awkwardly or use ambiguous labels like `Save+Mark` (switches `Mark & Next` → `Mark` on last question).
- [x] Create `src/components/test/InstructionsDialog.vue` (English, modeled after official GSSSB/GPSSB instructions):
  - Shows automatically once when entering a new test (timer starts on clicking **`I Understand — Begin Test`**).
  - Re-openable anytime via an **`Instructions`** button in `HeaderBar.vue` (does not pause timer on reopen).
  - Displays dynamic duration, 5-state palette symbol table (with *"will also be evaluated"* note), answering/review/unsaved-navigation steps, dynamic negative-marking rule, and shortcut list only if enabled.
- [x] Add **Font Size toggle (`A-` / `A` / `A+`)** in `HeaderBar.vue` (persisted safely in `localStorage`, scales `QuestionDisplay.vue` and `ResultReport.vue`).
- [x] Fix **mobile floating `PaletteDrawer` overlap** on 375px screens:
  - Move/integrate the trigger (with `aria-label` and `X / N` indicator) inside `QuestionDisplay.vue` header so it never overlaps `ActionBar` buttons or answer options.
  - Fix auto-focus border glitch on palette button `1` and `Blocked aria-hidden` warning when opening the mobile Sheet.
- [x] Respect `store.config.allowOtherOption` (default `true`) in `QuestionDisplay.vue`, and remove the literal `"OTHER."` prefix before `"Other (Write Answer)"`.
- [x] Fix **Q15 / visual option card alignment** (`QuestionDisplay.vue`, `ResultReport.vue`):
  - Center SVGs and vertically align radio circle/checkmark + `A.`/`B.`/`C.`/`D.` label in 2×2 visual option cards.
  - Remove empty radio circles on unselected Result review options so they don't look clickable.
  - Fix Demo Quiz Q15 giveaway (`quiz.json`): remove `"Humans"` label from option A only *(takes effect on live **Load Demo Quiz** once pushed to GitHub `main`)*.
- [x] Fix **`SubmitConfirmationDialog` count clarity** (`SubmitConfirmationDialog.vue`): clearly distinguish `"Not Answered"` vs `"Not Visited"` vs `"Marked (No Answer)"` so totals visibly add up to `N`.

#### 1D. Validation, Dark Mode, Mobile Overlays & Accessibility Fixes
- [x] Strengthen `src/lib/quizValidator.ts` to validate each item in `questions[]`:
  - Duplicate `id` values
  - Non-empty string `question`
  - `options` is a plain object (not `null` or array)
  - `answer` matches an existing key in `options` for MCQs (or `""` for subjective)
  - Report exact question number + reason (e.g., `Question #4: answer "E" does not match options A, B, C, D`)
- [x] Fix **Export Result dropdown clipping on 375px mobile** (`ExportResultMenu.vue`):
  - Anchor properly within the viewport (`fixed left-3 right-3 top-[3.75rem]` on `< sm`) so `"SAVE REPORT"` and icons never clip off the left edge.
  - Inline the `(i)` note beneath `"Download text summary"` so it never covers `"Copy for AI"`, match `aria-label` to visible copy, and guard hover+click race.
- [x] Fix **stale `aria-label` on `RadioGroupItem` across questions** (`QuestionDisplay.vue`): key `<RadioGroup>` by `currentQuestion.id` so DOM nodes aren't reused with previous questions' labels.
- [x] Fix **all dark mode contrast bugs**:
  - `src/components/result/ResultReport.vue`: negative marking banner, unattempted badge, option highlight states (`bg-green-50`, `bg-red-50`, `bg-green-50/30`), subjective blockquote (`bg-amber-50/50 text-foreground`), and Quick Grade active buttons.
  - `src/views/HomeView.vue`: Resume Session dialog time-remaining box, disabled `Start Test` contrast, and dark-mode `Load Demo Quiz` contrast.
- [x] Fix **overlapping `Copy` button & height on AI Prompt `<pre>`** in `src/views/HomeView.vue` (slim header bar above the code block + `max-h-[260px]` scroll).
- [x] Fix **3-tab wrapping on 375px mobile** (`HomeView.vue`): single-row `grid-cols-3` layout with tighter padding so `"Paste JSON"` doesn't wrap or clip.
- [x] Fix `Test Configuration` keyboard accessibility (`HomeView.vue`): native `<fieldset :disabled="!quizData">` plus helper text explaining why it is locked.
- [x] Add **confirmation dialog on `Exit to Home`** in `ResultReport.vue` / `ResultView.vue` (and neutralize its harsh red styling on the completed Result screen).
- [x] Fix **Result Filter bar minor polish**: add icon to `Subjective` filter chip, add `Clear Filters` button, and add friendly empty state when a filter matches 0 items.
- [x] Fix **Pending Grading card** in `ResultReport.vue` to accurately decrement as subjective questions are graded (`"All Graded"` when 0 remain).
- [x] Wrap `localStorage` persistence writes safely against quota errors and wrap `navigator.clipboard.writeText(...)` calls in `try/catch` with user feedback.
- [x] Fix **console, DevTools & A11y issues**:
  - Replace deprecated `next()` callback in `src/router/index.ts` navigation guard (`VUE_ROUTER_R0025`).
  - Add `SheetDescription` to mobile `PaletteDrawer` `SheetContent`.
  - Associate/name unlabeled form inputs (`#quiz-file-input`) flagged by DevTools Issues.
  - Add `aria-label` to all mobile icon-only buttons (`End Test`, `Instructions`, `PaletteDrawer` trigger & close `X`, `Export Result`, `Exit to Home`).
  - Add `aria-controls` + `role="tabpanel"` on the 3 import tabs (`HomeView.vue`).
  - Fix heading hierarchy: Home (`h1` → `h2`), Test (`sr-only` `h1`, `h2` palette).
  - Add `aria-pressed` on filter pills (`ResultReport.vue`) and `aria-current="step"` on active palette button (`PaletteDrawer.vue`).
  - Improve mobile touch targets toward `>= 40–44px` (tabs, demo buttons, Clear, Quick Grade, `ActionBar`).

---

### Stage 2 — First-Time User Experience, Home Redesign, Advanced Settings & SEO/PWA (P1)

**Goal:** Make the app immediately clear to non-technical students, keep configuration clean, streamline the universal AI prompt flow, and improve search/share discoverability.

#### 2A. Home Page Onboarding & Collapsible Advanced Settings
- [x] Clear plain-language hero value proposition (*any subject, any language, math equations, visual diagrams, no login*), avoiding duplicate Header brand + `<h1>` repetition on Home.
- [x] Compact **3-step "How It Works"** strip (`1. Generate with AI` → `2. Import & Practice` → `3. Review & Improve`).
- [x] Auto-scroll and highlight `Test Configuration` / `Start Test` after loading a quiz (file, link, or demo).
- [x] Add collapsible **`▸ Advanced Settings`** section inside `Test Configuration` (default collapsed, shows `"N customized"` badge when any value differs from default):
  - `Allow custom "Other" answer on MCQs` *(default: ON)*
  - `Enable Keyboard Shortcuts` *(default: OFF)*
  - `Shuffle Questions` *(default: OFF)*
  - `Shuffle Options` *(default: OFF — remaps `answer` key accurately)*
- [x] Keep **Load Demo Quiz** & **Download Demo JSON** prominent and clearly separated from the 3 import tabs.
- [x] Improve empty-state hints on `Paste JSON` (includes `title`, `topic`, `explanation`, SVG, subjective examples in placeholder) and `From Link` (brief note that shareable link appears once a valid URL is entered).
- [x] Auto-convert GitHub `blob/` URLs (`github.com/.../blob/...`) to `raw.githubusercontent.com/...` in `src/composables/useRemoteQuiz.ts` & `src/components/home/LinkQuizInput.vue`.
- [x] Compact FAQ section (`<details>`/`<summary>`) on Home (matches JSON-LD `FAQPage`).

#### 2B. Universal AI Output-Format Prompt Card (Unrestricted)
- [x] Keep **one universal Output Format Prompt** (no language dropdowns or feature checkboxes) designed to be appended right after whatever the user asks the AI (any topic, any language, any count, any difficulty).
- [x] Update the prompt to mention optional `explanation` and `topic` fields while keeping `title`, `duration`, `questions` (`id`, `question`, `options`, `answer`), LaTeX, Markdown, and inline `<svg>` concise and clear.
- [x] Add a crisp 3-step usage note right above the prompt box + quick-open links (`ChatGPT`, `Gemini`, `Claude`) + slim `Copy Prompt` bar with `max-h-[480px]` scroll container.

#### 2C. SEO, Metadata & PWA
- [x] Add `canonical`, `og:url`, `og:image` (1200×630 `public/og-image.jpg`, 108 KB — *Works Offline*, *Any Subject & Language*, *AI Feedback Loop*), `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`, and `apple-touch-icon` (`180×180`) to `index.html`.
- [x] Add JSON-LD structured data (`WebApplication` + `FAQPage`) to `index.html` (validated via `JSON.parse`).
- [x] Add static `<noscript>` summary / lightweight crawlable content inside `index.html`.
- [x] Add dynamic `document.title` updates per route in `src/router/index.ts`.
- [x] Add `public/robots.txt` and `public/sitemap.xml`.
- [x] Add Web App Manifest (`manifest.webmanifest`) + service worker (`vite-plugin-pwa`, precaching 37 entries including `result-template.html`).
- [x] Evaluated GitHub Pages routing: retained `createWebHashHistory()` to guarantee zero subpath 404s and preserve backward compatibility with `?test=` share links.
- [x] Update `README.md` to document all current and revamped features.

---

### Stage 3 — Result Analytics, Question Time Display, Learning Loop & Local History (P2)

**Goal:** Turn every completed quiz into a complete study & improvement loop.

#### 3A. Richer Result Page & Exports
- [x] Display **Score %**, **MCQ Accuracy %**, and **Total Time Spent** cards on `ResultReport.vue` (reusing calculations already in `exportAiReport.ts`).
- [x] Display **per-question time taken** (`timeSpentSec`, e.g. `42s` or `1m 18s`) as a subtle badge on each review card in `ResultReport.vue`.
- [x] Include **per-question time taken** in `src/lib/exportAiReport.ts` (`.md` summary & Copy for AI) so the AI can spot slow topics too.
- [x] Display optional **`explanation`** block under each question on `ResultReport.vue` (and include in PDF/HTML/AI exports).
- [x] Add **topic-wise accuracy breakdown** when questions include `topic`.
- [x] Add **`Marked for Review` filter** pill alongside Correct/Incorrect/Unattempted/Subjective.

#### 3B. Standalone HTML Re-Download (Updated Manual Grades)
- [x] Capture the **pristine pre-mount HTML** in `src/standalone/main.ts` before `app.mount('#app')` runs.
- [x] Enable **"Save Updated HTML"** inside `ExportResultMenu.vue` in standalone mode, re-injecting the latest `ExportedResultPayload` (including edited `manualScore`, `timeSpentSec`, `isDarkMode`, `exportedAt`) into `#quiz-result-data` and downloading a fresh `.html` file (zero template bloat!).

#### 3C. Retake Full Quiz & Retake Wrong / Unattempted (Live App)
- [x] Add **"Retry Incorrect & Skipped"** and **"Retake Full Quiz"** buttons on the live Result Page (reusing quiz config, appending `— Retry` to title, scaling default duration proportionally).

#### 3D. Local Quiz History (`Recent Attempts`)
- [x] Persist the last **20 non-favorite completed attempts** (newest first) in `localStorage` with graceful `QuotaExceededError` pruning (auto-drop oldest **non-favorite** entries first; never auto-delete favorites).
- [x] Support **Favorite / Star** toggle (`isFavorite?: boolean`) so important attempts stay pinned until manually deleted.
- [x] Auto-save a completed attempt into history on test submission (and update its stored `manualScore` when Quick Graded on the Result Page).
- [x] Render a compact **`Recent Attempts`** section on Home (only shown when ≥1 attempt exists) with Test Name, Date, Score / Accuracy, `Favorite`, `View Result`, `Retake`, per-item `Delete`, and `Clear History` (defaults to non-favorites, explicit confirmation before deleting favorites).

---

### Stage 4 — Next Up: Multi-Test Resume, i18n, Flexibility & Visual Polish (P3)

**Goal:** Improve mid-test recovery without losing progress, broaden accessibility/language reach, and polish remaining minor mobile QA items.

#### 4A. Mid-Test Recovery, "Resume Later" & Advanced Settings Tooltips
- [x] Add **5th Advanced Setting: `Pause timer if tab is closed / crashed`** (`config.pauseOnClose`, **default: `false` / OFF**):
  - **When `OFF` (default — Strict Exam Clock):** `endsAt` keeps counting in real wall-clock time even when the tab is closed or saved via `Resume Later`. On reopen, modal displays live countdown from `endsAt - Date.now()` with a note *"(Timer keeps running until HH:MM)"*; if expired (`<= 0`), shows **"Time Expired"** with **"Submit & View Result"** and **"Discard"** instead of **"Resume Test"**.
  - **When `ON` (Crash-Safe / Pause-on-Close):** While the tab stays open (active or backgrounded), `endsAt` still runs accurately with zero drift. When the tab is closed, crashes, or device dies, reopening ignores the stale `endsAt` and restores `store.timeRemainingSec` (persisted every second, accurate to ~1s without relying on fragile `beforeunload`/`pagehide`); a fresh `endsAt` starts when clicking **`Resume Test`**. Modal notes *"(Timer paused when tab closed)"*.
  - Keep **no Pause button** inside `/test` itself (preserving GSSSB/GPSSB exam-screen parity).
- [x] Fix **stale timer display on `In-Progress Session Detected` modal** (`src/views/HomeView.vue`): compute remaining time live from `store.endsAt - Date.now()` when `pauseOnClose` is `false` (and from `store.timeRemainingSec` when `pauseOnClose` is `true`).
- [x] Add **3-option recovery modal** (`Resume Test`, `Resume Later`, `Discard & Start New`) when an active session is detected on Home.
- [x] Support **`In Progress` entries inside `Recent Attempts`** (`src/stores/quizHistory.ts` / `RecentAttempts.vue`):
  - Store saved in-progress attempts separately from completed attempts (`quizDrafts`, capped at 5 active drafts) so clicking **`View Result`**, **`Retake`**, or starting a new quiz never silently overwrites a saved mid-test session.
  - Display a distinct **`In Progress`** pill, `answered / total`, and remaining time (live deadline note if strict, or *"Paused"* badge if `pauseOnClose` is `true`), with **`Resume`** and **`Discard`** actions (no score/accuracy until submitted).
  - Track `wasPausedOrResumed?: boolean` and show a subtle **`Timer paused / resumed`** / **`Resumed`** badge on the **Result Page**, in **`Recent Attempts`**, and in the exported **AI `.md` summary** whenever an attempt was resumed after closing/pausing.
- [x] Add **info `(i)` tooltips to all 5 `Advanced Settings`** on Home (`HomeView.vue`): explain each option clearly in plain non-technical language using an accessible hover + pinned click/tap inline note (works even before loading a quiz, zero clipping on 375px screens).

#### 4B. Multi-Language Support & Optional Schema / Storage Enhancements
- [x] **Full Multi-Language Support (i18n):** Zero-dependency typed `src/i18n/` registry (`English`, `ગુજરાતી`, `हिन्दी`) with compile-time key parity, native-name `LanguageSwitcher` in `PageHeader` and `InstructionsDialog`, `:lang(gu)`/`:lang(hi)` offline-safe fonts & matra-safe line-heights, Western Arabic digits (`0–9`), English CBT action buttons matching GSSSB/GPSSB portals, English `aiPrompt` template & `.md` export, and standalone HTML `locale` preservation (zero quiz JSON schema changes).
- [x] **Optional quiz-level custom marking weights** (`marksPerQuestion` / `negativeMarks`, quiz-level only, default `+1 / -0.25`).
- [x] **IndexedDB migration (4-store Option B, zero-dependency):** Moved `quizHistory` and `quizDrafts` to native IndexedDB (`cbt-quiz-arena`, v1) with separate metadata/payload stores (`attemptsMeta`, `attemptsPayload`, `draftsMeta`, `draftsPayload`), ACID single-transaction writes/deletes, serialized mutation queue, `getAllKeys()` integrity verification, debounced Quick Grade saves, and on-demand payload loading (active `testSession`, `theme`, `fontScale`, and `activeTabLock` stay in `localStorage`). No `localStorage` migration/legacy history fallback (feature not yet deployed to prod).

#### 4C. Minor Visual Polish (from Live QA)
- [x] Improve **mobile `/#/test` header layout (375px)** so long quiz titles don't truncate down to `"Stage..."` (compact 2-row header on `< sm`, single-row `h-14` preserved on `sm+`).
- [x] Tighten **mobile `Submit Test?` summary cards (375px)** so `"Not Answered"` and `"Marked Only"` / `"Marked (No Answer)"` sit cleanly on a single line with balanced heights.

#### 4D. `Strict exam clock` & Overtime Mode (Replaces `pauseOnClose`, Option A Clean Break)
- [x] **Replace `config.pauseOnClose` with primary toggle `config.strictExamClock` (default: `false` / OFF — Option A clean break, no legacy `pauseOnClose` migration):**
  - Move **`Strict exam clock`** outside **Advanced Settings** on `HomeView.vue` (returning Advanced Settings to a clean 2×2 grid of 4 options).
  - Add short inline description below the label in small muted text + full explanation in a pinned hover/tap **`(i)`** tooltip.
  - **`Strict exam clock: ON`:** Keeps running across tab closes & `Resume Later`; auto-submits at `00:00:00` with no overtime allowed.
  - **`Strict exam clock: OFF` (default):** Pauses across tab closes/crashes & `Resume Later`; prompts `Submit Test` vs `Continue in Overtime` at `00:00:00` (background tab switches while open still use `endsAt` with zero drift).
- [x] **Separate overtime data model (preserves `-1` legacy sentinel on `timeRemainingSec`):**
  - Add `overtimeSec?: number` (default `0`) on `SessionState`, `ExportedResultPayload`, `HistoryEntry`, and `InProgressDraft`.
  - Add `overtimeAccepted?: boolean` (default `false`) on `SessionState` and `InProgressDraft`.
  - Reconstruct `endsAt = Date.now() - overtimeSec * 1000` on resume when already in overtime (`overtimeAccepted && overtimeSec > 0`) so overtime resumes at the exact second.
  - Add shared `computeTotalTimeSpentSec(durationMin, timeRemainingSec, overtimeSec)` helper in `src/lib/resultAnalytics.ts`.
  - Keep `wasPausedOrResumed` strictly for pauses/resumes (do **not** trigger it solely for entering overtime).
- [x] **In-test `Time's Up!` modal & Overtime UI (`TestView.vue`, `TimeUpDialog.vue`, `HeaderBar.vue`, `QuestionDisplay.vue`, `InstructionsDialog.vue`, `SubmitConfirmationDialog.vue`):**
  - Create non-dismissible **`TimeUpDialog.vue`** (no Escape / outside-click close) with **`Submit Test`** (`timeRemainingSec: 0, overtimeSec: 0`) and **`Continue in Overtime`** (`overtimeAccepted = true, endsAt = Date.now()`). Pause `questionStartedAt` while open; reopen automatically if tab is closed while undecided (`timeRemainingSec === 0 && !overtimeAccepted`).
  - Handle **`Submit Test?` open at `00:00:00` without stacking modals:**
    - `strictExamClock: true`: auto-close `Submit Test?` and auto-submit immediately.
    - `strictExamClock: false`, already in overtime: overtime keeps ticking smoothly behind `Submit Test?`.
    - `strictExamClock: false`, undecided: pause quietly at `00:00:00` (`Final Submit` records `overtimeSec: 0`; `Return to Test` opens `Time's Up!`).
  - Auto-close `InstructionsDialog` / mobile `PaletteDrawer` if open when `Time's Up!` triggers; background tab returning past `00:00:00` (before accepting overtime) opens `Time's Up!` with `overtimeSec: 0`.
  - In `HeaderBar.vue`, show orange **`+HH:MM:SS`** pill (`aria-label="Overtime elapsed"`) once `overtimeAccepted` is `true`, and scope `isLowTime` to `timeRemainingSec <= 300 && !overtimeAccepted`.
  - Show a subtle, non-blocking inline overtime notice strip above the question content once in overtime (*"Overtime mode — configured N min limit reached. Click End Test when done."*).
  - Update `InstructionsDialog.vue` bullet #2 dynamically and add a 1-line overtime note in `SubmitConfirmationDialog.vue` when `overtimeSec > 0`.
- [x] **Home Recovery Modal & `Recent Attempts` (`HomeView.vue`, `RecentAttempts.vue`, `quizHistory.ts`):**
  - `strictExamClock: true` → 2 states only (*In Progress* live deadline / *Time Expired*).
  - `strictExamClock: false` → 4 states (*Instructions not started*, *Paused mid-test*, *Time Limit Reached / `Time Up` draft*, *Paused in Overtime / `Overtime +MM:SS` + `Paused` draft*).
  - Persist `overtimeSec` and `overtimeAccepted` in `saveDraft`, `saveOrUpdateAttempt`, and `stashActiveSessionIfAny()`.
  - Show subtle **`+Xm Ys overtime`** badge on completed entries when `overtimeSec > 0`; preserve `strictExamClock` on **Retake** and **Retry** (scaling Retry duration from configured `duration`, never `duration + overtime`).
- [x] **Result Page, Standalone HTML & AI `.md` Export (`ResultReport.vue`, `ResultView.vue`, `src/standalone/main.ts`, `exportAiReport.ts`):**
  - Show total `Time Spent` (`of N min, +Xm Ys overtime`) + subtle **`+Xm Ys overtime`** pill under the title when `overtimeSec > 0`.
  - Forward & restore `overtimeSec` and `strictExamClock` in `exportInteractiveHtml`, `exportStandaloneUpdatedHtml`, and `src/standalone/main.ts`.
  - In `exportAiReport.ts`: keep **no extra Slowest Questions section** — include `- **Time Spent:** ... (incl. ... overtime)` and `- **Overtime Used:** ...` alongside existing per-question `**Time Spent:**`, plus a concise overtime-pacing cue in `AI Tutor Instructions`.

#### 4E. Strict Route Guards & Single-Active-Tab Lock
- [x] **Strict route guards (`src/router/index.ts`):** Block mid-test `/#/result` access (redirects to `/#/test` — eliminates answer-leak bug even in a single tab) and completed `/#/test` access (redirects to `/#/result` with no flash).
- [x] **Single-active-tab lock across all routes (`useSingleTabLock.ts`, `TabLockScreen.vue`, `App.vue`):**
  - Uses `BroadcastChannel('cbt-quiz-arena-tab-lock')` (`PING`/`PONG`/`CLAIM`/`FLUSH_ACK`/`RELEASE`) + `localStorage` heartbeat (`activeTabLock`, 2s tick, >6s stale expiry) with memory-only `TAB_ID` (catches `Duplicate Tab`).
  - Unmounts `<RouterView />` when blocked/displaced so inactive tabs never show `Time's Up!` on Home, run zombie timers, or overwrite `localStorage`.
  - **`Move Test to This Tab` / `Use This Tab Instead`** flushes the active tab, rehydrates `testSession` & `quizHistory` fresh from `localStorage`, restores exact remaining/overtime seconds, syncs the route (routing `/` → `/#/test` directly when taking over an active test so `Time's Up!` never appears on the Homepage), and keeps the button label matched with the `otherTabClosed` hint.
  - **`Keep Other Tab Active`** shows an honest inactive screen (*"You can safely close this tab and switch back..."* — skips blocked `window.close()` and impossible cross-window focus).
  - Locked Home recovery modal (`showResumeDialog` hides close `X` and blocks Escape/outside-click dismissal; adds **`Save for Later`** in `Time Limit Reached`) so undecided `Time Up` sessions are never silently left in `localStorage`.
  - Guarded `startQuestionTimer()` in `TestView.vue` `onMounted` so mounting directly into `Time's Up!` or a completed session does not tick `timeSpentSec`.
  - Standalone offline `.html` result exports remain completely unaffected.

---

### Stage 5 — Future Backlog

- [ ] **Standalone HTML → Live App "Retake Quiz" redirect:** Redirect from an offline saved `.html` file to the live app URL with the quiz preloaded (via compressed URL hash payload for small/medium quizzes or `postMessage` / fallback `.json` download for large SVG-heavy quizzes).

---

## 4. Live Chrome Audit Findings (Desktop ~1280×800 & Mobile ~375×812)

*Completed 2026-12-21 on `http://localhost:5173/#/` (0 console errors, 0 failed/404 network requests; no code modified).*

### Critical Live Bugs Found
1. **Export Result dropdown clips off left edge on 375px mobile:** `"SAVE REPORT"` → `"VE REPORT"`, `"TEXT & AI FEEDBACK"` → `"XT & AI FEED"`, icons clipped off-screen.
2. **Mobile floating `PaletteDrawer` button overlaps `"Mark"` in `ActionBar`** on 375px viewports.
3. **Stale `aria-label` on `RadioGroupItem` across questions:** Reused radio DOM nodes retained previous questions' labels (Q2 exposed Q1's Mumbai/New Delhi labels; Q15 exposed Q13's math labels; fresh reload left SVG options with empty `B.`/`C.`/`D.` names).
4. **Result Page & Resume Dialog Dark Mode contrast failures:** Bright unthemed cream negative-marking banner, pale-green/pink option highlights, bright white `Unattempted` pills, low-contrast subjective blockquote (~2.5–3:1 white italic text on gray), and bright Quick Grade active buttons.
5. **`Test Configuration` locked inputs remain keyboard-focusable:** Verified `#test-name` receives Tab focus and accepts typing while visually dimmed (`pointer-events-none`).

### Layout, UX & Polish Findings
- **No horizontal overflow** on Desktop (`1280/1280`) or Mobile (`375/375`) across Home, Test, and Result.
- **Home:** `Paste JSON` wraps orphaned full-width onto row 2 on 375px mobile; `AI Prompt` `<pre>` is `948.5px` tall and the `Copy` button directly overlaps prompt text on both desktop & mobile; loading Demo Quiz does not auto-scroll to `Start Test`; disabled `Start Test` and dark-mode `Load Demo Quiz` have weak contrast while disabled `Load Quiz` looks overly prominent; `From Link` lacks shareable-link hint when empty; `Paste JSON` placeholder omits `title`, SVG, and subjective.
- **Test:** Mobile `HeaderBar` fits cleanly on 1 row, but `End Test` icon lacks text/`aria-label`; `ActionBar` wraps awkwardly on 375px (`Save` | `Save+Mark` | `Mark` / orphaned `Clear`); mobile `Sheet` auto-focuses button `1` with a heavy outline; `OTHER. Other (Write Answer)` displays technical literal prefix; Q15 2×2 SVG option cards have misaligned radio/label/SVG placement (and Q15 option A alone displays `"Humans"`, giving away the answer).
- **Submit Dialog:** `"Unattempted"` silently includes `"Not Visited"` (`4 + 11 + 0 + 7 = 22` ≠ `15` total).
- **Result:** `(i)` tooltip pops downward directly over `"Copy for AI"` (and `aria-label` differs slightly from visible copy); `Pending Grading` stays `2` even after grading both subjective questions (including unresponded Q11); unselected review options show empty radio circles; `Subjective` filter chip lacks an icon; `Exit to Home` uses harsh red warning styling.

### Console, Network, Metadata & Accessibility Findings
- **Console/Network:** 0 errors, 0 failed requests (`favicon.png` loaded 200 OK locally; Demo Quiz loaded 304 OK from GitHub; KaTeX `.woff2` & Gujarati rendered cleanly). Warnings: `[VUE_ROUTER_R0025]` deprecated `next()` in navigation guard; missing `Description` / `aria-describedby` on `PaletteDrawer` `SheetContent`; DevTools Issues for unlabeled/missing-`id` form field (count: 1 each).
- **Head Metadata:** Missing `canonical`, `og:url`, `og:image`, `twitter:*`, and JSON-LD.
- **A11y:** Missing `aria-label` on mobile icon-only buttons (`End Test`, `PaletteDrawer` trigger & close `X`, `Export Result`, `Exit to Home`); missing `aria-controls` / `role="tabpanel"` on import tabs; skipped heading levels (Home `H1→H3`; Test only `H3`); mobile touch targets < 44px on theme toggle (`36×36`), demo buttons (`h=36`), tabs (`h=32`), inputs/`Start Test` (`h=40`), Copy (`h=36`), checkbox (`16×16`).
- **Confirmed Strengths:** Fast load, zero 404s, crisp KaTeX math + Gujarati script, solid light-canvas inline SVG legibility in dark mode, working multi-select result filtering, accurate live Quick Grade score persistence across reload.

---

## 5. Change Log / Decisions Tracker

| Date | Update |
|---|---|
| 2026-12-21 | Created revamp plan & tracker incorporating GSSSB/GPSSB parity notes, single `Mark for Review & Next` fix, Action Bar alignment, font-size toggle, silent per-question time tracking, standalone HTML re-download, and offline Retake Wrong Questions. |
| 2026-12-21 | Completed live Chrome audit (desktop 1280×800 + mobile 375×812, dark/light modes) and merged all newly discovered bugs into Stage 1, Stage 2, and Section 4. |
| 2026-12-21 | Updated plan with confirmed decisions: approved `@tailwindcss/typography` + cleanup of unused deps; added `Previous` button on right side next to `Save & Next`; added auto-shown `Instructions` modal (with timer waiting until initial dismissal + header re-open); kept `allowOtherOption` default `true`; dropped per-question/custom `marks`/`negativeMarks` from schema; made keyboard shortcuts optional (default OFF); grouped optional settings under collapsible `Advanced Settings`; simplified AI prompt to one universal output-format prompt (no language/feature selectors); deferred standalone HTML redirect-retake to Stage 4; set local history cap to last 20 attempts with delete/clear. |
| 2026-12-21 | Completed **Stage 1** (1A–1D): installed `@tailwindcss/typography`, removed `@lucide/vue` & `radix-vue`, resized favicon to 38 KB real PNG & removed unused template assets, implemented single `Mark for Review & Next` + `Previous` + GSSSB Action Bar alignment + auto-shown English `InstructionsDialog` (timer waits on initial open) + wall-clock `endsAt` timer + silent `timeSpentSec` tracking + font-size toggle + optional keyboard shortcuts + deep per-question validator + dark-mode/mobile/a11y fixes + `Exit to Home` confirmation. Verified live on Chrome (Desktop + Mobile, Light + Dark) and fixed 4 minor follow-up polish items (`Paste JSON` tab padding, mobile `SheetContent` focus target, `(i)` hover+click race, `Mark` wording on last question). |
| 2026-12-21 | Completed **Stage 2** (2A–2C): redesigned Home hero + 3-step How It Works + FAQ `<details>` accordion; added auto-scroll/highlight to `Test Configuration`, collapsible `Advanced Settings` (Other ON, Shortcuts OFF, Shuffle Questions/Options OFF with Fisher-Yates & answer-key remap), GitHub `blob/` → `raw` auto-convert in `useRemoteQuiz`/`LinkQuizInput`, enriched `Paste JSON` placeholder, universal unrestricted AI Output Format Prompt with quick-open links (`ChatGPT`, `Gemini`, `Claude`), full SEO metadata (`canonical`, `og:image` 1200×630 JPG, `twitter:*`, JSON-LD `WebApplication` + `FAQPage`, `<noscript>`, `robots.txt`, `sitemap.xml`, dynamic route titles), `vite-plugin-pwa` (37 precached assets incl. `result-template.html`), and refreshed `README.md`. Verified live on Chrome with 0 console errors, 0 warnings, 59/59 200 OK requests, and 0 overflow on Desktop & Mobile. |
| 2026-12-21 | Stage 2 follow-up polish: enabled **Negative Marking (-0.25) by default**, raised Universal Format Template scroll height to `max-h-[480px]`, removed `"PWA"` jargon across user-facing copy/SEO/OG image, broadened `og-image.jpg` (`Works Offline`, `Any Subject & Language`, `AI Feedback Loop`) and metadata beyond Math & Gujarati, and updated sharing FAQ (share `.json` file / paste text first; JSONBin/npoint/GitHub for links). |
| 2026-12-22 | Completed **Stage 3** (3A–3D): added `Score %`, `MCQ Accuracy %`, and `Time Spent` KPI cards, `Topic-wise Accuracy Breakdown`, per-question `timeSpentSec` / `topic` / `Marked` badges, sanitized `explanation` blocks, composable `Marked for Review` filter, `Retry Incorrect & Skipped` & `Retake Full Quiz` actions, AI `.md` Topic Breakdown + `Time Spent` + `Explanation`, standalone pre-mount HTML capture + `Save Updated HTML` offline re-export (with `data:,` icon eliminating `/favicon.ico` 404), and `quizHistory` Pinia store (20 non-favorite rolling cap, `QuotaExceededError` pruning, Favorite star exemption, Quick Grade sync, `RecentAttempts` card with delete confirmation for favorites). Verified via `type-check`, `lint`, `build`, 20/20 unit assertions, and live Chrome QA (Desktop + Mobile, Light + Dark). |
| 2026-12-22 | Stage 3 follow-up modal polish: stacked 3-button mixed-history **Clear Recent Attempts?** footer vertically in `RecentAttempts.vue` (fixing overflow), added `sm:flex-wrap` + `gap-2` in `DialogFooter.vue`, removed `sm:gap-0` override on `HomeView.vue` Resume dialog, and added mobile margins/rounding to `InstructionsDialog.vue`. Verified live in Chrome (Desktop 1280×800 & Mobile 375×812). |
| 2026-12-22 | Restructured roadmap: added **4A** (*Mid-Test Recovery, stale `endsAt` modal timer fix & "Resume Later" in Recent Attempts*), kept **4B** (i18n, custom marking weights, IndexedDB), added **4C** (mobile Test header & Submit card polish), and moved **Standalone HTML → Live App Retake redirect** to **Stage 5 — Future Backlog**. |
| 2026-12-22 | Finalized **4A** plan: added 5th Advanced Setting **`Pause timer if tab is closed / crashed`** (default **`false` / OFF** for strict continuous exam timing; when ON, restores persisted `timeRemainingSec` on reopen with zero Pause button inside `/test`), added subtle paused/resumed badge on Home `Recent Attempts` / Result Page / AI `.md` summary, and added accessible `(i)` hover+tap tooltips explaining all 5 Advanced Settings in plain language. |
| 2026-12-22 | Completed **Stage 4A & 4C**: implemented `config.pauseOnClose` (default `OFF`, fresh-boot restore on `/test` & Home without losing `endsAt` drift protection while open), live-ticking `In-Progress Session Detected` / `Test Time Expired` recovery modal with 3 options (`Resume Test`, `Resume Later`, `Discard & Start New`), separate `quizDrafts` storage (up to 5 drafts, immune to `Clear History`, auto-stashing unsaved active sessions on `RecentAttempts` clicks), `Timer paused / resumed` / `Resumed` badges + AI `.md` `Timer Note`, pinned `(i)` tooltips for all 5 Advanced Settings (working even before loading a quiz), 2-row compact mobile Test header (`HeaderBar.vue`), and single-line mobile `Submit Test?` summary cards (`SubmitConfirmationDialog.vue`). Verified via `type-check`, `lint`, `build`, 7/7 draft/export assertions, and live Chrome QA (fixed desktop tooltip pin/column alignment and mobile recovery modal grid overflow). |
| 2026-12-22 | Subjective grading UX polish: renamed `Recent Attempts` badge from `"N pending"` to **`"N to grade"`** with tooltip; updated `resultAnalytics.ts`, `ResultReport.vue`, `exportAiReport.ts`, and `quizHistory.ts` so blank/skipped subjective and empty `"Other"` responses are treated as **Unattempted (0 marks)** (recomputing `localStorage` summaries on load; no legacy blank-graded exception). |
| 2026-12-24 | Planned **Stage 4D (`Strict exam clock` & Overtime Mode)**: merged `pauseOnClose` + `allowOvertime` into a single primary toggle **`Strict exam clock`** (moved outside Advanced Settings, **default `OFF`**, Option A clean break with no legacy `pauseOnClose` migration), restoring Advanced Settings to a 2×2 grid; documented `overtimeSec`/`overtimeAccepted` model (preserving `-1` sentinel), non-dismissible `Time's Up!` modal, non-stacking `Submit Test?` behavior, 4 flexible / 2 strict recovery & draft states, inline overtime bar + orange `+HH:MM:SS` pill, distinct overtime vs resumed badges, Result/HTML forwarding, and lean AI `.md` overtime stats (no extra Slowest Questions section). |
| 2026-12-24 | Completed **Stage 4D (`Strict exam clock` & Overtime Mode)**: removed `pauseOnClose` cleanly (zero stray references), added primary `Strict exam clock` toggle (default `OFF`, short hint + pinned `(i)` tooltip) & restored 2×2 Advanced Settings, added `overtimeSec`/`overtimeAccepted` + `computeTotalTimeSpentSec`, created non-dismissible `TimeUpDialog.vue` (`hideCloseButton` on `DialogContent`), updated `useTimer`, `HeaderBar` (`+HH:MM:SS`), `QuestionDisplay` overtime banner, `InstructionsDialog`, `SubmitConfirmationDialog`, `HomeView` 2-strict/4-flexible recovery modal, `RecentAttempts` (`Time Up` / `Overtime` / `Paused` drafts & `+Xm Ys overtime` completed badge), `ResultReport`/`ResultView`/`standalone/main.ts`, and `exportAiReport.ts`. Verified via `type-check`, `lint`, `build`, 8/8 logic assertions, and live 1-min Chrome QA (fixed Result KPI spacing/color, `1 minute` singularization, and crisp mobile Submit overtime line). |
| 2026-12-24 | Completed **Stage 4E (Strict Route Guards & Single-Active-Tab Lock)**: tightened `src/router/index.ts` guards (prevents mid-test `/#/result` answer leak & completed `/#/test` flash), added `rehydrateFromStorage()` on `testSession` & `quizHistory`, created `useSingleTabLock.ts` (`BroadcastChannel` + `localStorage` heartbeat, memory-only `TAB_ID`, flush-ACK handoff, stale crash recovery) & `TabLockScreen.vue`, and gated `<RouterView />` in `App.vue` across all routes (standalone `.html` unaffected). Verified live across 2 real Chrome tabs (Desktop `1280×800` & Mobile `375×812`, 0 errors, 0 warnings). |
| 2026-12-24 | Completed **Stage 4E Option A Takeover Polish**: renamed takeover button to **`Move Test to This Tab`** when the other tab is on `/#/test` (also synced with the `otherTabClosed` hint), routed Home takeover straight to `/#/test` so `Time's Up!` opens over the test instead of Homepage, locked Home's `showResumeDialog` (no `X`, Escape/outside-click blocked) with **`Save for Later`** in `Time Limit Reached`, and guarded `startQuestionTimer()` in `TestView.vue` `onMounted`. Verified via `type-check`, `lint`, `build`, and live 2-tab Chrome QA (Desktop + Mobile, 0 errors, 0 warnings). |
| 2026-12-25 | Implemented **quiz-level custom marking weights** (`marksPerQuestion` / `negativeMarks`, Stage 4B item): optional root-level schema fields with strict validation (`marksPerQuestion > 0 && <= 100`, `0 < negativeMarks <= marksPerQuestion`, positive deduction magnitude), `resolveMarkingScheme`/`formatMark`/`isDefaultMarkingScheme` helpers in `resultAnalytics.ts`, dynamic Home `Test Configuration` inputs + inline validation + `Start Test` guard + `aiPrompt` docs + reset on quiz switch (and `Math.min(0.25, marksPerQuestion)` default when `marksPerQuestion < 0.25`), dynamic `InstructionsDialog`, `ResultReport` scheme banner/Quick Grade labels (`Correct (+N)` / `Incorrect (-M)`) + `step="any"` Partial bounds, `quizHistory.ts` full-config summary recomputation, Retake/Retry forwarding (`ResultView`, `RecentAttempts`), non-default `+X / -Y` badge in `RecentAttempts`, and dynamic `exportAiReport.ts`. |
| 2026-12-25 | Implemented **IndexedDB 4-store migration (Option B, Stage 4B)**: added zero-dependency `src/lib/indexedDb.ts` (`cbt-quiz-arena` v1 with `attemptsMeta`, `attemptsPayload`, `draftsMeta`, `draftsPayload`, ACID `tx.oncomplete` transaction helper, `onversionchange`/`onclose` resilience), added metadata/payload types in `src/types/index.ts`, rewrote `src/stores/quizHistory.ts` with serialized write mutex, atomic paired writes/deletes, `QuotaExceededError` non-favorite pruning, `getAllKeys()` integrity check, and on-demand `getFullEntry`/`getFullDraft` (no legacy `localStorage` migration), updated `App.vue`, `useSingleTabLock.ts`, `useTimer.ts`, `HomeView.vue`, `RecentAttempts.vue` (`busyItemId` spinner + `actionError` + safe async stash), and `ResultReport.vue` (immediate Quick Grade + 250 ms debounced `Partial` save with `onBeforeUnmount` flush). |
| 2026-12-25 | Implemented **Full Multi-Language Support (i18n: `en`, `gu`, `hi`, Stage 4B)**: added zero-dependency typed `src/i18n/` (`TranslationSchema` inferred from `en.ts` for compile-time key parity, `SUPPORTED_LOCALES`, `localStorage` sync without standalone side effects, `<html lang>`/`dir`, `tf()`, `pluralUnit()`, `gu-IN-u-nu-latn` / `hi-IN-u-nu-latn` formatters), `LanguageSwitcher.vue` (in `PageHeader` & `InstructionsDialog`), `:lang(gu)`/`:lang(hi)` font stacks & matra-safe line-heights in `src/style.css`, dynamic localized router titles, `TabLockScreen` & single-tab locale sync, localized validator/remote/storage errors, standalone HTML `locale` preservation (`ExportedResultPayload` only — zero quiz JSON schema changes), and full localization of Home, Recent Attempts, Test instructions/dialogs, and Result (keeping CBT action buttons, `aiPrompt` template body, and AI `.md` report in English). |
