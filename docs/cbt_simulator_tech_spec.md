# Technical Specification: CBT Quiz Arena

**Goal:** Structural blueprint for the 100% client-side, offline-ready Vue 3 SPA specified in [cbt_simulator_prd.md](./cbt_simulator_prd.md).  
**Coding Conventions:** See [vue3_cbt_coding_standards.md](./vue3_cbt_coding_standards.md).

---

## 1. Tech Stack & Build Configuration
* **Core:** Vue `3.5` (`<script setup lang="ts">`), TypeScript `~6.0`, Vite `8.2`, Vue Router `5.3` (`createWebHashHistory()`), Pinia `4.0` + `pinia-plugin-persistedstate`.
* **UI & Styling:** Tailwind CSS `3.4` + `@tailwindcss/typography`, Shadcn-Vue (`reka-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`), `lucide-vue-next`, `@vueuse/core`.
* **Content & Security:** `markdown-it`, `katex`, `dompurify`.
* **Offline & Single-File Exports:** `vite-plugin-pwa` (service worker precaching incl. `result-template.html`), `vite-plugin-singlefile` (`vite.standalone.config.ts` → `public/result-template.html`).
* **Testing & Coverage:** Vitest `4.1` (`jsdom`, `@vitest/coverage-v8`), Playwright `1.66` (`ast-v8-to-istanbul` via `tests/e2e/coverage-{setup,teardown}.ts`).
* **CI / Hosting:** GitHub Actions (`.github/workflows/tests.yml` using `.nvmrc` Node `24`, `.github/workflows/deploy.yml` to GitHub Pages).

### Key NPM Scripts (`package.json`)
* `npm run dev` — builds standalone template then starts Vite dev server.
* `npm run build` — `npm run build:template && vue-tsc -b && vite build`.
* `npm run type-check` / `npm run lint` — TypeScript project check (`vue-tsc --build`) and ESLint (`eslint . --fix`).
* `npm run test:unit` / `npm run test:unit:coverage` — Vitest unit tests & V8 coverage report.
* `npm run test:e2e` / `npm run test:e2e:coverage` — Playwright E2E suite (desktop + mobile) with optional V8 coverage (`COLLECT_COVERAGE=1`).

---

## 2. Directory Structure

