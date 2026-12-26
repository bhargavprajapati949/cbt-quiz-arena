import { expect, type Page, type TestInfo } from '@playwright/test'
import type { QuizConfig } from '@/types'

export const DEMO_QUIZ_URL =
  'https://raw.githubusercontent.com/bhargavprajapati949/cbt-quiz-arena/refs/heads/main/quiz.json'

export function buildSampleQuiz(overrides: Partial<QuizConfig> = {}): QuizConfig {
  return {
    title: 'Regression Suite Quiz',
    duration: 2,
    marksPerQuestion: 4,
    negativeMarks: 1,
    questions: [
      {
        id: 1,
        topic: 'Algebra',
        question: 'Solve for $x$: $2x + 3 = 7$.\n\nગુજરાતી પરીક્ષણ પ્રશ્ન',
        options: {
          A: '$x = 1$',
          B: '$x = 2$',
          C: '$x = 3$',
          D: '$x = 4$',
        },
        answer: 'B',
        explanation: 'Subtract 3 to get $2x = 4$, then divide by 2: $x = 2$.',
      },
      {
        id: 2,
        topic: 'Geometry',
        question:
          "Identify the triangle below:\n\n<svg viewBox='0 0 120 80' width='120' height='80'><polygon points='15,65 105,65 15,15' fill='none' stroke='#1e293b' stroke-width='2'/><text x='50' y='77' font-size='10' fill='#1e293b'>4 cm</text></svg>",
        options: {
          A: "<svg viewBox='0 0 80 36' width='80' height='36'><rect x='2' y='2' width='76' height='32' rx='4' fill='none' stroke='#1e293b' stroke-width='1.5'/><text x='14' y='22' font-size='11' fill='#1e293b'>Right</text></svg>",
          B: "<svg viewBox='0 0 80 36' width='80' height='36'><rect x='2' y='2' width='76' height='32' rx='4' fill='none' stroke='#1e293b' stroke-width='1.5'/><text x='14' y='22' font-size='11' fill='#1e293b'>Obtuse</text></svg>",
          C: 'Equilateral',
          D: 'None',
        },
        answer: 'A',
        explanation: 'It contains a $90^\\circ$ angle.',
      },
      {
        id: 3,
        topic: 'Writing',
        question: 'Briefly explain the **water cycle**.',
        options: {},
        answer: '',
        explanation: 'Evaporation, condensation, precipitation, and collection.',
      },
      {
        id: 4,
        topic: 'Algebra',
        question: 'What is $3 \\times 3$?',
        options: {
          A: '6',
          B: '8',
          C: '9',
          D: '12',
        },
        answer: 'C',
      },
    ],
    ...overrides,
  }
}

export function buildShortTimerQuiz(overrides: Partial<QuizConfig> = {}): QuizConfig {
  return {
    title: 'Short Timer Quiz',
    duration: 1,
    questions: [
      {
        id: 1,
        topic: 'Basics',
        question: 'What is $1 + 1$?',
        options: { A: '1', B: '2', C: '3', D: '4' },
        answer: 'B',
      },
      {
        id: 2,
        topic: 'Basics',
        question: 'What is $2 + 2$?',
        options: { A: '2', B: '3', C: '4', D: '5' },
        answer: 'C',
      },
    ],
    ...overrides,
  }
}

export function build200SvgQuiz(): QuizConfig {
  const questions = Array.from({ length: 200 }, (_, idx) => {
    const id = idx + 1
    const svg = `<svg viewBox='0 0 120 60' width='120' height='60'><rect x='2' y='2' width='116' height='56' rx='6' fill='none' stroke='#1e293b' stroke-width='2'/><circle cx='30' cy='30' r='16' fill='#3b82f6' fill-opacity='0.2' stroke='#2563eb'/><text x='56' y='34' font-size='12' fill='#1e293b'>Diagram #${id}</text></svg>`
    return {
      id,
      topic: id % 2 === 0 ? 'Even Diagrams' : 'Odd Diagrams',
      question: `Visual question ${id} with inline SVG:\n\n${svg}`,
      options: {
        A: `<svg viewBox='0 0 80 32' width='80' height='32'><text x='6' y='20' font-size='11' fill='#1e293b'>Opt A-${id}</text></svg>`,
        B: `<svg viewBox='0 0 80 32' width='80' height='32'><text x='6' y='20' font-size='11' fill='#1e293b'>Opt B-${id}</text></svg>`,
        C: `Text C-${id}`,
        D: `Text D-${id}`,
      },
      answer: 'A',
    }
  })

  return {
    title: 'Heavy 200 SVG Quiz',
    duration: 180,
    questions,
  }
}

