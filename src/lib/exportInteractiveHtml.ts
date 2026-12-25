import type { ExportedResultPayload } from '@/types'
import { buildResultFileBaseName } from '@/lib/resultFilename'
import { activeMessages, getLocaleMeta, tf } from '@/i18n'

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

const syncDarkClassOnHtmlTag = (html: string, isDarkMode: boolean): string => {
  return html.replace(HTML_TAG_PATTERN, (_match, attrs: string) => {
    const hasClass = /\bclass=(["'])([^"']*)\1/i.test(attrs)
    if (hasClass) {
      const updatedAttrs = attrs.replace(/\bclass=(["'])([^"']*)\1/i, (_m, q: string, cls: string) => {
        const tokens = cls.split(/\s+/).filter(Boolean).filter((t) => t !== 'dark')
        if (isDarkMode) tokens.push('dark')
        return tokens.length > 0 ? `class=${q}${tokens.join(' ')}${q}` : ''
      })
      return `<html${updatedAttrs}>`
    }
    return isDarkMode ? `<html${attrs} class="dark">` : `<html${attrs}>`
  })
}

const syncHtmlLangAndDir = (html: string, localeCode: ExportedResultPayload['locale']): string => {
  const meta = getLocaleMeta(localeCode ?? 'en')
  return html.replace(HTML_TAG_PATTERN, (_match, attrs: string) => {
    let updated = attrs
    if (/\blang=(["'])([^"']*)\1/i.test(updated)) {
      updated = updated.replace(/\blang=(["'])([^"']*)\1/i, (_m, q: string) => `lang=${q}${meta.code}${q}`)
    } else {
      updated = `${updated} lang="${meta.code}"`
    }
    if (/\bdir=(["'])([^"']*)\1/i.test(updated)) {
      updated = updated.replace(/\bdir=(["'])([^"']*)\1/i, (_m, q: string) => `dir=${q}${meta.dir}${q}`)
    }
    return `<html${updated}>`
  })
}

const triggerHtmlDownload = (outputHtml: string, title: string | undefined, now: Date): void => {
  const blob = new Blob([outputHtml], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = `${buildResultFileBaseName(title, now)}.html`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Injects an ExportedResultPayload cleanly into a standalone HTML template string.
 */
export function injectPayloadIntoTemplate(
  templateHtml: string,
  payload: Omit<ExportedResultPayload, 'version' | 'exportedAt'>,
  now: Date = new Date()
): string {
  if (!DATA_SCRIPT_PATTERN.test(templateHtml)) {
    throw new Error('Result template is missing the embedded data placeholder.')
  }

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
    ? tf(activeMessages.value.titles.savedResults, { title: payload.config.title })
    : activeMessages.value.titles.savedResultsDefault
  outputHtml = outputHtml.replace(
    TITLE_TAG_PATTERN,
    () => `<title>${escapeHtmlText(pageTitle)}</title>`
  )

  return syncHtmlLangAndDir(syncDarkClassOnHtmlTag(outputHtml, fullPayload.isDarkMode), fullPayload.locale)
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
  const now = new Date()
  const outputHtml = injectPayloadIntoTemplate(templateHtml, payload, now)
  triggerHtmlDownload(outputHtml, payload.config.title, now)
}

/**
 * Re-exports an updated standalone HTML file directly from the pristine pre-mount HTML
 * captured before Vue mounted, preserving updated manual grades offline.
 */
export function exportStandaloneUpdatedHtml(
  pristineHtml: string,
  payload: Omit<ExportedResultPayload, 'version' | 'exportedAt'>
): void {
  const now = new Date()
  const outputHtml = injectPayloadIntoTemplate(pristineHtml, payload, now)
  triggerHtmlDownload(outputHtml, payload.config.title, now)
}