```text
.github/workflows/
├── deploy.yml                     # GitHub Pages deployment
└── tests.yml                      # Unit + E2E + coverage artifacts (Node from .nvmrc)
public/
├── favicon.png                    # 192×192 PNG icon
├── og-image.jpg                   # 1200×630 social preview card
├── result-template.html           # Built by vite.standalone.config.ts (singlefile)
├── robots.txt
└── sitemap.xml
src/
├── components/
│   ├── home/
│   │   ├── FileQuizInput.vue      # Drag-and-drop / file picker (.json)
│   │   ├── JsonQuizInput.vue      # Raw JSON paste + live syntax/schema check
│   │   ├── LinkQuizInput.vue      # Remote URL loader, GitHub blob normalize, share link
│   │   ├── RecentAttempts.vue     # IndexedDB drafts & completed attempts UI
│   │   └── quizInputMethods.ts    # Extensible tab registry & LoadedQuizPayload type
│   ├── layout/
│   │   ├── ActionBar.vue          # GSSSB-aligned Mark & Next / Clear | Previous / Save & Next
│   │   ├── HeaderBar.vue          # Responsive header (2-row < sm), Pause, Font, Timer, Dark Mode
│   │   ├── LanguageSwitcher.vue   # Native-name selector (en / gu / hi)
│   │   ├── PageHeader.vue         # Shared header for Home, Result, TabLock
│   │   └── TabLockScreen.vue      # Single-active-tab lock UI (incl. Paused state)
│   ├── result/
│   │   ├── ExportResultMenu.vue   # PDF, HTML / Save Updated HTML, .md summary, Copy for AI
│   │   └── ResultReport.vue       # Shared live + standalone analytics, filters, Quick Grade
│   ├── test/
│   │   ├── ExamPausedOverlay.vue  # Full unmounted pause card (Resume / Save for Later / End Test)
│   │   ├── InstructionsDialog.vue # Auto-shown initial + re-openable instructions modal
│   │   ├── PaletteDrawer.vue      # 5-state desktop sidebar + mobile Sheet
│   │   ├── QuestionDisplay.vue    # Markdown + KaTeX + SVG, Other option, overtime strip
│   │   ├── SubmitConfirmationDialog.vue # Mounted in TestView root (outside paused v-if)
│   │   └── TimeUpDialog.vue       # Non-dismissible 00:00 prompt (Submit vs Overtime)
│   └── ui/                        # Shadcn-Vue primitives (button, card, dialog, input, label, radio-group, sheet, textarea)
├── composables/
│   ├── useCbtEngine.ts            # Transitions, shuffling, per-question timeSpentSec
│   ├── useRemoteQuiz.ts           # URL normalize, cache revalidation, cache-bust refresh
│   ├── useSingleTabLock.ts        # BroadcastChannel + localStorage heartbeat lock
│   └── useTimer.ts                # Drift-free endsAt clock, Pause/Resume, Overtime, auto-submit
├── i18n/
│   ├── index.ts                   # Reactive locale state, tf(), pluralUnit(), formatters
│   ├── types.ts                   # LocaleCode & TranslationDict<T> compile-time parity
│   └── locales/{en,gu,hi}.ts      # English, Gujarati, Hindi message catalogs
├── lib/
│   ├── exportAiReport.ts          # AI-ready Markdown builder, download & clipboard copy
│   ├── exportInteractiveHtml.ts   # Injects ExportedResultPayload into pristine HTML template
│   ├── indexedDb.ts               # Zero-dep native IndexedDB wrapper (cbt-quiz-arena v1)
│   ├── quizValidator.ts           # Deep per-question & custom marking weight validation
│   ├── renderRichContent.ts       # markdown-it + katex + DOMPurify (incl. safe inline SVG)
│   ├── resultAnalytics.ts         # Marking scheme, scoring, topics, total time, formatters
│   ├── resultFilename.ts          # Collision-resistant <name>_test_result_<datetime>
│   └── utils.ts                   # cn() class helper
├── router/index.ts                # Hash history, strict route guards, dynamic document.title
├── standalone/
│   ├── StandaloneApp.vue          # Wrapper for offline single-file HTML
│   └── main.ts                    # Pre-mount HTML capture, isolated Pinia (no persistence)
├── stores/
│   ├── quizHistory.ts             # Serialized IndexedDB store for attempts & drafts
│   └── testSession.ts             # Persisted active session + non-persisted UI dialog flags
├── types/index.ts                 # Shared TypeScript interfaces & QuestionStatus const enum
├── views/
│   ├── HomeView.vue               # Hero, 3-tab importer, config, recovery modal, Recent, AI prompt, FAQ
│   ├── TestView.vue               # Orchestrates Header, Pause overlay / Test engine, modals, shortcuts
│   └── ResultView.vue             # Live result wrapper (HTML export, Retake/Retry, Exit dialog)
├── App.vue                        # Initializes history & single-tab lock gate around <RouterView />
├── main.ts
└── style.css                      # Tailwind layers, :lang(gu)/:lang(hi) typography, @media print
tests/
├── unit/*.spec.ts                 # 17 Vitest specs (composables, stores, libs, i18n, router, helpers)
└── e2e/
    ├── fixtures.ts                # Coverage-preserving page.goto/reload wrappers
    ├── coverage-{setup,teardown}.ts
    ├── helpers.ts
    └── *.spec.ts                  # home-import-config, test-engine-and-timer, result-exports-history, tabs-guards-i18n
```

---

## 3. Data Models (`src/types/index.ts`)

