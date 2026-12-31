# Feature Specification: Explicit Pause & Resume (Flexible Practice Mode)

**Status:** Proposed — ready for review  
**Scope:** Client-side pause/resume control when **Strict exam clock** is disabled (`strictExamClock: false`)  
**Non-goal:** Server-side proctoring / tamper-proof hiding of `localStorage` data (the app is 100% local practice)

---

## 1. Feature Summary

When **Strict exam clock** is disabled on the Home page (the default *Flexible Practice* mode), students get an explicit **Pause** button inside the **Test screen header** (`HeaderBar.vue`).

While paused:
- Both the **overall countdown / overtime clock** and the **per-question `timeSpentSec` clock** stop immediately.
- The **question area, options, action bar, and question palette are unmounted** (not just covered with CSS) and replaced by a clean **Exam Paused** overlay.
- The student can **Resume Test** (or **Resume in Overtime**), **Save for Later** (into IndexedDB `Recent Attempts`), or **End Test** (opens `Submit Test?` — returning goes back to the paused overlay).

When **Strict exam clock** is enabled (`strictExamClock: true`), the Pause button is **hidden** and pausing is **blocked in logic**, preserving authentic exam conditions.

---

## 2. State Machine

```mermaid
stateDiagram-v2
    [*] --> Instructions: Start Test
    Instructions --> Running: Begin Test (hasSeenInstructions = true)
    Running --> Paused: Click Pause (only when !strictExamClock)
    Paused --> Running: Click Resume Test
    Running --> TimeUp: Reaches 00:00:00 (!strictExamClock, !overtimeAccepted)
    Running --> Completed: Strict expiry / Final Submit
    TimeUp --> Overtime: Continue in Overtime
    TimeUp --> Completed: Submit Test
    Overtime --> Paused: Click Pause
    Paused --> Overtime: Click Resume in Overtime
    Paused --> SavedDraft: Save for Later
    Paused --> SubmitDialog: End Test
    SubmitDialog --> Paused: Return to Test (was paused)
    SubmitDialog --> Completed: Final Submit
    Overtime --> Completed: Final Submit
```

---

## 3. Data Model Changes

### Minimal Required Fields (`src/types/index.ts`, `src/stores/testSession.ts`)

| Field | Store / Type | Default | Purpose |
| :--- | :--- | :---: | :--- |
| `isPaused?: boolean` | `SessionState` (persisted in `localStorage`) | `false` | Keeps the overlay up and clocks stopped across **page reload** and **multi-tab takeover**. |
| `pausedAt?: number` | `SessionState` (persisted only while paused) | `undefined` | Wall-clock ms when pause started; cleared on resume. |
| `wasPausedOrResumed?: boolean` | Already exists everywhere | `false` | Set to `true` on manual pause (already synced to History, Result pill, HTML, and `.md` export). |

### Recommended Optional Telemetry (Non-Breaking)

| Field | Locations | Default | Purpose |
| :--- | :--- | :---: | :--- |
| `pauseCount?: number` | `SessionState`, `HistoryEntryMeta`, `InProgressDraftMeta`, `ExportedResultPayload` | `0` | Distinguishes intentional breaks (e.g., `Paused 2×`) from a tab close/crash. |
| `totalPausedSec?: number` | Same as above | `0` | Cumulative seconds spent paused so Result & AI `.md` exports show real break length. |

> **Zero quiz JSON schema changes** and **zero breaking IndexedDB changes** — all new fields are optional and default to `false` / `0` / `undefined`.  
> **Scoring & time math stay untouched:** `computeTotalTimeSpentSec()` uses `durationMin * 60 - timeRemainingSec + overtimeSec`. Because `timeRemainingSec` and `overtimeSec` freeze while paused, total time spent and per-question `timeSpentSec` automatically exclude paused time.

---

## 4. Exhaustive Edge Cases & Handling

