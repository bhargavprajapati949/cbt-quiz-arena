import type { ExportedResultPayload } from '@/types'
import { buildResultFileBaseName } from '@/lib/resultFilename'

const DATA_SCRIPT_PATTERN = /(<script\s+id=["']quiz-result-data["'][^>]*>)[\s\S]*?(<\/script>)/i
const HTML_TAG_PATTERN = /<html([^>]*)>/i
const TITLE_TAG_PATTERN = /<title>[\s\S]*?<\/title>/i

/**
 * Serializes JSON so it can be embedded safely inside an HTML <script> element.
 */
const serializeForInlineScript = (payload: ExportedResultPayload): string => {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

const escapeHtmlText = (value: string): string => {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Builds a self-contained interactive HTML file from the pre-built standalone
 * result template and triggers a browser download.
 */
export async function exportInteractiveHtml(
  payload: Omit<ExportedResultPayload, 'version' | 'exportedAt'>
): Promise<void> {
  const response = await fetch('./result-template.html', { cache: 'no-cache' })
  if (!response.ok) {
    throw new Error(`Failed to load result template (HTTP ${response.status}). Run "npm run build:template" first.`)
  }

  const templateHtml = await response.text()
  if (!DATA_SCRIPT_PATTERN.test(templateHtml)) {
    throw new Error('Result template is missing the embedded data placeholder.')
  }

  const now = new Date()
  const fullPayload: ExportedResultPayload = {
    version: 1,
    exportedAt: now.toISOString(),
    ...payload,
  }

  const safeJson = serializeForInlineScript(fullPayload)

  // Use a replacer function so `$` sequences in LaTeX formulas are never interpreted as regex backreferences.
  let outputHtml = templateHtml.replace(
    DATA_SCRIPT_PATTERN,
    (_match, openTag: string, closeTag: string) => `${openTag}${safeJson}${closeTag}`
  )

  const pageTitle = payload.config.title
    ? `${payload.config.title} — Saved Results`
    : 'CBT Quiz Arena — Saved Results'
  outputHtml = outputHtml.replace(
    TITLE_TAG_PATTERN,
    () => `<title>${escapeHtmlText(pageTitle)}</title>`
  )

  if (fullPayload.isDarkMode) {
    outputHtml = outputHtml.replace(HTML_TAG_PATTERN, (_match, attrs: string) => {
      if (/\bclass=["'][^"']*["']/i.test(attrs)) {
        return `<html${attrs.replace(/\bclass=(["'])([^"']*)\1/i, (_m, q: string, cls: string) =>
          cls.split(/\s+/).includes('dark') ? `class=${q}${cls}${q}` : `class=${q}${cls} dark${q}`
        )}>`
      }
      return `<html${attrs} class="dark">`
    })
  }

  const blob = new Blob([outputHtml], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = `${buildResultFileBaseName(payload.config.title, now)}.html`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  } finally {
    URL.revokeObjectURL(url)
  }
}