```typescript
import type { LocaleCode } from '@/i18n/types'

export interface RawQuestion {
  id: number | string;
  question: string;
  options: Record<string, string>; // {} for subjective
  answer: string;                  // Option key or "" for subjective
  explanation?: string;
  topic?: string;
}

export interface QuizConfig {
  title?: string;
  duration: number;                // minutes
  marksPerQuestion?: number;       // > 0 && <= 100 (default 1)
  negativeMarks?: number;          // > 0 && <= marksPerQuestion (default 0.25)
  questions: RawQuestion[];
}

export type FontScale = 'sm' | 'md' | 'lg';

export const QuestionStatus = {
  NOT_VISITED: 'white',
  NOT_ANSWERED: 'red',
  ANSWERED: 'green',
  MARKED_FOR_REVIEW: 'purple',
  ANSWERED_AND_MARKED: 'purple-green'
} as const;
export type QuestionStatus = typeof QuestionStatus[keyof typeof QuestionStatus];

export interface AttemptRecord {
  questionId: number | string;
  selectedOption: string | null;   // "OTHER" for custom response
  textResponse: string | null;     // Subjective or "OTHER" text
  status: QuestionStatus;
  manualScore?: number;            // Undefined while pending manual grading
  timeSpentSec?: number;           // Silent cumulative seconds viewing question
}

export interface SessionConfig {
  title?: string;
  duration: number;
  enableNegativeMarking: boolean;
  marksPerQuestion?: number;
  negativeMarks?: number;
  allowOtherOption?: boolean;        // default true
  enableKeyboardShortcuts?: boolean; // default false
  shuffleQuestions?: boolean;        // default false
  shuffleOptions?: boolean;          // default false
  strictExamClock?: boolean;         // default false (Flexible Practice Mode)
}

export interface SessionState {
  currentAttemptId: string | null;
  isActive: boolean;
  isCompleted: boolean;
  hasSeenInstructions: boolean;
  wasPausedOrResumed?: boolean;
  isPaused?: boolean;
  pausedAt?: number;                 // Wall-clock ms when pause started
  pauseCount?: number;
  totalPausedSec?: number;
  endsAt?: number;                   // Wall-clock deadline (or negative-offset anchor in overtime)
  config: SessionConfig;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
  currentIndex: number;
  timeRemainingSec: number;          // -1 sentinel preserved for legacy unknown time
  overtimeSec?: number;
  overtimeAccepted?: boolean;
}

export interface ExportedResultPayload {
  version: 1;
  exportedAt: string;
  locale?: LocaleCode;
  isDarkMode: boolean;
  timeRemainingSec?: number;
  overtimeSec?: number;
  wasPausedOrResumed?: boolean;
  pauseCount?: number;
  totalPausedSec?: number;
  config: SessionConfig;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}
```
*(History & Draft metadata/payload split types `HistorySummary`, `HistoryEntryMeta`, `HistoryEntryPayload`, `HistoryEntry`, `InProgressDraftMeta`, `InProgressDraftPayload`, and `InProgressDraft` are defined in `src/types/index.ts`.)*

---

## 4. Storage Architecture

### 4.1 `localStorage` Keys
| Key | Owner | Notes |
| :--- | :--- | :--- |
| `testSession` | `useTestSessionStore` | Persisted active session via `pinia-plugin-persistedstate` (`omit: ['isSubmitDialogOpen', 'isInstructionsOpen', 'isTimeUpDialogOpen', 'fontScale']`). Rehydrated on tab takeover via `rehydrateFromStorage()`. |
| `theme` | `useTestSessionStore` | `'dark'` / `'light'` (fallback: `prefers-color-scheme`). |
| `fontScale` | `useTestSessionStore` | `'sm'` / `'md'` / `'lg'`. |
| `locale` | `src/i18n/index.ts` | `'en'` / `'gu'` / `'hi'`. |
| `activeTabLock` | `useSingleTabLock` | `{ tabId, route, quizTitle?, isPaused?, ts }`, refreshed every 2s. |

All storage helpers wrap reads/writes/removes in `try/catch`. Standalone HTML files call `disablePreferencePersistence()` and `disableLocalePersistence()` before mounting (and omit `pinia-plugin-persistedstate`) so opening saved HTML files **never** touches live storage.