export interface ConsoleGuard {
  assertClean: (allowedConsoleErrors?: RegExp[]) => void
}

export function attachConsoleGuard(page: Page): ConsoleGuard {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []

  page.on('pageerror', (err) => {
    pageErrors.push(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
    }
  })

  return {
    assertClean(allowedConsoleErrors: RegExp[] = []) {
      const unexpectedConsoleErrors = consoleErrors.filter(
        (text) => !allowedConsoleErrors.some((pattern) => pattern.test(text))
      )
      expect(pageErrors, `Unexpected page errors:\n${pageErrors.join('\n')}`).toEqual([])
      expect(
        unexpectedConsoleErrors,
        `Unexpected console errors:\n${unexpectedConsoleErrors.join('\n')}`
      ).toEqual([])
    },
  }
}

export async function expectNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth + 1)
}

export async function uploadQuizViaFile(
  page: Page,
  quiz: QuizConfig,
  filename = 'quiz.json'
): Promise<void> {
  await page.locator('#quiz-file-input').setInputFiles({
    name: filename,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(quiz, null, 2), 'utf-8'),
  })
  const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await expect(page.getByText(new RegExp(`"${escaped}"`))).toBeVisible()
}

export async function dismissInitialInstructions(page: Page): Promise<void> {
  const beginBtn = page.getByRole('button', { name: 'I Understand — Begin Test' })
  await expect(beginBtn).toBeVisible()
  await beginBtn.click()
  await expect(beginBtn).toBeHidden()
}

export async function clickSaveAndNext(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Save & Next|Save & Preview Submit|^Submit$/ }).click()
}

export async function clickMarkForReviewAndNext(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Mark for Review & Next|Mark & Next|Mark for Review|^Mark$/ }).click()
}

export async function clickPaletteQuestion(
  page: Page,
  testInfo: TestInfo,
  questionNumber: number
): Promise<void> {
  const isMobile = testInfo.project.name === 'mobile'
  if (isMobile) {
    await page.getByRole('button', { name: 'Open Question Palette' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    await sheet
      .getByRole('button', { name: new RegExp(`^Question ${questionNumber}:`) })
      .click()
    await expect(sheet).toBeHidden()
  } else {
    await page
      .getByRole('complementary', { name: 'Question Palette' })
      .getByRole('button', { name: new RegExp(`^Question ${questionNumber}:`) })
      .click()
  }
}

export async function openSubmitDialog(page: Page): Promise<void> {
  const endTestBtn = page.getByRole('button', { name: 'End Test' }).filter({ visible: true })
  await endTestBtn.click()
  await expect(
    page.getByRole('heading', { name: /Submit Test\?|ટેસ્ટ સબમિટ કરવો છે\?|टेस्ट सबमिट करें\?/ })
  ).toBeVisible()
}

export async function completeTestFromHeader(page: Page): Promise<void> {
  await openSubmitDialog(page)
  await page.getByRole('button', { name: 'Final Submit' }).click()
  await expect(page).toHaveURL(/#\/result/)
}

export async function selectMcqOption(page: Page, optionKey: string): Promise<void> {
  await page.getByRole('radio', { name: new RegExp(`^${optionKey}\\.`) }).click()
}

export async function readDownloadAsUtf8(downloadPath: string): Promise<string> {
  const fs = await import('node:fs/promises')
  return fs.readFile(downloadPath, 'utf-8')
}

export async function readIndexedDbCounts(page: Page): Promise<{
  attemptsMeta: number
  attemptsPayload: number
  draftsMeta: number
  draftsPayload: number
}> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('cbt-quiz-arena', 1)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const countStore = (name: string) =>
      new Promise<number>((resolve, reject) => {
        const tx = db.transaction(name, 'readonly')
        const req = tx.objectStore(name).count()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    try {
      const [attemptsMeta, attemptsPayload, draftsMeta, draftsPayload] = await Promise.all([
        countStore('attemptsMeta'),
        countStore('attemptsPayload'),
        countStore('draftsMeta'),
        countStore('draftsPayload'),
      ])
      return { attemptsMeta, attemptsPayload, draftsMeta, draftsPayload }
    } finally {
      db.close()
    }
  })
}
