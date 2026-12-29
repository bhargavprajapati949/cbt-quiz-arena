import { expect, test } from './fixtures'
import {
  DEMO_QUIZ_URL,
  attachConsoleGuard,
  buildSampleQuiz,
  dismissInitialInstructions,
  expectNoHorizontalOverflow,
  readDownloadAsUtf8,
  uploadQuizViaFile,
} from './helpers'

test.describe('Home Import & Test Configuration (Suites 1 & 2)', () => {
  test('imports quiz via File Upload, rejects invalid extension & syntax, and allows clearing', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Practice Like a Real CBT Exam' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'home initial')

    // Invalid extension
    await page.locator('#quiz-file-input').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not json'),
    })
    await expect(page.getByText('Please upload a valid .json file.')).toBeVisible()

    // Valid .json file with bad syntax
    await page.locator('#quiz-file-input').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('```json\n{"questions": []}\n```'),
    })
    await expect(page.getByText(/Invalid JSON syntax/)).toBeVisible()
    await expect(page.getByText(/Remove any markdown code fences/)).toBeVisible()

    // Valid quiz upload
    const quiz = buildSampleQuiz()
    await uploadQuizViaFile(page, quiz, 'my-quiz.json')
    await expect(page.locator('#test-name')).toHaveValue('Regression Suite Quiz')
    await expect(page.locator('#duration')).toHaveValue('2')
    await expect(page.locator('#marks-per-question')).toHaveValue('4')
    await expect(page.locator('#negative-marks')).toHaveValue('1')
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeEnabled()

    // Clear loaded quiz
    await page.getByRole('button', { name: 'Clear loaded quiz' }).click()
    await expect(page.getByText('Loaded "my-quiz.json"')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeDisabled()

    guard.assertClean()
  })

  test('imports quiz via From Link, converts GitHub blob URL, supports ?test= auto-load, and surfaces HTTP errors', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    const remoteQuiz = buildSampleQuiz({ title: 'Remote Link Quiz', duration: 15 })

    await page.route('https://raw.githubusercontent.com/org/repo/main/sample.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(remoteQuiz),
      })
    )
    await page.route('https://example.com/missing.json', (route) =>
      route.fulfill({
        status: 404,
        statusText: 'Not Found',
        contentType: 'text/plain',
        body: 'Not Found',
      })
    )

    await page.goto('/')
    await page.getByRole('tab', { name: 'From Link' }).click()

    // Invalid URL validation
    const urlInput = page.locator('#quiz-link-input')
    await urlInput.fill('ftp://invalid.example.com/quiz.json')
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.getByText(/Invalid URL/)).toBeVisible()
    await page.getByRole('button', { name: 'Dismiss error' }).click()

    // GitHub blob URL auto-conversion
    await urlInput.fill('https://github.com/org/repo/blob/main/sample.json')
    await expect(page.getByText(/GitHub page link detected/)).toBeVisible()
    await expect(page.getByText(/#\/\?test=https%3A%2F%2Fraw\.githubusercontent\.com/)).toBeVisible()
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.getByText('Loaded "sample.json"')).toBeVisible()
    await expect(page.locator('#test-name')).toHaveValue('Remote Link Quiz')

    // HTTP 404 error handling
    await urlInput.fill('https://example.com/missing.json')
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.getByText(/HTTP 404/)).toBeVisible()

    // Direct ?test= query param auto-loads on fresh navigation
    await page.goto('/#/?test=' + encodeURIComponent('https://raw.githubusercontent.com/org/repo/main/sample.json'))
    await expect(page.getByText('Loaded "sample.json"')).toBeVisible()
    await expect(page.locator('#test-name')).toHaveValue('Remote Link Quiz')

    guard.assertClean([/status of 404/i])
  })

  test('smart Load/Refresh button and banner refresh icon bypass cache without polluting share link', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    const v1 = buildSampleQuiz({ title: 'Cached Quiz V1', duration: 10 })
    const v2 = buildSampleQuiz({
      title: 'Updated Quiz V2',
      duration: 15,
      questions: [
        ...v1.questions,
        { id: 5, topic: 'Bonus', question: 'Extra question?', options: { A: 'Yes', B: 'No' }, answer: 'A' },
      ],
    })

    const seenUrls: string[] = []
    let version = 1
    await page.route('https://api.npoint.io/test-quiz-cache*', (route) => {
      seenUrls.push(route.request().url())
      const payload = version === 1 ? v1 : v2
      route.fulfill({
        status: 200,
        headers: {
          'cache-control': 'max-age=3600, public',
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
    })

    await page.route('https://signed.example.com/quiz.json*', (route) => {
      const reqUrl = route.request().url()
      if (reqUrl.includes('_t=')) {
        route.fulfill({ status: 403, statusText: 'Forbidden', body: 'Extra param rejected' })
        return
      }
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(v2),
      })
    })

    await page.goto('/')
    await page.getByRole('tab', { name: 'From Link' }).click()

    const urlInput = page.locator('#quiz-link-input')
    await urlInput.fill('https://api.npoint.io/test-quiz-cache')
    await expect(page.getByRole('button', { name: 'Load Quiz' })).toBeVisible()
    await page.getByRole('button', { name: 'Load Quiz' }).click()

    // Initial load succeeded -> button swaps to Refresh, banner shows Fetched at + subtle Refresh icon
    await expect(page.locator('#test-name')).toHaveValue('Cached Quiz V1')
    await expect(page.getByText('4 questions')).toBeVisible()
    await expect(page.getByText(/Fetched at /)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Load Quiz' })).toBeHidden()
    expect(seenUrls[0]).toBe('https://api.npoint.io/test-quiz-cache')

    // Update remote JSON to v2 (same URL) and click smart Refresh -> busts CDN cache via ?_t=
    version = 2
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.locator('#test-name')).toHaveValue('Updated Quiz V2')
    await expect(page.getByText('5 questions')).toBeVisible()
    expect(seenUrls[1]).toMatch(/^https:\/\/api\.npoint\.io\/test-quiz-cache\?_t=\d+$/)

    // Shareable link stays completely clean (no _t=)
    await expect(page.getByText('#/?test=https%3A%2F%2Fapi.npoint.io%2Ftest-quiz-cache')).toBeVisible()
    expect(await page.getByText(/_t=/).count()).toBe(0)

    // Banner Refresh icon also works from another tab (Upload File)
    await page.getByRole('tab', { name: 'Upload File' }).click()
    await page.getByRole('button', { name: 'Refresh latest version from link' }).click()
    await expect(page.getByText('5 questions')).toBeVisible()
    expect(seenUrls).toHaveLength(3)
    expect(seenUrls[2]).toMatch(/^https:\/\/api\.npoint\.io\/test-quiz-cache\?_t=\d+$/)
    await expectNoHorizontalOverflow(page, 'home link refresh banner')

    // Signed URL rejecting _t with 403 falls back seamlessly on Refresh
    await page.getByRole('tab', { name: 'From Link' }).click()
    await urlInput.fill('https://signed.example.com/quiz.json?sig=abc')
    await expect(page.getByRole('button', { name: 'Load Quiz' })).toBeVisible()
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.locator('#test-name')).toHaveValue('Updated Quiz V2')
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.locator('#test-name')).toHaveValue('Updated Quiz V2')
    await expect(page.getByText(/HTTP 403/)).toBeHidden()

    guard.assertClean([/status of 403/i])
  })

  test('validates Paste JSON syntax, code fences, schema rules, and loads automatically', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')
    await page.getByRole('tab', { name: 'Paste JSON' }).click()

    const textarea = page.locator('#quiz-json-textarea')

    // Markdown fence error
    await textarea.fill('```json\n{}\n```')
    await expect(page.getByText(/Remove any markdown code fences/)).toBeVisible()

    // Invalid schema (empty questions)
    await textarea.fill('{"questions": []}')
    await expect(page.getByText(/contains no questions/)).toBeVisible()

    // Invalid negativeMarks (> marksPerQuestion)
    await textarea.fill(
      JSON.stringify({
        title: 'Bad Weights',
        duration: 5,
        marksPerQuestion: 1,
        negativeMarks: 2,
        questions: [{ id: 1, question: 'Q?', options: { A: '1', B: '2' }, answer: 'A' }],
      })
    )
    await expect(page.getByText(/Invalid "negativeMarks"/)).toBeVisible()

    // Valid raw JSON loads automatically
    const quiz = buildSampleQuiz({ title: 'Pasted Quiz Title', duration: 10 })
    await textarea.fill(JSON.stringify(quiz))
    await expect(page.getByText('Loaded "Pasted JSON"')).toBeVisible()
    await expect(page.locator('#test-name')).toHaveValue('Pasted Quiz Title')
    await expect(page.locator('#duration')).toHaveValue('10')

    // Clearing textarea clears the active pasted quiz
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(page.getByText('Loaded "Pasted JSON"')).toBeHidden()

    guard.assertClean()
  })

  test('Load Demo Quiz resets custom weights and handles configuration validation without fieldset lockout', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    const demoQuiz = buildSampleQuiz({
      title: 'Demo Showcase Quiz',
      duration: 20,
      marksPerQuestion: undefined,
      negativeMarks: undefined,
    })

    await page.route(DEMO_QUIZ_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(demoQuiz),
      })
    )

    await page.goto('/')

    // Load custom +4 / -1 quiz first
    await uploadQuizViaFile(page, buildSampleQuiz(), 'custom.json')
    await expect(page.locator('#marks-per-question')).toHaveValue('4')
    await expect(page.locator('#negative-marks')).toHaveValue('1')

    // Load Demo Quiz resets weights to default 1 / 0.25
    await page.getByRole('button', { name: 'Load Demo Quiz' }).click()
    await expect(page.locator('#test-name')).toHaveValue('Demo Showcase Quiz')
    await expect(page.locator('#marks-per-question')).toHaveValue('1')
    await expect(page.locator('#negative-marks')).toHaveValue('0.25')

    // Setting marksPerQuestion = 0 disables Start Test WITHOUT locking inputs!
    const marksInput = page.locator('#marks-per-question')
    const negativeInput = page.locator('#negative-marks')
    await marksInput.fill('0')
    await expect(page.getByText('Enter a number greater than 0.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeDisabled()
    await expect(marksInput).toBeEnabled()
    await expect(negativeInput).toBeEnabled()

    // Fix marksPerQuestion to 0.5 -> negativeMarks > marksPerQuestion triggers validation
    await marksInput.fill('0.5')
    await negativeInput.fill('1')
    await expect(page.getByText(/Cannot exceed marks per question \(0\.5\)/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeDisabled()

    // Unchecking Enable Negative Marking disables input while preserving value and clearing its error
    const negToggle = page.locator('#enable-negative-marking')
    await negToggle.uncheck()
    await expect(negativeInput).toBeDisabled()
    await expect(negativeInput).toHaveValue('1')
    await expect(page.getByText(/Cannot exceed marks per question/)).toBeHidden()
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeEnabled()

    // Re-checking re-enables and restores error
    await negToggle.check()
    await expect(negativeInput).toBeEnabled()
    await expect(page.getByText(/Cannot exceed marks per question/)).toBeVisible()
    await negativeInput.fill('0.25')
    await expect(page.getByRole('button', { name: 'Start Test' })).toBeEnabled()

    // Pinned info tooltips for Strict exam clock & Advanced Settings
    const strictInfoBtn = page.getByRole('button', { name: /When off \(default — Flexible Practice\)/ })
    await strictInfoBtn.click()
    await expect(page.getByRole('tooltip').filter({ hasText: 'Flexible Practice' })).toBeVisible()
    await strictInfoBtn.click()

    await page.getByRole('button', { name: /Advanced Settings/ }).click()
    const shuffleOptCheckbox = page.getByLabel(/Shuffle MCQ options/)
    const shortcutsCheckbox = page.getByLabel(/Enable keyboard shortcuts/)
    const shuffleQCheckbox = page.getByLabel(/Shuffle question order/)
    await shortcutsCheckbox.check()
    await shuffleQCheckbox.check()
    await shuffleOptCheckbox.check()
    await expect(page.getByText('3 customized')).toBeVisible()

    // Start test with customized settings & verify Instructions shows shortcuts
    await page.getByRole('button', { name: 'Start Test' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(page.getByText('Keyboard Shortcuts (Enabled)')).toBeVisible()
    await dismissInitialInstructions(page)

    // Exercise keyboard shortcuts directly (ignoring when typing inside textarea)
    await page.keyboard.press('?')
    await expect(page.getByRole('heading', { name: 'Test Instructions' })).toBeVisible()
    await page.getByRole('button', { name: 'Close Instructions' }).click()
    await page.keyboard.press('b')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Q2', { exact: true })).toBeVisible()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByText('Q1', { exact: true })).toBeVisible()
    await page.keyboard.press('c')
    await page.keyboard.press('m')
    await expect(page.getByText('Q2', { exact: true })).toBeVisible()

    guard.assertClean()
  })

  test('covers drag-and-drop upload, Download Demo JSON, Copy Prompt, Copy Share Link, network/invalid-JSON errors, allowOtherOption off, and FAQ', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const guard = attachConsoleGuard(page)
    const demoQuiz = buildSampleQuiz({ title: 'Demo JSON Download' })

    await page.route(DEMO_QUIZ_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(demoQuiz),
      })
    )
    await page.route('https://example.com/cors-fail.json', (route) => route.abort('failed'))
    await page.route('https://example.com/not-json.json', (route) =>
      route.fulfill({ status: 200, contentType: 'text/plain', body: 'not valid json!' })
    )

    await page.goto('/')

    // FAQ accordion expands cleanly
    const faqSummary = page.locator('details summary').first()
    await faqSummary.click()
    await expect(page.locator('details').first()).toHaveAttribute('open', '')

    // Copy Prompt writes universal prompt to clipboard
    await page.getByRole('button', { name: 'Copy Prompt' }).click()
    await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
    const copiedPrompt = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiedPrompt).toContain('Return the quiz in valid raw JSON format ONLY')

    // Download Demo JSON saves demo-quiz.json
    const demoDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download Demo JSON' }).click()
    const demoDownload = await demoDownloadPromise
    expect(demoDownload.suggestedFilename()).toBe('demo-quiz.json')
    const demoPath = await demoDownload.path()
    expect(await readDownloadAsUtf8(demoPath!)).toContain('Demo JSON Download')

    // Drag-and-drop upload
    await page.evaluate((payload) => {
      const dropZone = document.querySelector('#panel-file .border-dashed') as HTMLElement
      const dt = new DataTransfer()
      dt.items.add(new File([payload], 'dropped.json', { type: 'application/json' }))
      dropZone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      dropZone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    }, JSON.stringify(demoQuiz))
    await expect(page.getByText('Loaded "dropped.json"')).toBeVisible()

    // From Link: Copy Share Link + network abort + non-JSON response
    await page.getByRole('tab', { name: 'From Link' }).click()
    const urlInput = page.locator('#quiz-link-input')
    await urlInput.fill('https://example.com/cors-fail.json')
    await page.getByRole('button', { name: 'Copy Share Link' }).click()
    const shareUrl = await page.evaluate(() => navigator.clipboard.readText())
    expect(shareUrl).toContain('#/?test=https%3A%2F%2Fexample.com%2Fcors-fail.json')
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.getByText(/Network error/)).toBeVisible()

    await urlInput.fill('https://example.com/not-json.json')
    await page.getByRole('button', { name: 'Load Quiz' }).click()
    await expect(page.getByText(/valid JSON/)).toBeVisible()

    // Disable allowOtherOption -> "Other (Write Answer)" must NOT appear in test
    await page.getByRole('button', { name: /Advanced Settings/ }).click()
    await page.getByLabel(/Allow custom "Other" answer/).uncheck()
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await expect(page.getByRole('radio', { name: 'Other (Write custom answer)' })).toBeHidden()

    guard.assertClean([/ERR_FAILED/i, /Failed to load resource/i])
  })
})