### 4.2 Native 4-Store IndexedDB (`src/lib/indexedDb.ts`, `src/stores/quizHistory.ts`)
* **Database:** `cbt-quiz-arena`, schema version `1` (zero external dependencies).
* **Object Stores:** `attemptsMeta`, `attemptsPayload`, `draftsMeta`, `draftsPayload` (keyPath: `'id'`).
* **Integrity & Safety:**
  * Paired meta + payload writes, updates, and deletes execute inside single atomic `readwrite` transactions resolving on `tx.oncomplete`.
  * Deep-clones Vue reactive proxies (`JSON.parse(JSON.stringify(...))`) before IndexedDB writes to prevent `DataCloneError`.
  * Serialized mutation promise queue (`writeChain`) prevents interleaving between rapid clicks and debounced grades.
  * `loadMetaFromDb()` fetches lightweight metadata + `getAllKeys()` payload verification only (no SVG payloads loaded into RAM on Home). Full records load on demand via `getFullEntry(id)` / `getFullDraft(id)`.
  * Handles `onversionchange`/`onclose` resets and retries `QuotaExceededError` by atomically pruning oldest **non-favorite** entries (attempts) or oldest drafts.
  * Caps: `MAX_NON_FAVORITE_HISTORY = 20`, `MAX_SAVED_DRAFTS = 5`. Starred (`isFavorite: true`) attempts are never auto-pruned.
  * Manual grading in `ResultReport.vue`: Quick Grade buttons persist immediately; `Partial` numeric input debounces `250 ms` and flushes in `onBeforeUnmount`.

---

## 5. Core Composables & Modules

### 5.1 CBT Engine (`src/composables/useCbtEngine.ts`)
* `initializeTest(quiz, enableNegativeMarking, options?)`: Resets all session and pause fields (`isPaused = false`, `pausedAt = undefined`, `pauseCount = 0`, `totalPausedSec = 0`, `overtimeSec = 0`, `overtimeAccepted = false`, `endsAt = undefined`), trims `title`, clamps/defaults `marksPerQuestion` / `negativeMarks`, optionally applies Fisher-Yates shuffling to questions and options (remapping `answer` key accurately), initializes Q0 as `NOT_ANSWERED` and Q1..N as `NOT_VISITED`.
* `markForReviewAndNext()`: Single merged action — checks `hasResponded()` (non-empty text for subjective/`OTHER` or non-null option). If responded → `ANSWERED_AND_MARKED` (saved!); else → `MARKED_FOR_REVIEW`. Advances index or opens `isSubmitDialogOpen` on last question.
* `saveAndNext()`: Saves (`ANSWERED` / `NOT_ANSWERED` if blank) and advances or opens `isSubmitDialogOpen`.
* `goToQuestion(index)` / `previousQuestion()`: Enforces GSSSB/GPSSB strict parity by calling `clearUnsavedResponse()` before switching questions, then flushes/restarts per-question timing.
* `clearResponse()`: Clears `selectedOption` and `textResponse`, sets `NOT_ANSWERED`.
* **Per-question time (`timeSpentSec`):** `startQuestionTimer()` returns early when `!hasSeenInstructions || isCompleted || isTimeUpDialogOpen || isPaused`. `flushQuestionTime()` accumulates elapsed integer seconds into `attempts[q.id].timeSpentSec`.

