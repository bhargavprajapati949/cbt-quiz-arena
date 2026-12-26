// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import katex from 'katex'
import {
  hasVisualContent,
  hasVisualOptions,
  renderRichInline,
  renderRichText,
} from '@/lib/renderRichContent'

describe('renderRichContent', () => {
  it('renders Markdown, inline/display KaTeX math, and preserves safe inline SVG', () => {
    const html = renderRichText(
      "Solve **x**: $$x^2 = 4$$ and inline $a + b$ and literal QUIZSVGPLACEHOLDER99END.\n\n<svg viewBox='0 0 40 20' width='40' height='20'><text x='2' y='14'>$5</text></svg>"
    )
    expect(html).toContain('<strong>x</strong>')
    expect(html).toContain('katex-display')
    expect(html).toContain('katex')
    expect(html).toContain('class="quiz-diagram"')
    expect(html).toContain('<svg')
    expect(html).toContain('$5')
  })

  it('renders inline options without wrapping paragraph tags', () => {
    const html = renderRichInline('Value is *two* ($2$)')
    expect(html).toContain('<em>two</em>')
    expect(html).not.toContain('<p>')
  })

  it('sanitizes dangerous tags and event handler attributes via DOMPurify', () => {
    const dirty =
      '<script>alert(1)</script><style>body{display:none}</style><img src="x" onerror="alert(2)"><svg onclick="alert(3)"><foreignObject>bad</foreignObject></svg>'
    const clean = renderRichText(dirty)
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('<style')
    expect(clean).not.toContain('onerror')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('foreignObject')
  })

  it('falls back gracefully when KaTeX throws an error', () => {
    const spy = vi.spyOn(katex, 'renderToString').mockImplementation(() => {
      throw new Error('KaTeX crash')
    })
    try {
      const html = renderRichText('$$x$$ and $y$')
      expect(html.match(/\[Math Error\]/g)).toHaveLength(2)
    } finally {
      spy.mockRestore()
    }
  })

  it('detects visual content in strings and option maps', () => {
    expect(hasVisualContent('Plain text')).toBe(false)
    expect(hasVisualContent('<svg viewBox="0 0 10 10"></svg>')).toBe(true)
    expect(hasVisualContent('<img src="a.png">')).toBe(true)
    expect(hasVisualContent('![alt](img.png)')).toBe(true)

    expect(hasVisualOptions({ A: '1', B: '2' })).toBe(false)
    expect(hasVisualOptions({ A: '1', B: '<svg></svg>' })).toBe(true)
  })
})
