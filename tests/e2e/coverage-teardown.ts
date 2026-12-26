import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { convert } from 'ast-v8-to-istanbul'
import libCoverage from 'istanbul-lib-coverage'
import libReport from 'istanbul-lib-report'
import reports from 'istanbul-reports'
import { parseAst } from 'vite'

interface RawCoverageEntry {
  url: string
  source: string
  functions: Array<{
    functionName: string
    ranges: Array<{ startOffset: number; endOffset: number; count: number }>
    isBlockCoverage: boolean
  }>
}

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const COVERAGE_DIR = path.resolve(ROOT_DIR, 'coverage/e2e')
const RAW_DIR = path.resolve(COVERAGE_DIR, '.raw')
const INLINE_SOURCEMAP_RE = /\/\/#\s*sourceMappingURL=data:application\/json(?:;charset=[^;,]+)?;base64,([A-Za-z0-9+/=]+)\s*$/

function extractInlineSourceMap(code: string): (Record<string, unknown> & { version: number; sources?: string[] }) | null {
  const match = INLINE_SOURCEMAP_RE.exec(code)
  if (!match) return null
  try {
    const decoded = Buffer.from(match[1], 'base64').toString('utf-8')
    const parsed = JSON.parse(decoded) as Record<string, unknown> & { version: number; sources?: string[] }
    if (!parsed || typeof parsed.version !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function normalizeSourcePath(urlStr: string, rawSource?: string): string {
  if (rawSource && path.isAbsolute(rawSource)) return rawSource
  if (rawSource && rawSource.startsWith('src/')) return path.resolve(ROOT_DIR, rawSource)
  try {
    const pathname = new URL(urlStr).pathname
    const clean = pathname.startsWith('/') ? pathname.slice(1) : pathname
    if (clean.startsWith('src/')) return path.resolve(ROOT_DIR, clean)
  } catch {
    // fall through
  }
  return path.resolve(ROOT_DIR, rawSource ?? urlStr)
}

export default async function globalTeardown(): Promise<void> {
  if (process.env.COLLECT_COVERAGE !== '1') return

  let files: string[] = []
  try {
    files = (await fs.readdir(RAW_DIR)).filter((f) => f.endsWith('.json'))
  } catch {
    return
  }
  if (files.length === 0) return

  const coverageMap = libCoverage.createCoverageMap({})
  let loggedError = false
  let convertedCount = 0

  for (const file of files) {
    const content = await fs.readFile(path.join(RAW_DIR, file), 'utf-8')
    const entries = JSON.parse(content) as RawCoverageEntry[]

    for (const entry of entries) {
      if (!entry.source || !entry.url.includes('/src/')) continue
      // Skip virtual stylesheet/asset modules served by Vite
      if (entry.url.includes('?vue&type=style') || entry.url.endsWith('.css')) continue
      if (entry.url.includes('/src/components/ui/')) continue
      if (entry.url.includes('/src/i18n/types.ts')) continue

      try {
        const absPath = normalizeSourcePath(entry.url)
        const sourceMap = extractInlineSourceMap(entry.source)
        if (sourceMap && Array.isArray(sourceMap.sources)) {
          sourceMap.sources = sourceMap.sources.map((s) =>
            pathToFileURL(normalizeSourcePath(entry.url, s.split('?')[0])).href
          )
        }
        const strippedCode = entry.source.replace(INLINE_SOURCEMAP_RE, '')
        const ast = parseAst(strippedCode)
        const istanbulData = await convert({
          code: strippedCode,
          sourceMap: sourceMap ?? undefined,
          coverage: {
            url: pathToFileURL(absPath).href,
            functions: entry.functions,
          },
          ast,
        })

        // Keep only project src/ files (exclude ui boilerplate & node_modules)
        const filtered: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(istanbulData)) {
          const normalizedKey = key.replace(/\\/g, '/')
          if (
            normalizedKey.includes('/src/') &&
            !normalizedKey.includes('/src/components/ui/') &&
            !normalizedKey.includes('/src/types/') &&
            !normalizedKey.includes('/node_modules/')
          ) {
            filtered[key] = value
          }
        }
        if (Object.keys(filtered).length > 0) {
          convertedCount += 1
          coverageMap.merge(filtered as libCoverage.CoverageMapData)
        }
      } catch (err) {
        if (!loggedError) {
          loggedError = true
          console.warn('[e2e-coverage] convert failed for', entry.url, err)
        }
      }
    }
  }
  console.log(`[e2e-coverage] Processed ${files.length} raw files, merged ${convertedCount} module snapshots.`)

  await fs.rm(RAW_DIR, { recursive: true, force: true })

  const context = libReport.createContext({
    dir: COVERAGE_DIR,
    defaultSummarizer: 'nested',
    coverageMap,
  })

  reports.create('text', { maxCols: 120 }).execute(context)
  reports.create('text-summary').execute(context)
  reports.create('html').execute(context)
  reports.create('lcovonly').execute(context)
  reports.create('json-summary').execute(context)
}