### 5.2 Timer, Overtime & Pause/Resume (`src/composables/useTimer.ts`)
```mermaid
stateDiagram-v2
    [*] --> Instructions: Start Test
    Instructions --> Running: Begin Test (hasSeenInstructions = true)
    Running --> Paused: pauseTest() (!strictExamClock)
    Paused --> Running: resumeTest()
    Running --> TimeUp: 00:00:00 (!strictExamClock, !overtimeAccepted)
    Running --> Completed: Strict expiry / Final Submit
    TimeUp --> Overtime: continueInOvertime()
    TimeUp --> Completed: submitTest()
    Overtime --> Paused: pauseTest()
    Paused --> Overtime: resumeTest()
    Paused --> SavedDraft: Save for Later (isPaused=false)
    Paused --> SubmitDialog: End Test
    SubmitDialog --> Paused: Return to Test (wasPaused)
    SubmitDialog --> Completed: Final Submit
    Overtime --> Completed: Final Submit
```
* Module-level `hasBootedThisPageLoad` flag ensures reopening a closed tab in Flexible mode restores saved `timeRemainingSec` / `overtimeSec` once (setting `wasPausedOrResumed = true`), while tab switches inside an already-open tab continue using `endsAt`.
* `syncRemainingTime()` and `startTimer()` guard `if (store.isPaused) return` and ignore undecided `Time's Up!` state (`!strictExamClock && isTimeUpDialogOpen`).
* `pauseTest()`: Guards active/flexible/started/non-paused/non-TimeUp → calls `syncRemainingTime()` **first** (aborts if hitting `00:00:00` opens `Time's Up!`) → stops interval & question timer → clears `endsAt`, closes `isInstructionsOpen` / `isSubmitDialogOpen` → sets `isPaused = true`, `pausedAt = Date.now()`, `wasPausedOrResumed = true`, increments `pauseCount`.
* `resumeTest()`: Clamps `Math.max(0, Math.round((Date.now() - pausedAt) / 1000))` into `totalPausedSec`, clears `pausedAt` & `isPaused`, reconstructs `endsAt` (`Date.now() - overtimeSec * 1000` in overtime, else `Date.now() + timeRemainingSec * 1000`), restarts question timer & main timer.
* `submitTest()`: Flushes any ongoing `pausedAt` duration into `totalPausedSec`, clears `isPaused`/`pausedAt`/`endsAt`/dialog flags, persists attempt (incl. `pauseCount`, `totalPausedSec`, `overtimeSec`), routes to `/result`.
* `computeTotalTimeSpentSec()` (`durationMin * 60 - timeRemainingSec + overtimeSec`) naturally excludes paused time because clocks freeze while paused.

### 5.3 Remote Quiz Loader (`src/composables/useRemoteQuiz.ts`)
* `normalizeQuizUrl(url)`: Converts `github.com/<owner>/<repo>/blob/<ref>/<path>` to `raw.githubusercontent.com/...`.
* `appendCacheBuster(url, ts)`: Appends `_t=<ts>` only for explicit refresh requests (`HomeView` stores/shares the clean URL).
* Default fetch uses `fetch(trimmedUrl, { cache: 'no-cache' })` (revalidates browser cache without triggering custom-header CORS preflights).
* Explicit refresh (`forceFresh: true`, triggered by the smart `Refresh` button, loading the same URL again, or the banner refresh icon) calls `fetch(bustedUrl, { cache: 'reload' })` and retries the clean URL on HTTP `400` or `403` (for signed/strict URLs).
* Validates response JSON with `validateQuizSchema()` (`src/lib/quizValidator.ts`).

### 5.4 Single-Active-Tab Lock (`src/composables/useSingleTabLock.ts`)
* Memory-only `TAB_ID` (so browser "Duplicate Tab" gets a distinct ID).
* Uses `BroadcastChannel('cbt-quiz-arena-tab-lock')` (`PING`, `PONG`, `CLAIM`, `FLUSH_ACK`, `RELEASE`) plus `localStorage` heartbeat (`HEARTBEAT_MS = 2000`, `STALE_LOCK_MS = 6000`) and `storage` event fallback.
* `ActiveTabLockInfo`: `{ tabId, route, quizTitle?, isPaused?, ts }` — metadata watcher includes `route.name`, `config.title`, `isActive`, `isPaused`.
* `flushActiveSessionNow()` returns early if `sessionStore.isPaused` (prevents mutating frozen timers on takeover).
* `takeOver()` sends `CLAIM`, waits up to `250 ms` for `FLUSH_ACK`, rehydrates locale, `testSession`, and `quizHistory` fresh, clears stale `endsAt` in flexible mode, and calls `syncRouteAfterRehydrate(previousOwnerRoute)` (routing `home` → `test` when taking over an active test so `Time's Up!` or `Exam Paused` opens directly on `/#/test`).

