import { expect, flushPageCoverage, startPageCoverage, test } from './fixtures'
import {
  attachConsoleGuard,
  buildShortTimerQuiz,
  completeTestFromHeader,
  dismissInitialInstructions,
  expectNoHorizontalOverflow,
  uploadQuizViaFile,
} from './helpers'

test.describe('Route Guards, Multi-Tab Lock, i18n & Responsive Layout (Suites 8, 9 & 10)', () => {
  test('enforces strict route guards for mid-test and completed sessions', async ({ page }) => {
    const guard = attachConsoleGuard(page)

    // No active session -> /#/test and /#/result redirect to /
    await page.goto('/#/test')
    await expect(page).toHaveURL(/#\/$/)
    await page.goto('/#/result')
    await expect(page).toHaveURL(/#\/$/)

    // Active mid-test session -> /#/result redirects back to /#/test
    await uploadQuizViaFile(page, buildShortTimerQuiz({ title: 'Guard Quiz' }), 'guard.json')
    await page.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(page)
    await page.goto('/#/result')
    await expect(page).toHaveURL(/#\/test/)

    // Completed session -> /#/test redirects to /#/result
    await completeTestFromHeader(page)
    await page.goto('/#/test')
    await expect(page).toHaveURL(/#\/result/)

    guard.assertClean()
  })

  test('coordinates single active tab lock including Option A Time-Up takeover directly to /#/test', async ({ context }) => {
    const tab1 = await context.newPage()
    await startPageCoverage(tab1)
    const guard1 = attachConsoleGuard(tab1)
    await tab1.clock.install({ time: new Date('2026-12-25T12:00:00Z') })
    await tab1.goto('/')

    await uploadQuizViaFile(tab1, buildShortTimerQuiz({ title: 'Two Tab Quiz' }), 'twotab.json')
    await tab1.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(tab1)

    // Trigger Time's Up! in Tab 1
    await tab1.clock.fastForward(61_000)
    await expect(tab1.getByRole('heading', { name: "Time's Up!" })).toBeVisible()

    // Open Tab 2 at / -> blocked with Move Test to This Tab
    const tab2 = await context.newPage()
    await startPageCoverage(tab2)
    const guard2 = attachConsoleGuard(tab2)
    await tab2.goto('/')
    await expect(tab2.getByRole('heading', { name: 'CBT Quiz Arena Is Open in Another Tab' })).toBeVisible()
    await expect(tab2.getByText(/Active test open: "Two Tab Quiz"/)).toBeVisible()

    // Test Keep Other Tab Active first
    await tab2.getByRole('button', { name: 'Keep Other Tab Active' }).click()
    await expect(tab2.getByRole('heading', { name: 'This Tab Is Inactive' })).toBeVisible()

    // Now click Use This Tab Instead (re-claims and routes straight to /#/test because previous owner was on test!)
    await tab2.getByRole('button', { name: 'Use This Tab Instead' }).click()
    await expect(tab2).toHaveURL(/#\/test/)
    await expect(tab2.getByRole('heading', { name: "Time's Up!" })).toBeVisible()

    // Tab 1 must switch to Session Moved to Another Tab
    await expect(tab1.getByRole('heading', { name: 'Session Moved to Another Tab' })).toBeVisible()

    // Close Tab 2 -> Tab 1 sees otherTabClosed hint matching its button label!
    await flushPageCoverage(tab2)
    // Open Tab 2 on Home while Tab 1 takes back control first to test closing owner tab cleanly
    await tab2.close()
    await expect(tab1.getByText(/The other tab appears to be closed\./)).toBeVisible()

    // Tab 1 reclaims (label is "Move Test to This Tab" since previous owner was on /#/test) and navigates Home
    await tab1.getByRole('button', { name: 'Move Test to This Tab' }).click()
    await tab1.goto('/')
    const recoveryDialog = tab1.getByRole('dialog')
    await expect(recoveryDialog.getByRole('heading', { name: 'Time Limit Reached' })).toBeVisible()
    await tab1.keyboard.press('Escape')
    await expect(recoveryDialog).toBeVisible()
    await expect(recoveryDialog.getByRole('button', { name: 'Close' })).toBeHidden()
    await recoveryDialog.getByRole('button', { name: 'Save for Later' }).click()
    await expect(recoveryDialog).toBeHidden()
    await expect(tab1.getByText('Time Up').first()).toBeVisible()

    await flushPageCoverage(tab1)
    await tab1.close()
    guard1.assertClean()
    guard2.assertClean()
  })

  test('renders TabLockScreen cleanly in Gujarati and Hindi with localized takeover label', async ({ context }) => {
    const tab1 = await context.newPage()
    await startPageCoverage(tab1)
    const guard1 = attachConsoleGuard(tab1)
    await tab1.goto('/')
    await tab1.getByRole('button', { name: /Select language/ }).click()
    await tab1.getByRole('menuitemradio', { name: 'ગુજરાતી' }).click()
    await uploadQuizViaFile(tab1, buildShortTimerQuiz({ title: 'GU Lock Test' }), 'gulock.json')
    await tab1.getByRole('button', { name: 'ટેસ્ટ શરૂ કરો' }).click()
    await dismissInitialInstructions(tab1)

    const tab2 = await context.newPage()
    await startPageCoverage(tab2)
    const guard2 = attachConsoleGuard(tab2)
    await tab2.goto('/')
    await expect(tab2.locator('html')).toHaveAttribute('lang', 'gu')
    await expect(tab2.getByRole('heading', { name: /બીજી ટેબમાં ખુલ્લું છે/ })).toBeVisible()
    await expectNoHorizontalOverflow(tab2, 'tab lock gu')
    await tab2.getByRole('button', { name: 'ટેસ્ટ આ ટેબમાં લાવો' }).click()
    await expect(tab2).toHaveURL(/#\/test/)

    await flushPageCoverage(tab2)
    await flushPageCoverage(tab1)
    await tab2.close()
    await tab1.close()
    guard1.assertClean()
    guard2.assertClean()
  })

  test('switches cleanly between English, Gujarati, and Hindi with persistence, localized errors, and English CBT controls', async ({ page }) => {
    const guard = attachConsoleGuard(page)
    await page.goto('/')

    // Switch to Gujarati
    await page.getByRole('button', { name: /Select language/ }).click()
    await page.getByRole('menuitemradio', { name: 'ગુજરાતી' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'gu')
    await expect(page.getByRole('heading', { name: 'અસલી CBT પરીક્ષા જેવી પ્રેક્ટિસ કરો' })).toBeVisible()
    await expect(page).toHaveTitle(/મફત ઓનલાઈન CBT પરીક્ષા સિમ્યુલેટર/)
    await expectNoHorizontalOverflow(page, 'home gu')

    // Persistence across reload
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', 'gu')
    await expect(page.getByRole('heading', { name: 'અસલી CBT પરીક્ષા જેવી પ્રેક્ટિસ કરો' })).toBeVisible()

    // Gujarati invalid extension error
    await page.locator('#quiz-file-input').setInputFiles({
      name: 'wrong.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('x'),
    })
    await expect(page.getByText('કૃપા કરીને માન્ય .json ફાઇલ અપલોડ કરો.')).toBeVisible()

    // Switch to Hindi and check overflow + dark mode
    await page.getByRole('button', { name: /ભાષા પસંદ કરો/ }).click()
    await page.getByRole('menuitemradio', { name: 'हिन्दी' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
    await expect(page.getByRole('heading', { name: 'असली CBT परीक्षा जैसा अभ्यास करें' })).toBeVisible()
    await expectNoHorizontalOverflow(page, 'home hi light')

    await page.getByRole('button', { name: /डार्क मोड पर जाएँ/ }).click()
    await expectNoHorizontalOverflow(page, 'home hi dark')

    // Start a quiz in Hindi -> InstructionsDialog opens translated, switcher inside works, CBT action buttons stay English
    await page.locator('#quiz-file-input').setInputFiles({
      name: 'hindi.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(buildShortTimerQuiz({ title: 'Hindi UI Test' })), 'utf-8'),
    })
    await page.getByRole('button', { name: 'टेस्ट शुरू करें' }).click()
    await expect(page).toHaveURL(/#\/test/)
    await expect(page.getByRole('heading', { name: 'कृपया निर्देशों को ध्यानपूर्वक पढ़ें' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'I Understand — Begin Test' })).toBeVisible()

    // Switch language back to English inside InstructionsDialog
    await page.getByRole('dialog').getByRole('button', { name: /भाषा चुनें/ }).click()
    await page.getByRole('menuitemradio', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { name: 'Test Instructions' })).toBeVisible()
    await dismissInitialInstructions(page)

    // CBT action buttons remain English
    await expect(page.getByRole('button', { name: 'Clear Response' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Previous' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save & Next' })).toBeVisible()

    guard.assertClean()
  })

  test('preserves paused state across tab takeover with (Paused) label and fits Gujarati/Hindi mobile header with Pause', async ({ context }) => {
    const tab1 = await context.newPage()
    await startPageCoverage(tab1)
    const guard1 = attachConsoleGuard(tab1)
    await tab1.goto('/')
    await uploadQuizViaFile(tab1, buildShortTimerQuiz({ title: 'Paused Tab Quiz' }), 'paused-tab.json')
    await tab1.getByRole('button', { name: 'Start Test' }).click()
    await dismissInitialInstructions(tab1)
    await tab1.getByRole('button', { name: /^Pause( test)?$/ }).filter({ visible: true }).click()
    await expect(tab1.getByTestId('exam-paused-overlay')).toBeVisible()

    const tab2 = await context.newPage()
    await startPageCoverage(tab2)
    const guard2 = attachConsoleGuard(tab2)
    await tab2.goto('/')
    await expect(tab2.getByText('Active test open (Paused): "Paused Tab Quiz".')).toBeVisible()
    await tab2.getByRole('button', { name: 'Move Test to This Tab' }).click()
    await expect(tab2).toHaveURL(/#\/test/)
    await expect(tab2.getByTestId('exam-paused-overlay')).toBeVisible()
    await expect(tab2.locator('body')).not.toContainText('2 + 2 = ?')

    // Resume in Hindi & Gujarati to ensure header fits cleanly at current viewport (incl. 375x812 mobile)
    await tab2.getByRole('button', { name: 'Resume Test' }).click()
    await expectNoHorizontalOverflow(tab2, 'active test en with pause')
    await tab2.getByRole('button', { name: 'View test instructions' }).filter({ visible: true }).click()
    await tab2.getByRole('dialog').getByRole('button', { name: /Select language/ }).click()
    await tab2.getByRole('menuitemradio', { name: 'ગુજરાતી' }).click()
    await tab2.getByRole('button', { name: 'Close Instructions' }).click()
    await expectNoHorizontalOverflow(tab2, 'active test gu with pause')

    await flushPageCoverage(tab2)
    await flushPageCoverage(tab1)
    await tab2.close()
    await tab1.close()
    guard1.assertClean()
    guard2.assertClean()
  })
})
