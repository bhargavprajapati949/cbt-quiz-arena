import { expect, test } from './fixtures'
import {
  attachConsoleGuard,
  buildSampleQuiz,
  buildShortTimerQuiz,
  clickMarkForReviewAndNext,
  clickPaletteQuestion,
  clickSaveAndNext,
  completeTestFromHeader,
  dismissInitialInstructions,
  expectNoHorizontalOverflow,
  openSubmitDialog,
  readDownloadAsUtf8,
  selectMcqOption,
  uploadQuizViaFile,
} from './helpers'

test.describe('CBT Test Engine & Timer / Overtime (Suites 3 & 4)', () => {
  test('supports Instructions modal, CBT actions, unsaved discard, font/theme toggles, SVG/KaTeX/Gujarati, and blank subjective', async ({ page }, testInfo) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')

    const quiz = buildSampleQuiz({ duration: 1 })
    await uploadQuizViaFile(page, quiz, 'engine.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await expect(page).toHaveURL(/#\/test/)

    // Singular "1 minute" in initial instructions
    await expect(page.getByText(/Total duration of this test is 1 minute \(4 questions\)\./)).toBeVisible()
    await dismissInitialInstructions(page)

    // Re-open instructions via header button and close
    await page.getByRole('button', { name: 'View test instructions' }).filter({ visible: true }).click()
    await expect(page.getByRole('heading', { name: 'Test Instructions' })).toBeVisible()
    await page.getByRole('button', { name: 'Close Instructions' }).click()

    // Gujarati, KaTeX, SVG checks
    await expect(page.getByText('ગુજરાતી પરીક્ષણ પ્રશ્ન')).toBeVisible()
    await expect(page.locator('.katex').first()).toBeVisible()
    await expectNoHorizontalOverflow(page, 'test Q1')

    // Select B on Q1, click Mark for Review & Next -> saves & marks Q1, moves to Q2
    await selectMcqOption(page, 'B')
    await clickMarkForReviewAndNext(page)
    await expect(page.locator('svg').filter({ hasText: '4 cm' }).first()).toBeVisible()
    await expectNoHorizontalOverflow(page, 'test Q2 SVG')

    // Unsaved selection discard on Q2: select A then jump via Palette back to Q2 later
    await selectMcqOption(page, 'A')
    await clickPaletteQuestion(page, testInfo, 1)
    // Q1 must still have B selected because Mark for Review & Next saved it
    await expect(page.getByRole('radio', { name: /^B\./ })).toBeChecked()

    // Jump back to Q2 -> unsaved selection A MUST be discarded
    await clickPaletteQuestion(page, testInfo, 2)
    await expect(page.getByRole('radio', { name: /^A\./ })).not.toBeChecked()

    // Mark Q2 without selecting -> Marked (no answer)
    await clickMarkForReviewAndNext(page)
    // Now on Q3 (subjective). Leave blank and Save & Next -> Unattempted (0 marks)
    await expect(page.getByText('Write your answer below:')).toBeVisible()
    await clickSaveAndNext(page)

    // Now on Q4. Test Previous -> back to Q3, then Save & Next -> Q4
    await page.getByRole('button', { name: 'Previous' }).click()
    await expect(page.getByText('Write your answer below:')).toBeVisible()
    await clickSaveAndNext(page)

    // On Q4 select OTHER but leave empty text, test Clear Response, then select OTHER empty again
    await selectMcqOption(page, 'A')
    await page.getByRole('button', { name: 'Clear Response' }).click()
    await expect(page.getByRole('radio', { name: /^A\./ })).not.toBeChecked()
    await page.getByRole('radio', { name: 'Other (Write custom answer)' }).click()
    await expect(page.getByText('Enter your custom answer:')).toBeVisible()
    // Save & Preview Submit on last question opens Submit Test? dialog
    await clickSaveAndNext(page)
    await expect(page.getByRole('heading', { name: 'Submit Test?' })).toBeVisible()
    await page.getByRole('button', { name: 'Return to Test' }).click()

    // Toggle dark mode & font size cleanly
    await page.getByRole('button', { name: /Switch to dark mode/ }).filter({ visible: true }).click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    if (testInfo.project.name === 'desktop') {
      await page.getByRole('button', { name: 'Font size large' }).click()
      await expect(page.getByRole('button', { name: 'Font size large' })).toHaveAttribute('aria-pressed', 'true')
    } else {
      await page.getByRole('button', { name: /Change font size/ }).click()
    }
    await expectNoHorizontalOverflow(page, 'test dark mode')

    // Submit and verify scoring: Q1 (+4), Q2 unmarked? (0), Q3 blank subj (0), Q4 empty OTHER (0)
    await completeTestFromHeader(page)
    await expect(page.getByText('4.00')).toBeVisible()
    await expect(page.getByText('/ 16')).toBeVisible()
    // Q3 blank subjective and Q4 empty OTHER are Unattempted (not Pending Grading!)
    await expect(page.getByText('Unattempted (3)')).toBeVisible()

    guard.assertClean()
  })

  test('Flexible mode pauses across reload, prompts Time Up without stacking over Submit dialog, supports Overtime & Save for Later', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
    await page.goto('/')

    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Flexible Timer Quiz' }), 'flex.json')
    // Strict exam clock defaults to OFF
    await expect(page.locator('#strict-exam-clock')).not.toBeChecked()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)

    // Advance 20 seconds -> ~00:00:40 left (capture exact MM:SS so slow CI wall-clock time never flakes)
    await page.clock.fastForward(20_000)
    const timerDisplay = page.getByText(/^00:00:(3\d|40)$/).filter({ visible: true })
    await expect(timerDisplay).toBeVisible()

    // Select & save Q1
    await selectMcqOption(page, 'B')
    await clickSaveAndNext(page)

    // Capture exact remaining time right before "closing" the tab, wait 5 minutes offline, and reopen Home
    const beforeCloseFull = (await timerDisplay.textContent())?.trim() ?? ''
    const beforeCloseSec = Number(beforeCloseFull.split(':')[2])
    await page.goto('about:blank')
    await page.clock.fastForward(300_000)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'In-Progress Session Detected' })).toBeVisible()
    const recoveryText = (await page.getByText(/Time remaining: 00:\d{2}/).textContent()) ?? ''
    const recoveredMatch = /00:(\d{2})/.exec(recoveryText)
    expect(recoveredMatch, `Expected recovery time in "${recoveryText}"`).not.toBeNull()
    const recoveredSec = Number(recoveredMatch![1])
    // Must stay paused across the 300s gap (allowing only 0–3s for the coverage flush during goto)
    expect(beforeCloseSec - recoveredSec).toBeGreaterThanOrEqual(0)
    expect(beforeCloseSec - recoveredSec).toBeLessThanOrEqual(3)
    await expect(page.getByText('Timer paused when tab closed.')).toBeVisible()

    // Resume Test -> still has the exact recovered seconds left (not minus 300s!)
    await page.getByRole('button', { name: 'Resume Test' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(
      page.getByText(new RegExp(`^00:00:(${String(recoveredSec).padStart(2, '0')}|${String(Math.max(0, recoveredSec - 1)).padStart(2, '0')})$`)).filter({ visible: true })
    ).toBeVisible()

    // Open Submit Test? BEFORE hitting 00:00:00 -> Time's Up! must NOT stack on top
    await openSubmitDialog(page)
    await page.clock.fastForward(45_000)
    await expect(page.getByRole('heading', { name: 'Submit Test?' })).toBeVisible()
    await expect(page.getByRole('heading', { name: "Time's Up!" })).toBeHidden()

    // Returning from Submit Test? opens Time's Up!
    await page.getByRole('button', { name: 'Return to Test' }).click()
    await expect(page.getByRole('heading', { name: "Time's Up!" })).toBeVisible()

    // Choose Continue in Overtime -> +00:00:XX pill & banner
    await page.getByRole('button', { name: 'Continue in Overtime' }).click()
    await expect(page.getByText('Overtime mode')).toBeVisible()
    await page.clock.fastForward(25_000)
    const overtimeDisplay = page.getByText(/^\+00:00:(2[5-9]|3\d)$/).filter({ visible: true })
    await expect(overtimeDisplay).toBeVisible()
    const beforeOtSec = Number(((await overtimeDisplay.textContent()) ?? '').split(':')[2])

    // Reload Home while in overtime -> Resume Later saves draft -> Resume Overtime keeps exact overtime
    await page.goto('/')
    const otRecoveryText = (await page.getByText(/Overtime: \+00:\d{2}/).textContent()) ?? ''
    const recoveredOtMatch = /\+00:(\d{2})/.exec(otRecoveryText)
    expect(recoveredOtMatch, `Expected overtime in "${otRecoveryText}"`).not.toBeNull()
    const recoveredOtSec = Number(recoveredOtMatch![1])
    expect(recoveredOtSec - beforeOtSec).toBeGreaterThanOrEqual(0)
    expect(recoveredOtSec - beforeOtSec).toBeLessThanOrEqual(3)

    await page.getByRole('button', { name: 'Resume Later' }).click()
    await expect(page.getByText('Overtime').first()).toBeVisible()
    await page.getByRole('button', { name: 'Resume Overtime' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(
      page.getByText(new RegExp(`^\\+00:00:(${String(recoveredOtSec).padStart(2, '0')}|${String(recoveredOtSec + 1).padStart(2, '0')}|${String(recoveredOtSec + 2).padStart(2, '0')})$`)).filter({ visible: true })
    ).toBeVisible()

    // Submit and verify overtime pill on Result page
    await completeTestFromHeader(page)
    await expect(page.getByText(/^\s*\+(?:2[5-9]|[34]\d)s overtime\s*$/).first()).toBeVisible()

    guard.assertClean()
  })

  test('Strict exam clock keeps running while closed and auto-submits at expiry without overtime', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
    await page.goto('/')

    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Strict Timer Quiz' }), 'strict.json')
    await page.locator('#strict-exam-clock').check()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)

    await selectMcqOption(page, 'B')
    await clickSaveAndNext(page)

    // Advance clock past the 1-minute duration -> auto-submits straight to /#/result
    await page.clock.fastForward(62_000)
    await expect(page).toHaveURL(/#\/result/)
    await expect(page.getByText('Strict Timer Quiz - Result')).toBeVisible()
    await expect(page.getByText(/\+\d+s overtime/)).toBeHidden()

    guard.assertClean()
  })

  test('Strict exam clock shows expired recovery dialog when reopening Home after deadline passes', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
    await page.goto('/')

    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Expired Strict Quiz' }), 'expired.json')
    await page.locator('#strict-exam-clock').check()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)

    // Navigate away and advance past deadline
    await page.goto('/')
    await page.clock.fastForward(90_000)
    await expect(page.getByRole('heading', { name: 'Test Time Expired' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue in Overtime' })).toBeHidden()
    await page.getByRole('button', { name: 'Submit & View Result' }).click()
    await expect(page).toHaveURL(/#\/result/)
    await expect(page.getByText('Expired Strict Quiz - Result')).toBeVisible()

    guard.assertClean()
  })

  test('covers Recent Attempts draft lifecycle: Discard Draft confirm, Time Up Submit/Overtime actions, Strict draft expiry, and active-session stash', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
    await page.goto('/')

    // 1) Flexible draft with 1 answered question -> Save for Later -> Discard Draft confirm (Cancel keeps, Discard removes)
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Discardable Draft' }), 'd1.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await selectMcqOption(page, 'B')
    await clickSaveAndNext(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Resume Later' }).click()
    await expect(page.getByText('Discardable Draft')).toBeVisible()
    await page.getByRole('button', { name: 'Discard Discardable Draft draft' }).click()
    await expect(page.getByRole('heading', { name: 'Discard In-Progress Test?' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Discardable Draft')).toBeVisible()
    await page.getByRole('button', { name: 'Discard Discardable Draft draft' }).click()
    await page.getByRole('button', { name: 'Discard Draft' }).click()
    await expect(page.getByRole('heading', { name: 'Discard In-Progress Test?' })).toBeHidden()
    await expect(page.getByText('Discardable Draft', { exact: true })).toBeHidden()

    // 2) Flexible draft reaching Time Up -> Save for Later -> click Overtime directly from Recent Attempts
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'TimeUp Draft' }), 'd2.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await page.clock.fastForward(61_000)
    await expect(page.getByRole('heading', { name: "Time's Up!" })).toBeVisible()
    await page.goto('/')
    await page.getByRole('button', { name: 'Save for Later' }).click()
    await expect(page.getByText('Time Up').first()).toBeVisible()
    await page.getByRole('button', { name: 'Overtime', exact: true }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(page.getByRole('heading', { name: "Time's Up!" })).toBeVisible()
    await page.getByRole('button', { name: 'Continue in Overtime' }).click()
    await page.clock.fastForward(10_000)
    await completeTestFromHeader(page)

    // 3) Strict draft saved via Resume Later -> expires while parked -> badge turns Time Expired -> Submit & View Result
    await page.goto('/')
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Strict Parked Draft' }), 'd3.json')
    await page.locator('#strict-exam-clock').check()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Resume Later' }).click()
    await expect(page.getByText('Strict Parked Draft')).toBeVisible()
    await page.clock.fastForward(75_000)
    await expect(page.getByText('Time Expired')).toBeVisible()
    await page.getByRole('button', { name: 'Submit & View Result' }).click()
    await expect(page).toHaveURL(/#\/result/)
    await expect(page.getByText('Strict Parked Draft - Result')).toBeVisible()

    // 4) Zero-answered draft discards immediately without confirmation modal
    await page.goto('/')
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Empty Draft' }), 'd4.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await page.goto('/')
    await page.getByRole('button', { name: 'Resume Later' }).click()
    await page.getByRole('button', { name: 'Discard Empty Draft draft' }).click()
    await expect(page.getByRole('heading', { name: 'Discard In-Progress Test?' })).toBeHidden()
    await expect(page.getByText('Empty Draft')).toBeHidden()

    guard.assertClean()
  })

  test('supports explicit Pause & Resume in Flexible mode (incl. Overtime, reload, Save for Later, End Test, P shortcut) and hides Pause in Strict mode', async ({ page }, testInfo) => {
    const guard = attachConsoleGuard(page)
    await page.clock.install({ time: new Date('2026-12-25T10:00:00Z') })
    await page.goto('/')

    // 1) Strict mode: Pause button hidden and P shortcut ignored
    await uploadQuizViaFile(page, buildSampleQuiz({ title: 'Strict No Pause', duration: 5 }), 'strict-nopause.json')
    await page.locator('#strict-exam-clock').check()
    await page.getByText('Advanced Settings').click()
    await page.getByLabel('Enable keyboard shortcuts').check()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    const pauseBtn = page.getByRole('button', { name: /^Pause( test)?$/ }).filter({ visible: true })
    await expect(pauseBtn).toHaveCount(0)
    await page.keyboard.press('p')
    await expect(page.getByTestId('exam-paused-overlay')).toBeHidden()

    // 2) Flexible mode with keyboard shortcuts enabled
    await page.goto('/')
    await page.getByRole('button', { name: 'Discard & Start New' }).click()
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Pause Resume Quiz' }), 'pause-resume.json')
    await page.locator('#strict-exam-clock').uncheck()
    await page.getByText('Advanced Settings').click()
    await page.getByLabel('Enable keyboard shortcuts').check()
    await page.getByRole('button', { name: 'Start Test' }).click()

    // Hidden before dismissing initial Instructions modal
    await expect(pauseBtn).toHaveCount(0)
    await dismissInitialInstructions(page)

    // Visible in Flexible mode; check header fits cleanly on mobile/desktop
    await expect(pauseBtn).toBeVisible()
    await expectNoHorizontalOverflow(page, 'test active with pause button')

    // Select unsaved option A on Q1, run 10s, then click Pause
    await selectMcqOption(page, 'A')
    await page.clock.fastForward(10_000)
    await pauseBtn.click()

    // Overlay visible, question text completely unmounted from DOM
    const overlay = page.getByTestId('exam-paused-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay.getByRole('heading', { name: 'Exam Paused' })).toBeVisible()
    await expect(page.locator('body')).not.toContainText('2 + 2 = ?')
    await expectNoHorizontalOverflow(page, 'exam paused overlay')

    // Header timer shows frozen aria label; Pause/Font/Instructions/End Test hidden; Dark Mode works
    await expect(page.getByLabel('Timer paused').filter({ visible: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'View test instructions' }).filter({ visible: true })).toHaveCount(0)
    const darkToggle = page.getByRole('button', { name: /Switch to dark mode/ }).filter({ visible: true })
    await darkToggle.click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    await page.getByRole('button', { name: /Switch to light mode/ }).filter({ visible: true }).click()

    // Capture frozen remaining seconds
    const pausedTimeText = (await overlay.getByText(/Time remaining: 00:\d{2}/).textContent()) ?? ''
    const pausedSecMatch = /00:(\d{2})/.exec(pausedTimeText)
    expect(pausedSecMatch).not.toBeNull()
    const frozenSec = Number(pausedSecMatch![1])

    // While paused: advance clock 30s, press B / Enter / m / c -> stays frozen and overlay visible
    await page.clock.fastForward(30_000)
    await page.keyboard.press('b')
    await page.keyboard.press('Enter')
    await page.keyboard.press('m')
    await page.keyboard.press('c')
    await expect(overlay.getByText(`Time remaining: 00:${String(frozenSec).padStart(2, '0')}`)).toBeVisible()

    // Reload /#/test while paused -> stays on Exam Paused overlay with zero question flash
    await page.reload()
    await expect(overlay).toBeVisible()
    await expect(page.locator('body')).not.toContainText('2 + 2 = ?')
    await expect(overlay.getByText(`Time remaining: 00:${String(frozenSec).padStart(2, '0')}`)).toBeVisible()

    // End Test inside overlay -> Submit Test? -> Return to Test stays paused
    await overlay.getByRole('button', { name: 'End Test' }).click()
    await expect(page.getByRole('heading', { name: 'Submit Test?' })).toBeVisible()
    await page.getByRole('button', { name: 'Return to Test' }).click()
    await expect(overlay).toBeVisible()

    // Toggle resume via keyboard P -> unsaved option A is STILL selected
    await page.keyboard.press('p')
    await expect(overlay).toBeHidden()
    await expect(page.getByRole('radio', { name: /^A\./ })).toBeChecked()

    // Home recovery modal recognizes manual pause
    await page.keyboard.press('p')
    await expect(overlay).toBeVisible()
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Test Paused' })).toBeVisible()
    await expect(page.getByText('Timer paused by you.')).toBeVisible()
    await page.getByRole('button', { name: 'Resume Test' }).click()
    await expect(overlay).toBeHidden()

    // Save for Later from overlay parks draft with isPaused: false -> Resume enters active question directly
    await pauseBtn.click()
    await overlay.getByRole('button', { name: 'Save for Later' }).click()
    await expect(page).toHaveURL(/#\/$/)
    await expect(page.getByText('Paused').first()).toBeVisible()
    await page.getByRole('button', { name: 'Resume', exact: true }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(overlay).toBeHidden()

    // Pause during Overtime
    await page.clock.fastForward(60_000)
    await expect(page.getByRole('heading', { name: "Time's Up!" })).toBeVisible()
    await expect(pauseBtn).toHaveCount(0)
    await page.getByRole('button', { name: 'Continue in Overtime' }).click()
    await page.clock.fastForward(15_000)
    await pauseBtn.click()
    await expect(overlay.getByText(/Overtime: \+00:(1[5-9]|2\d)/)).toBeVisible()
    await page.clock.fastForward(25_000)
    await overlay.getByRole('button', { name: 'Resume in Overtime' }).click()
    await expect(overlay).toBeHidden()

    // Submit & verify Result pill + AI Markdown export include pause telemetry
    await completeTestFromHeader(page)
    await expect(page.getByText(/Paused \d+×/)).toBeVisible()
    await page.getByRole('button', { name: 'Export result options' }).click()
    const mdPromise = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /Download text summary/ }).click()
    const mdDownload = await mdPromise
    const mdPath = await mdDownload.path()
    expect(mdPath).toBeTruthy()
    const mdText = await readDownloadAsUtf8(mdPath!)
    expect(mdText).toMatch(/- \*\*Timer Note:\*\* Paused \d+×/)

    // Keep unused warning quiet in case lint cares about testInfo
    expect(testInfo.project.name).toBeTruthy()
    guard.assertClean()
  })
})