### 5.5 Key Library Modules
* **`src/lib/quizValidator.ts`:** Validates JSON root, non-empty `questions[]`, unique `id`, non-empty `question`, plain-object `options` of strings, `answer` key membership (or `""` for subjective), `marksPerQuestion` (`> 0 && <= 100`), and `negativeMarks` (`> 0 && <= marksPerQuestion`).
* **`src/lib/renderRichContent.ts`:** Markdown-it + KaTeX rendering passed through DOMPurify with inline `<svg>` support (strips scripts/styles/external URLs/event handlers).
* **`src/lib/resultAnalytics.ts`:** `resolveMarkingScheme()`, `formatMark()`, `isDefaultMarkingScheme()`, `computeScoringResult()` (blank subjective / empty `"OTHER"` → `unattempted`), `buildQuestionReviews()`, `computeTopicBreakdown()`, `computeTotalTimeSpentSec()`, `formatDurationSec()`.
* **`src/lib/resultFilename.ts`:** Builds `<sanitized_name>_test_result_<YYYY-MM-DD_HH-mm>` (and `_ai_feedback` suffix for `.md`).
* **`src/lib/exportAiReport.ts`:** English Markdown builder with tutor instructions (adds overtime pacing cue when `overtimeSec > 0`), `Timer Note` (`Paused X× (total Y) / resumed`, `Paused X× / resumed`, or tab-close fallback), topic breakdown, per-question `Time Spent`, options, answers, explanations, download & clipboard helpers.
* **`src/lib/exportInteractiveHtml.ts` + `src/standalone/main.ts`:** Injects `ExportedResultPayload` JSON into `#quiz-result-data` inside `result-template.html`. `src/standalone/main.ts` snapshots `pristineHtml` before `app.mount('#app')` so `Save Updated HTML` cleanly re-exports edited `manualScore` values with zero DOM bloat, hydrates `pauseCount`/`totalPausedSec`/`overtimeSec`/`locale`, and isolates storage completely.

---

## 6. Critical Edge Cases & Architectural Invariants

| # | Invariant / Edge Case | Handling |
| :---: | :--- | :--- |
| 1 | **`SubmitConfirmationDialog` placement** | Must be mounted in `TestView.vue` root **outside** `v-if="!store.isPaused"` (moved out of `PaletteDrawer.vue`) so `End Test` inside `ExamPausedOverlay.vue` works. |
| 2 | **Anti-peek pause hiding** | `<QuestionDisplay />`, `<ActionBar />`, and `<PaletteDrawer />` unmount via `v-if="!store.isPaused"` (never CSS-hidden). |
| 3 | **Pause race at `00:00:00`** | `pauseTest()` calls `syncRemainingTime()` first; undecided expiry opens `Time's Up!` and aborts pause. |
| 4 | **`Submit Test?` open at `00:00:00`** | Strict mode closes dialog & auto-submits; Flexible overtime keeps ticking; Flexible undecided pauses silently and opens `Time's Up!` on `Return to Test`. |
| 5 | **Double-pause prevention on drafts** | `Save for Later` (from `ExamPausedOverlay`, `HomeView` recovery, or `RecentAttempts` stash) flushes active `pausedAt` delta into `totalPausedSec` and stores drafts without `isPaused` so `Resume` enters the question directly. |
| 6 | **Keyboard shortcuts while paused** | `handleKeyDown` checks `P`/`p` toggle (only when `enableKeyboardShortcuts && !strictExamClock && hasSeenInstructions` and no modal/input focus), then exits immediately (`if (store.isPaused) return`) so no other key mutates answers behind the overlay. |
| 7 | **Reload / Tab 2 takeover while paused** | `isPaused: true` persists in `localStorage`; `TestView.onMounted` skips `startTimer()`/`startQuestionTimer()`, immediately rendering `ExamPausedOverlay` with zero question flash. |
| 8 | **Mobile palette open on pause/Time's Up** | Watchers on `store.isPaused` and `store.isTimeUpDialogOpen` force `isPaletteOpen = false`. |
| 9 | **Stale RadioGroup ARIA labels** | `<RadioGroup>` in `QuestionDisplay.vue` is keyed by `currentQuestion.id`. |
| 10 | **Backward system clock while paused** | `Math.max(0, Math.round((Date.now() - pausedAt) / 1000))` prevents negative `totalPausedSec`. |
| 11 | **Remote cache-bust with signed URLs** | `forceFresh` retries clean URL with `{ cache: 'reload' }` on HTTP `400`/`403`. |
| 12 | **Option A clean break on `strictExamClock`** | Replaced legacy `pauseOnClose` cleanly; no migration code retained. |

---

