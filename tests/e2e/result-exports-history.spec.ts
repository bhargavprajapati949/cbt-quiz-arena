import { expect, test } from './fixtures'
import { pathToFileURL } from 'node:url'
import {
  attachConsoleGuard,
  build200SvgQuiz,
  buildSampleQuiz,
  clickMarkForReviewAndNext,
  clickSaveAndNext,
  completeTestFromHeader,
  dismissInitialInstructions,
  expectNoHorizontalOverflow,
  readDownloadAsUtf8,
  readIndexedDbCounts,
  selectMcqOption,
  uploadQuizViaFile,
} from './helpers'

test.describe('Results, Exports & IndexedDB History (Suites 5, 6 & 7)', () => {
  test('computes KPIs, filters, Quick Grade flush, Retry Missed scaling, HTML offline isolation, and Markdown report', async ({ page, browser }, testInfo) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')

    const quiz = buildSampleQuiz({ title: 'Analytics Test', duration: 20 })
    await uploadQuizViaFile(page, quiz, 'analytics.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)

    // Q1: Correct (B) and Marked (+4)
    await selectMcqOption(page, 'B')
    await clickMarkForReviewAndNext(page)
    // Q2: Wrong (B) (-1)
    await selectMcqOption(page, 'B')
    await clickSaveAndNext(page)
    // Q3: Subjective answered (pending grading)
    await page.locator('#response-3').fill('Water evaporates, condenses into clouds, and precipitates.')
    await clickSaveAndNext(page)
    // Q4: Unattempted (0)
    await completeTestFromHeader(page)

    // Verify KPIs: +4 - 1 = 3.00 / 16
    await expect(page.getByText('Analytics Test - Result')).toBeVisible()
    await expect(page.getByText('3.00')).toBeVisible()
    await expect(page.getByText('/ 16')).toBeVisible()
    await expect(page.getByText('Topic-wise Accuracy Breakdown')).toBeVisible()
    await expectNoHorizontalOverflow(page, 'result page')

    // Multi-select & composable Marked filter
    await page.getByRole('button', { name: 'Marked for Review (1)' }).click()
    await expect(page.getByText('Q1', { exact: true })).toBeVisible()
    await expect(page.getByText('Q2', { exact: true })).toBeHidden()
    await page.getByRole('button', { name: 'Clear Filters' }).click()

    // Quick Grade subjective Q3 -> Partial 2.5 (total becomes 5.50 / 16), then flush immediately on exit
    await page.getByRole('button', { name: 'Incorrect (-1)' }).click()
    await expect(page.getByText('2.00')).toBeVisible()
    await page.getByRole('button', { name: 'Correct (+4)' }).click()
    await expect(page.getByText('7.00')).toBeVisible()
    await page.locator('#manual-3').fill('2.5')
    await expect(page.getByText('5.50')).toBeVisible()

    // Download Markdown text summary (.md) & verify contents
    await page.getByRole('button', { name: 'Export result options' }).click()
    const mdInfoBtn = page.getByRole('button', { name: /This text output \(\.md\) is structured/ })
    await mdInfoBtn.click()
    await expect(page.getByRole('tooltip').filter({ hasText: 'ChatGPT, Gemini, Claude' })).toBeVisible()
    const mdDownloadPromise = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /Download text summary/ }).click()
    const mdDownload = await mdDownloadPromise
    const mdPath = await mdDownload.path()
    expect(mdPath).toBeTruthy()
    const mdContent = await readDownloadAsUtf8(mdPath!)
    expect(mdContent).toContain('+4')
    expect(mdContent).toContain('-1')
    expect(mdContent).toContain('Analytics Test')
    expect(mdContent).not.toContain('Slowest Questions')
    expect(mdContent).not.toContain('Overtime')

    // Download Interactive HTML & open offline in isolated file:// context
    await page.getByRole('button', { name: 'Export result options' }).click()
    const htmlDownloadPromise = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /Download HTML/ }).click()
    const htmlDownload = await htmlDownloadPromise
    const htmlPath = testInfo.outputPath(htmlDownload.suggestedFilename())
    expect(htmlDownload.suggestedFilename()).toMatch(/\.html$/)
    await htmlDownload.saveAs(htmlPath)

    const offlineContext = await browser.newContext({ acceptDownloads: true })
    const offlinePage = await offlineContext.newPage()
    const offlineGuard = attachConsoleGuard(offlinePage)
    await offlinePage.addInitScript(() => {
      const tracker = { localWrites: 0, idbOpens: 0 }
      const origSet = Storage.prototype.setItem
      Storage.prototype.setItem = function (key: string, value: string) {
        tracker.localWrites += 1
        return origSet.call(this, key, value)
      }
      const origOpen = indexedDB.open.bind(indexedDB)
      indexedDB.open = function (...args: Parameters<typeof indexedDB.open>) {
        tracker.idbOpens += 1
        return origOpen(...args)
      }
      ;(window as unknown as { __storageTracker: typeof tracker }).__storageTracker = tracker
    })

    await offlinePage.goto(pathToFileURL(htmlPath).href)
    await expect(offlinePage.getByText('Analytics Test - Result')).toBeVisible()
    await expect(offlinePage.getByText('5.50')).toBeVisible()

    // Interactive filter & Quick Grade work offline + Save Updated HTML triggers re-export
    await offlinePage.getByRole('button', { name: 'Correct (+4)' }).click()
    await expect(offlinePage.getByText('7.00')).toBeVisible()
    await offlinePage.getByRole('button', { name: 'Export result options' }).click()
    const reexportPromise = offlinePage.waitForEvent('download')
    await offlinePage.getByRole('menuitem', { name: /Save Updated HTML/ }).click()
    const reexportDownload = await reexportPromise
    const reexportPath = await reexportDownload.path()
    expect(reexportPath).toBeTruthy()
    const reexportHtml = await readDownloadAsUtf8(reexportPath!)
    expect(reexportHtml).toContain('"manualScore":4')

    const tracker = await offlinePage.evaluate(
      () => (window as unknown as { __storageTracker: { localWrites: number; idbOpens: number } }).__storageTracker
    )
    expect(tracker.localWrites).toBe(0)
    expect(tracker.idbOpens).toBe(0)
    offlineGuard.assertClean()
    await offlineContext.close()

    // Live page: Retry Incorrect & Skipped (2 missed: Q2 wrong + Q4 skipped) scales duration: 20 * (2/4) = 10 min
    await page.getByRole('button', { name: 'Retry Incorrect & Skipped (2)' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(page.getByText(/10 minutes \(2 questions\)/)).toBeVisible()
    await expect(page.getByText(/\+4.*-1/)).toBeVisible()
    await dismissInitialInstructions(page)

    // Exit via Home -> verify debounced Partial grade (5.50) persisted cleanly to IndexedDB
    await page.goto('/')
    await page.getByRole('button', { name: 'Discard & Start New' }).click()
    await expect(page.getByText('5.50 / 16')).toBeVisible()
    await expect(page.getByText('+4 / -1')).toBeVisible()

    // Favorite & Clear Non-Favorites test: add a second completed attempt, star first, clear non-favs
    await uploadQuizViaFile(page, buildSampleQuiz({ title: 'Second Attempt', duration: 5 }), 'second.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await completeTestFromHeader(page)
    await page.getByRole('button', { name: 'Exit to Home' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Exit to Home' }).click()
    await expect(page).toHaveURL(/#\/$/)

    // Star Analytics Test
    await page.getByRole('button', { name: 'Favorite Analytics Test' }).click()
    await page.getByRole('button', { name: 'Clear History' }).click()
    await page.getByRole('button', { name: /Clear Non-Favorites \(1\)/ }).click()
    await expect(page.getByText('Analytics Test')).toBeVisible()
    await expect(page.getByText('Second Attempt')).toBeHidden()

    // Starred delete confirmation modal
    await page.getByRole('button', { name: 'Delete Analytics Test attempt' }).click()
    await expect(page.getByRole('heading', { name: 'Delete Starred Attempt?' })).toBeVisible()
    await page.getByRole('button', { name: 'Delete Attempt' }).click()
    await expect(page.getByText('Recent Attempts')).toBeHidden()

    const counts = await readIndexedDbCounts(page)
    expect(counts).toEqual({ attemptsMeta: 0, attemptsPayload: 0, draftsMeta: 0, draftsPayload: 0 })

    guard.assertClean()
  })

  test('persists a heavy 200-question SVG quiz in IndexedDB without quota errors', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')

    const heavyQuiz = build200SvgQuiz()
    await uploadQuizViaFile(page, heavyQuiz, 'heavy-200-svg.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await completeTestFromHeader(page)
    await expect(page.getByText('Heavy 200 SVG Quiz - Result')).toBeVisible()

    // Reload Home and verify fast hydration + exact IndexedDB store parity
    await page.goto('/')
    await expect(page.getByText('Heavy 200 SVG Quiz')).toBeVisible()
    await expect(page.getByText('200 Qs')).toBeVisible()

    const counts = await readIndexedDbCounts(page)
    expect(counts.attemptsMeta).toBe(1)
    expect(counts.attemptsPayload).toBe(1)

    // Re-open result cleanly from IndexedDB
    await page.getByRole('button', { name: 'View Result' }).click()
    await expect(page).toHaveURL(/#\/result/)
    await expect(page.getByText('Heavy 200 SVG Quiz - Result')).toBeVisible()

    guard.assertClean()
  })

  test('covers Copy for AI, Download PDF print title, Stay on Results, empty filter state, Delete All incl. Favorites, Retake Full Quiz, and localized offline HTML', async ({ page, browser, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const guard = attachConsoleGuard(page)
    await page.goto('/')

    await page.getByRole('button', { name: /Select language/ }).click()
    await page.getByRole('menuitemradio', { name: 'ગુજરાતી' }).click()

    await uploadQuizViaFile(page, buildSampleQuiz({ title: 'Gujarati Export Quiz', duration: 8 }), 'gu.json')
    await page.getByRole('button', { name: 'ટેસ્ટ શરૂ કરો' }).click()
    await dismissInitialInstructions(page)
    await selectMcqOption(page, 'B')
    await clickSaveAndNext(page)
    await completeTestFromHeader(page)

    // Copy for AI writes Markdown summary & displays Copied for AI!
    await page.getByRole('button', { name: /પરિણામ એક્સપોર્ટ/ }).click()
    await page.getByRole('menuitem', { name: /AI માટે કોપી કરો/ }).click()
    const copiedMd = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedMd).toContain('Gujarati Export Quiz')
    expect(copiedMd).toContain('# Quiz Performance Summary')

    // Download PDF calls window.print() with collision-resistant title and restores original title
    const titleDuringPrint = await page.evaluate(() => {
      let seen = ''
      window.print = () => {
        seen = document.title
        window.dispatchEvent(new Event('afterprint'))
      }
      ;(window as unknown as { __getPrintTitle: () => string }).__getPrintTitle = () => seen
      return document.title
    })
    await page.getByRole('button', { name: /પરિણામ એક્સપોર્ટ/ }).click()
    await page.getByRole('menuitem', { name: /PDF/ }).click()
    const printedTitle = await page.evaluate(() => (window as unknown as { __getPrintTitle: () => string }).__getPrintTitle())
    expect(printedTitle).toContain('Gujarati_Export_Quiz_test_result_')
    expect(await page.title()).toBe(titleDuringPrint)

    // Export standalone HTML in Gujarati and verify lang="gu" offline + zero writes
    await page.getByRole('button', { name: /પરિણામ એક્સપોર્ટ/ }).click()
    const guHtmlPromise = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /HTML/ }).click()
    const guHtmlDownload = await guHtmlPromise
    const guHtmlPath = testInfo.outputPath(guHtmlDownload.suggestedFilename())
    await guHtmlDownload.saveAs(guHtmlPath)

    const offlineCtx = await browser.newContext()
    const offlinePage = await offlineCtx.newPage()
    const offlineGuard = attachConsoleGuard(offlinePage)
    await offlinePage.addInitScript(() => {
      const tracker = { localWrites: 0, idbOpens: 0 }
      const origSet = Storage.prototype.setItem
      Storage.prototype.setItem = function (k: string, v: string) {
        tracker.localWrites += 1
        return origSet.call(this, k, v)
      }
      const origOpen = indexedDB.open.bind(indexedDB)
      indexedDB.open = function (...args: Parameters<typeof indexedDB.open>) {
        tracker.idbOpens += 1
        return origOpen(...args)
      }
      ;(window as unknown as { __tracker: typeof tracker }).__tracker = tracker
    })
    await offlinePage.goto(pathToFileURL(guHtmlPath).href)
    await expect(offlinePage.locator('html')).toHaveAttribute('lang', 'gu')
    await expect(offlinePage.getByText('Gujarati Export Quiz - પરિણામ')).toBeVisible()
    const tracker = await offlinePage.evaluate(() => (window as unknown as { __tracker: { localWrites: number; idbOpens: number } }).__tracker)
    expect(tracker).toEqual({ localWrites: 0, idbOpens: 0 })
    offlineGuard.assertClean()
    await offlineCtx.close()

    // Switch back to English for remaining live UI assertions
    await page.getByRole('button', { name: /ભાષા પસંદ કરો/ }).click()
    await page.getByRole('menuitemradio', { name: 'English' }).click()

    // Empty filter state: Incorrect (0) yields 0 matches -> Show All Questions restores list
    await page.getByRole('button', { name: 'Incorrect (0)' }).click()
    await expect(page.getByText('No questions match the selected filter(s).')).toBeVisible()
    await page.getByRole('button', { name: 'Show All Questions' }).click()
    await expect(page.getByText('Q1', { exact: true })).toBeVisible()

    // Exit dialog: Stay on Results keeps user on /#/result
    await page.getByRole('button', { name: 'Exit to Home' }).click()
    await page.getByRole('button', { name: 'Stay on Results' }).click()
    await expect(page).toHaveURL(/#\/result/)

    // Retake Full Quiz starts fresh session with full 4 questions
    await page.getByRole('button', { name: 'Retake Full Quiz' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await dismissInitialInstructions(page)
    await completeTestFromHeader(page)

    // Exit to Home -> Star one attempt -> Clear History -> Delete All (incl. Favorites)
    await page.getByRole('button', { name: 'Exit to Home' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Exit to Home' }).click()
    await page.getByRole('button', { name: 'Favorite Gujarati Export Quiz' }).first().click()
    await page.getByRole('button', { name: 'Clear History' }).click()
    await page.getByRole('button', { name: 'Delete All (incl. Favorites)' }).click()
    await expect(page.getByRole('heading', { name: 'Clear Recent Attempts?' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Recent Attempts', exact: true })).toBeHidden()

    guard.assertClean()
  })
})