| # | Scenario | Expected Behavior |
| :---: | :--- | :--- |
| 1 | **Strict exam clock enabled** | Pause button hidden in `HeaderBar.vue` (desktop + mobile) and `pauseTest()` returns early if `store.config.strictExamClock === true`. |
| 2 | **Before dismissing initial `Test Instructions`** | Pause button hidden (timer hasn't started yet). |
| 3 | **Reloading `/#/test` while paused** | `isPaused: true` is persisted in `localStorage`. `TestView.onMounted` skips `startTimer()` and `startQuestionTimer()`, immediately rendering the **Exam Paused** overlay with zero question flash. |
| 4 | **Hiding the question (anti-peek / a11y / print)** | Use `v-if="!store.isPaused"` to **unmount** `<QuestionDisplay />`, `<ActionBar />`, and `<PaletteDrawer />` — NOT a translucent CSS backdrop with `v-show`. Prevents squinting, `Ctrl+F` search matches, Tab focus leaks, screen-reader leaks, and `Ctrl+P` printing of the question. |
| 5 | **Pause pressed mid-thought (unsaved radio selection)** | `pauseTest()` does **not** call `switchToIndex()` or `clearUnsavedResponse()`. Selected option / typed textarea stays intact across pause, reload, and resume (palette status stays red until `Save & Next` / `Mark for Review & Next`). |
| 6 | **Pause pressed with 0s left (race at `00:00:00`)** | `pauseTest()` calls `syncRemainingTime()` **first**. If flexible mode hits `00:00:00` without overtime, `Time's Up!` opens and pausing aborts cleanly. |
| 7 | **Pause pressed during `Overtime` mode** | Allowed. Freezes `+HH:MM:SS` (`overtimeSec`), clears `endsAt = undefined`, hides question + overtime banner, and resumes counting overtime from the exact paused second. |
| 8 | **Inside `Time's Up!` modal** | Pause button hidden / blocked (timer is already frozen while deciding Submit vs Overtime). |
| 9 | **Browser tab switched (`visibilitychange`) or window focused while paused** | Both `TestView.handleVisibilityChange` and `useTimer.syncRemainingTime` guard `if (store.isPaused) return`, so neither clock can restart or overwrite `timeRemainingSec`. |
| 10 | **Keyboard shortcuts enabled (`enableKeyboardShortcuts: true`) while paused** | `TestView.handleKeyDown` guards `if (store.isPaused) return` so `A–D`, `1–4`, `Enter`, `←`, `M`, `C`, `?` cannot blindly change answers or open modals behind the overlay. Optional: allow `P` to pause/resume (only when `!strictExamClock` and not inside an input/textarea). |
| 11 | **Tab 1 is paused → Tab 2 opens `/`, `/#/test`, or `/#/result`** | Tab 2 sees `TabLockScreen` (e.g., `Active test open (Paused): "<title>"`). Clicking **Move Test to This Tab** rehydrates `isPaused: true` (plus `pauseCount`/`totalPausedSec`), routes straight to `/#/test` (Option A), and renders the **Exam Paused** overlay immediately — zero question flash, timer stays frozen. |
| 12 | **Tab 1 is paused → user closes Tab 1 → opens `/`** | Home recovery dialog recognizes `isPaused` and shows a **Test Paused** header/note with frozen remaining/overtime clock, **Resume Test** / **Resume in Overtime**, **Resume Later**, and **Discard & Start New**. Clicking Resume clears `isPaused = false` so the user enters the active question in one click. |
| 13 | **Tab 1 is paused → user clicks `Save for Later` in overlay** | Saves draft to IndexedDB with **`isPaused: false`** (so resuming later from `Recent Attempts` goes straight back to the question rather than double-pausing behind a second overlay), clears active session, navigates to `/`. On `QuotaExceededError`, stays on the overlay and displays an inline error without losing progress. |
| 14 | **Tab 1 is paused → user clicks `End Test` / `Submit Test`** | Opens `SubmitConfirmationDialog`. Clicking **Return to Test** returns to the **Exam Paused** overlay (still paused, clocks still frozen). Clicking **Final Submit** resets `isPaused = false`, saves history (with pause telemetry if adopted), and navigates to `/#/result`. |
| 15 | **Mobile palette sheet open when pause triggers** | Watch `store.isPaused` in `TestView.vue` to force `isPaletteOpen.value = false`. |
| 16 | **Header controls while paused** | Disable/hide `Instructions`, font-size toggle, and `Pause` buttons while paused so modals/controls don't stack over the overlay. Keep **Dark Mode toggle** usable so lighting remains comfortable. |
| 17 | **Mobile `375px` header width** | Row 2 currently holds `[Timer] [A] [Info] [End Test]`. Adding a compact `h-8 w-8` Pause icon button fits on `375px` in `en`, `gu`, and `hi` without wrapping or horizontal overflow (must be verified in Playwright at `375×812`). |
| 18 | **Starting a new quiz / Retake / Retry Missed** | `initializeTest()` and `clearSession()` reset `isPaused = false`, `pausedAt = undefined`, `pauseCount = 0`, `totalPausedSec = 0`. |
| 19 | **Result page, `.md` AI summary & standalone HTML export** | `wasPausedOrResumed` already renders `Timer paused / resumed`. With optional telemetry, show `Paused 2× (3m 15s)` pill on Result page & `- **Timer Note:** Paused 2× (total 3m 15s) / resumed` in `.md` export. Standalone HTML stays 100% isolated (zero `localStorage` / `indexedDB` writes). |
| 20 | **Clock manipulation / backward system clock while paused** | `Math.max(0, Math.round((Date.now() - pausedAt) / 1000))` clamps `totalPausedSec` so it can never go negative. |

---

## 5. Impact Analysis on Existing Features & Required Fixes

| Existing Feature / File | Impact | Fix Required |
| :--- | :--- | :--- |
| [useTimer.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/composables/useTimer.ts) | `startTimer()` / `syncRemainingTime()` ignore `isPaused` and can recompute `endsAt` from stale values. | Add `if (store.isPaused) return` in both `startTimer()` and `syncRemainingTime()`. Add `pauseTest()` and `resumeTest()`. Clear `isPaused` / `pausedAt` in `submitTest()`. |
| [useCbtEngine.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/composables/useCbtEngine.ts) | `startQuestionTimer()` could restart question clock while paused; `initializeTest()` wouldn't clear new fields. | Guard `if (store.isPaused) return` in `startQuestionTimer()`. Reset `isPaused`, `pausedAt`, `pauseCount`, `totalPausedSec` in `initializeTest()` (and `store.clearSession()`). |
| [useSingleTabLock.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/composables/useSingleTabLock.ts) | `flushActiveSessionNow()` only checks `endsAt`; `ActiveTabLockInfo` doesn't indicate paused state; takeover could lose `isPaused`. | Add `if (sessionStore.isPaused) return` in `flushActiveSessionNow()`. Ensure `testSession.rehydrateFromStorage()` restores `isPaused`/`pausedAt`/`pauseCount`/`totalPausedSec`. Optionally add `isPaused?: boolean` to `ActiveTabLockInfo` so `TabLockScreen` displays `(Paused)`. |
| [testSession.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/stores/testSession.ts) | New state fields must be persisted via Pinia and handled in `rehydrateFromStorage()` + `clearSession()`. | Add `isPaused`, `pausedAt`, (optional `pauseCount`, `totalPausedSec`) to state, `rehydrateFromStorage()`, and `clearSession()`. |
| [PaletteDrawer.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/test/PaletteDrawer.vue) & [TestView.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/views/TestView.vue) | **`SubmitConfirmationDialog` is currently rendered inside `PaletteDrawer.vue`.** Unmounting `PaletteDrawer` while paused would break `End Test`! | Move `<SubmitConfirmationDialog />` up into `TestView.vue` (outside `v-if="!store.isPaused"`). Guard `handleVisibilityChange` and `handleKeyDown` with `store.isPaused`. Force `isPaletteOpen = false` on pause. |
| [HeaderBar.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/layout/HeaderBar.vue) | Needs Pause button in **both** mobile (`sm:hidden`) and desktop (`hidden sm:flex`) rows, plus paused styling on timer pill. | Render Pause button only when `isActive && !isCompleted && !config.strictExamClock && hasSeenInstructions && !isTimeUpDialogOpen && !isPaused`. Hide/disable non-pause controls except Dark Mode while paused. |
| [HomeView.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/views/HomeView.vue) | Recovery dialog doesn't differentiate manual pause vs tab close; `strictClock` copy doesn't mention Pause button. | Add `isResumePaused` state messaging. Clear `isPaused = false` on `resumeTest()`, `continueFromRecoveryOvertime()`, and `saveSessionForLater()` (drafts open directly on Resume). Update `strictClockShortHint` and `strictClockDesc`. |
| [InstructionsDialog.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/test/InstructionsDialog.vue) | `timerFlexible` doesn't mention the Pause button. | Update `test.instructions.timerFlexible` in `en`, `gu`, `hi`. |
| [quizHistory.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/stores/quizHistory.ts), [ResultReport.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/result/ResultReport.vue), [exportAiReport.ts](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/lib/exportAiReport.ts), [ResultView.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/views/ResultView.vue) | *(Only if optional `pauseCount`/`totalPausedSec` telemetry is included.)* | Pass `pauseCount`/`totalPausedSec` through `saveOrUpdateAttempt()`, `ExportedResultPayload`, Result pill, and `.md` `Timer Note`. Zero change required if keeping only `wasPausedOrResumed`. |
| [TabLockScreen.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/layout/TabLockScreen.vue) | Optional clarity improvement. | Show `Active test open (Paused)` when `otherTabInfo.isPaused === true`. |
| [src/i18n/locales/](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/i18n/locales) (`en`, `gu`, `hi`) | New UI strings must keep 100% key + placeholder parity (`i18nParity.spec.ts`). | Add `test.paused.*`, `home.recovery.paused*`, updated `strictClock*`, updated `timerFlexible`, and optional Result/TabLock strings in all 3 locales. |

---

## 6. New Component: `ExamPausedOverlay.vue`

Create [src/components/test/ExamPausedOverlay.vue](file:///Users/bhargavprajapati/Documents/PDocuments/pWork/QuizUI/src/components/test/ExamPausedOverlay.vue) rendered inside `TestView.vue` `<main>` when `store.isPaused === true`:

- **Visual design:** Centered `Card` on full `bg-background` surface (works cleanly in light & dark modes, zero question content rendered underneath).
- **Content:**
  - `PauseCircle` icon + heading: **`Exam Paused`** (localized)
  - Short message explaining the timer is stopped and your progress is safe on this device.
  - Compact status chip:
    - Normal mode: `Time remaining: MM:SS` (or `HH:MM:SS`)
    - Overtime mode: `Overtime: +MM:SS`
    - Optional: `Answered: X / Y` (no question text or option preview!)
  - Inline error message if `Save for Later` fails (e.g., `QuotaExceededError`).
- **Actions:**
  - Primary button: **`Resume Test`** (or **`Resume in Overtime`**) → calls `resumeTest()`.
  - Secondary button: **`Save for Later`** → saves draft (`isPaused: false`), clears active session, routes to `/`.
  - Subtle ghost/outline button: **`End Test`** → opens `SubmitConfirmationDialog` (returning keeps the overlay active).

---

## 7. Phased Implementation Path

1. **Phase 1 — Types, Store & Core Timer/Engine Logic**
   - Update `src/types/index.ts` (`isPaused`, `pausedAt`, optional `pauseCount`, `totalPausedSec`).
   - Update `src/stores/testSession.ts` (state, `rehydrateFromStorage`, `clearSession`).
   - Update `src/composables/useTimer.ts` (`pauseTest`, `resumeTest`, `isPaused` guards in `startTimer` & `syncRemainingTime`, reset in `submitTest`).
   - Update `src/composables/useCbtEngine.ts` (`isPaused` guard in `startQuestionTimer`, reset in `initializeTest`).
   - Update `src/composables/useSingleTabLock.ts` (`isPaused` guard in `flushActiveSessionNow`, optional `isPaused` lock metadata).
2. **Phase 2 — UI Components & i18n**
   - Add `en`, `gu`, `hi` strings (`src/i18n/locales/*.ts`).
   - Create `src/components/test/ExamPausedOverlay.vue`.
   - Move `<SubmitConfirmationDialog />` from `PaletteDrawer.vue` → `TestView.vue`.
   - Wire `v-if="!store.isPaused"` + guards (`onMounted`, `handleVisibilityChange`, `handleKeyDown`, `isPaletteOpen` watcher) in `TestView.vue`.
   - Add Pause button & frozen timer pill styling in `HeaderBar.vue` (desktop + mobile).
   - Update `HomeView.vue` (recovery modal paused branch, `Save for Later` clears `isPaused`, updated `strictClock` copy).
   - Update `TabLockScreen.vue` (optional paused tag).
3. **Phase 3 — Optional Result & Export Telemetry** *(if approved)*
   - Plumb `pauseCount` / `totalPausedSec` through `quizHistory.ts`, `ResultView.vue`, `ResultReport.vue`, `exportAiReport.ts`, and `exportInteractiveHtml.ts`.
4. **Phase 4 — Unit & E2E Tests + Browser QA**
   - **Unit tests:** `useTimer.spec.ts` (pause/resume, overtime pause, race at `00:00:00`, visibility/focus ignored while paused, backward clock clamp), `useCbtEngine.spec.ts` (`startQuestionTimer` guard, `initializeTest` reset), `testSession.spec.ts` (persist/rehydrate/clear `isPaused`), `useSingleTabLock.spec.ts` (paused flush guard & takeover metadata), `exportAiReport.spec.ts` (if telemetry added), `i18nParity.spec.ts`.
   - **E2E tests (Desktop `1280×800` + Mobile `375×812`):**
     - Pause button **hidden** when `Strict exam clock` is ON; **visible** when OFF (incl. Overtime).
     - Pause unmounts question DOM (zero question text in DOM), preserves unsaved selection, freezes header timer & per-question `timeSpentSec`, ignores keyboard shortcuts.
     - Reload `/#/test` while paused stays on `Exam Paused` overlay.
     - Tab 2 takeover of paused Tab 1 lands directly on `/#/test` showing `Exam Paused` overlay (zero question flash).
     - `Save for Later` from overlay parks draft in `Recent Attempts` and resumes straight into active test.
     - `End Test` while paused → `Return to Test` stays paused.
     - Home recovery shows paused state and resumes cleanly.
     - Gujarati/Hindi layout & zero horizontal overflow at `375×812`.
   - **Final checks:** `npm run test:unit:coverage && npm run test:e2e:coverage && npm run type-check && npm run lint && npm run build`.

---

## 8. Decisions to Confirm Before Implementing

1. **Telemetry depth:** Keep only existing `wasPausedOrResumed` (`Timer paused / resumed`), or also add `pauseCount` + `totalPausedSec` (`Paused 2× (3m 15s)`) to Result page, standalone HTML, and AI `.md` export? *(Recommended: add `pauseCount` + `totalPausedSec` — minimal code, optional fields, much richer AI feedback.)*
2. **Button language (`Pause` / `Resume Test`):** Keep `Pause` / `Resume Test` in **English** across all locales (matching `End Test`, `Save & Next`, `Previous`, `Submit Test`), while translating the overlay heading/message (`Exam Paused`, helper text)? *(Recommended: yes, for consistency with existing CBT action buttons.)*
3. **Keyboard shortcut (`P`):** When optional keyboard shortcuts are enabled, should `P` toggle Pause / Resume? *(Recommended: yes — no conflict with existing keys, and still disabled by default.)*
4. **Overlay `End Test` button:** Include **`Save for Later`** and **`End Test`** inside `ExamPausedOverlay.vue` alongside **`Resume Test`**, or keep only **`Resume Test`** + **`Save for Later`**? *(Recommended: include all three — `Resume Test` primary, `Save for Later` secondary, `End Test` subtle ghost.)*
