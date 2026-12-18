import MarkdownIt from 'markdown-it'
import katex from 'katex'
import DOMPurify, { type Config } from 'dompurify'

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
})

const SVG_BLOCK_PATTERN = /<svg\b[^>]*>[\s\S]*?<\/svg>/gi

const SANITIZE_CONFIG = {
  USE_PROFILES: {
    html: true,
    svg: true,
    svgFilters: true,
    mathMl: true,
  },
  FORBID_TAGS: [
    'script',
    'style',
    'iframe',
    'object',
    'embed',
    'foreignObject',
    'animate',
    'animateMotion',
    'animateTransform',
    'set',
  ],
  FORBID_ATTR: [
    'onerror',
    'onload',
    'onclick',
    'onmouseover',
    'onfocus',
    'onblur',
  ],
} satisfies Config

const renderKatex = (text: string): string => {
  // Render display math: $$...$$
  let result = text.replace(/\$\$([\s\S]*?)\$\$/g, (_match, math: string) => {
    try {
      return katex.renderToString(math.trim(), { displayMode: true, throwOnError: false })
    } catch {
      return '<span class="text-red-500">[Math Error]</span>'
    }
  })

  // Render inline math: $...$
  result = result.replace(/\$([^$\n]+?)\$/g, (_match, math: string) => {
    try {
      return katex.renderToString(math.trim(), { displayMode: false, throwOnError: false })
    } catch {
      return '<span class="text-red-500">[Math Error]</span>'
    }
  })

  return result
}

const renderWithProtectedSvg = (text: string, inline: boolean): string => {
  const svgBlocks: string[] = []

  // Protect raw <svg> blocks from KaTeX `$` parsing and markdown-it indentation/line rules.
  const withoutSvg = text.replace(SVG_BLOCK_PATTERN, (svgMatch) => {
    const index = svgBlocks.length
    svgBlocks.push(svgMatch)
    return `QUIZSVGPLACEHOLDER${index}END`
  })

  const withKatex = renderKatex(withoutSvg)
  const rendered = inline ? md.renderInline(withKatex) : md.render(withKatex)

  const restored = rendered.replace(/QUIZSVGPLACEHOLDER(\d+)END/g, (_match, idxStr: string) => {
    const svg = svgBlocks[Number(idxStr)] ?? ''
    return `<span class="quiz-diagram">${svg}</span>`
  })

  return DOMPurify.sanitize(restored, SANITIZE_CONFIG)
}

/**
 * Renders block question text supporting Markdown, LaTeX math, inline SVGs, and images safely.
 */
export function renderRichText(text: string): string {
  return renderWithProtectedSvg(text, false)
}

/**
 * Renders inline option text supporting Markdown, LaTeX math, inline SVGs, and images safely.
 */
export function renderRichInline(text: string): string {
  return renderWithProtectedSvg(text, true)
}

/**
 * Detects whether a question or option string contains visual media (<svg> or image).
 */
export function hasVisualContent(text: string): boolean {
  return /<svg[\s>]|<img[\s>]|!\[[^\]]*\]\([^)]+\)/i.test(text)
}

/**
 * Detects whether any MCQ option contains visual media so options can use a grid layout.
 */
export function hasVisualOptions(options: Record<string, string>): boolean {
  return Object.values(options).some((value) => hasVisualContent(value))
}