## 7. Routing, Guards & i18n
* **Router (`src/router/index.ts`):** `createWebHashHistory()` with lazy-loaded views (`/`, `/test`, `/result`). Strict `beforeEach` guards redirect inactive `/test` & `/result` → `/`, active mid-test `/result` → `/test`, and completed `/test` → `/result`. Updates `document.title` dynamically using active locale messages.
* **App Shell (`src/App.vue`):** Mounts `<TabLockScreen />` in place of `<RouterView />` whenever `status !== 'owner'`.
* **i18n (`src/i18n/`):** Zero-dependency reactive catalog inferred from `en.ts` via `TranslationDict<typeof en>` (compile-time key parity, verified at runtime by `i18nParity.spec.ts` incl. `{placeholder}` parity). Uses `gu-IN-u-nu-latn` and `hi-IN-u-nu-latn` for Western Arabic digits. `src/style.css` sets `:lang(gu)` / `:lang(hi)` font stacks and matra-safe line heights.

---

## 8. Testing, Coverage & CI Pipeline
* **Unit Tests (`tests/unit/*.spec.ts`):** 17 Vitest suites (`jsdom`, `@vitest/coverage-v8`) covering composables, Pinia stores, validator, renderer, analytics, exports, IndexedDB, router, and i18n parity. Baseline: **63/63 passing**, `99.81%` line coverage.
* **E2E Tests (`tests/e2e/*.spec.ts`):** Playwright suite across `desktop` (`1280×800`) and `mobile` (`375×812`) covering file/link/cache-refresh/paste import, custom weights, CBT actions, Flexible/Strict clocks, Overtime, Pause/Resume (unmount, reload, `P` toggle, `Save for Later`, `End Test`, Tab 2 takeover), Result KPIs/filters/Quick Grade/Retry Missed/standalone HTML zero-storage isolation, 200-question SVG IndexedDB persistence, multi-tab lock, and `en`/`gu`/`hi` responsiveness. Baseline: **40/40 passing**, `88.53%` line coverage.
* **Coverage Collection (`tests/e2e/fixtures.ts`):** Wraps `page.goto` / `page.reload` to flush and restart V8 coverage so hits survive full reloads and `file://` URLs map accurately via `pathToFileURL(...)` + `ast-v8-to-istanbul`.
* **CI Workflow (`.github/workflows/tests.yml`):** Runs on push to `main` and `workflow_dispatch` using `node-version-file: '.nvmrc'` (`24`). Executes unit coverage, `type-check`, `lint`, `build`, and E2E coverage, publishing a step summary table plus `unit-coverage-report` and `e2e-coverage-report` artifacts.

---

## 9. Major Decisions Log
* **GSSSB/GPSSB functional parity:** Single merged `Mark for Review & Next`, `Previous` on right next to `Save & Next`, strict `clearUnsavedResponse()` on jump, auto-shown initial `Instructions` modal, optional keyboard shortcuts (OFF by default), no progress bar or live question stopwatch.
* **Simple quiz-level marking:** Dropped per-question overrides in favor of optional root `marksPerQuestion` / `negativeMarks` (default `+1 / -0.25`, negative marking enabled by default).
* **`Strict exam clock` (default OFF) + Explicit Pause:** Replaced legacy `pauseOnClose` (Option A clean break), added separate `overtimeSec` / `overtimeAccepted` (preserving `-1` legacy sentinel), and added unmounted `ExamPausedOverlay` with optional `pauseCount` / `totalPausedSec` telemetry and `P` shortcut.
* **Native 4-store IndexedDB (Option B):** Atomic meta/payload stores for `attempts` and `drafts` (no legacy `localStorage` history migration).
* **Strict guards & single-tab lock:** Route guards prevent mid-test answer leaks; Option A takeover routes straight to `/#/test`.
* **Zero-dependency i18n (`en`, `gu`, `hi`):** Full UI localization while keeping CBT action buttons, AI prompt template, and `.md` exports in English.
* **Remote cache revalidation:** `cache: 'no-cache'` by default + single smart `Load Quiz`/`Refresh` button + banner refresh icon (`forceFresh` with `400`/`403` clean-URL fallback).
