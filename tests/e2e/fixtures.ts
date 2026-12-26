import fs from 'node:fs/promises'
import path from 'node:path'
import { test as base, expect, type Page } from '@playwright/test'

const RAW_DIR = path.resolve(import.meta.dirname, '../../coverage/e2e/.raw')
const COLLECT_COVERAGE = process.env.COLLECT_COVERAGE === '1'

let fileCounter = 0

async function saveEntries(entries: Awaited<ReturnType<Page['coverage']['stopJSCoverage']>>): Promise<void> {
  const filtered = entries
    .filter((e) => e.url.startsWith('http://localhost:4173/src/') && typeof e.source === 'string')
    .map((e) => ({
      url: e.url,
      source: e.source ?? '',
      functions: e.functions,
    }))
  if (filtered.length === 0) return
  fileCounter += 1
  const outPath = path.join(RAW_DIR, `cov-${process.pid}-${Date.now()}-${fileCounter}.json`)
  await fs.mkdir(RAW_DIR, { recursive: true })
  await fs.writeFile(outPath, JSON.stringify(filtered), 'utf-8')
}

export async function startPageCoverage(page: Page): Promise<void> {
  if (!COLLECT_COVERAGE) return
  await page.coverage.startJSCoverage({ resetOnNavigation: false })
}

export async function flushPageCoverage(page: Page): Promise<void> {
  if (!COLLECT_COVERAGE || page.isClosed()) return
  try {
    const entries = await page.coverage.stopJSCoverage()
    await saveEntries(entries)
  } catch {
    // Ignore if page closed mid-stop
  }
}

async function restartPageCoverage(page: Page): Promise<void> {
  if (!COLLECT_COVERAGE || page.isClosed()) return
  await flushPageCoverage(page)
  if (!page.isClosed()) {
    try {
      await page.coverage.startJSCoverage({ resetOnNavigation: false })
    } catch {
      // Ignore if page closed during navigation
    }
  }
}

export const test = base.extend({
  page: async ({ page }, use) => {
    if (COLLECT_COVERAGE) {
      await page.coverage.startJSCoverage({ resetOnNavigation: false })
      const origGoto = page.goto.bind(page)
      page.goto = (async (...args: Parameters<Page['goto']>) => {
        await restartPageCoverage(page)
        return origGoto(...args)
      }) as Page['goto']
      const origReload = page.reload.bind(page)
      page.reload = (async (...args: Parameters<Page['reload']>) => {
        await restartPageCoverage(page)
        return origReload(...args)
      }) as Page['reload']
    }
    await use(page)
    if (COLLECT_COVERAGE) {
      await flushPageCoverage(page)
    }
  },
})

export { expect }
