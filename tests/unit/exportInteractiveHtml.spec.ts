// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  exportInteractiveHtml,
  exportStandaloneUpdatedHtml,
  injectPayloadIntoTemplate,
} from '@/lib/exportInteractiveHtml'
import { setLocale } from '@/i18n'

const basePayload = {
  locale: 'en' as const,
  isDarkMode: true,
  timeRemainingSec: 120,
  config: {
    title: 'Algebra <1> & $x$',
    duration: 10,
    enableNegativeMarking: true,
  },
  questions: [{ id: 1, question: 'Compute $$x$$ & </script>', options: { A: '$&' }, answer: 'A' }],
  attempts: {},
}

describe('exportInteractiveHtml', () => {
  beforeEach(() => {
    setLocale('en', { persist: false })
  })

  it('throws when template lacks quiz-result-data placeholder', () => {
    expect(() => injectPayloadIntoTemplate('<html><head></head></html>', basePayload)).toThrow(
      /missing the embedded data placeholder/
    )
  })

  it('safely embeds JSON, escapes script/HTML/line separators, preserves $, and syncs title/dark/lang/dir', () => {
    const template =
      '<!doctype html><html lang="en" dir="ltr" class="foo"><head><title>Old</title><script id="quiz-result-data" type="application/json">{}</script></head></html>'
    const out = injectPayloadIntoTemplate(
      template,
      {
        ...basePayload,
        locale: 'gu',
        questions: [{ id: 1, question: 'Line\u2028Sep\u2029</script>', options: { A: '$1' }, answer: 'A' }],
      },
      new Date('2026-01-01T00:00:00Z')
    )
    expect(out).toContain('lang="gu"')
    expect(out).toContain('dir="ltr"')
    expect(out).toContain('class="foo dark"')
    expect(out).toContain('\\u003c/script>')
    expect(out).toContain('\\u2028')
    expect(out).toContain('\\u2029')
    expect(out).toContain('<title>Algebra &lt;1&gt; &amp; $x$ — Saved Results</title>')
    expect(out).not.toContain('</script>"')

    // Light mode removes dark class cleanly and handles empty class + missing lang/dir + default title
    const darkOnlyTemplate =
      '<html class="dark"><head><title>Old</title><script id="quiz-result-data">{}</script></head></html>'
    const lightOut = injectPayloadIntoTemplate(darkOnlyTemplate, {
      ...basePayload,
      locale: undefined,
      isDarkMode: false,
      config: { duration: 5, enableNegativeMarking: false },
    })
    expect(lightOut).toContain('lang="en"')
    expect(lightOut).not.toContain('dark')
    expect(lightOut).toContain('<title>CBT Quiz Arena — Saved Results</title>')

    // Dark mode without existing class attribute adds class="dark"
    const bareTemplate = '<html><head><title>Old</title><script id="quiz-result-data">{}</script></head></html>'
    const darkAdded = injectPayloadIntoTemplate(bareTemplate, { ...basePayload, isDarkMode: true })
    expect(darkAdded).toContain('class="dark"')
    const lightBare = injectPayloadIntoTemplate(bareTemplate, { ...basePayload, isDarkMode: false })
    expect(lightBare).not.toContain('class="dark"')
  })

  it('fetches template, throws on HTTP failure, and downloads live & standalone updated HTML', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-html')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const template = '<html lang="en"><head><title>T</title><script id="quiz-result-data">{}</script></head></html>'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: true, text: async () => template })
    vi.stubGlobal('fetch', fetchMock)

    await expect(exportInteractiveHtml(basePayload)).rejects.toThrow(/HTTP 404/)
    await exportInteractiveHtml(basePayload)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-html')

    exportStandaloneUpdatedHtml(template, basePayload)
    expect(createObjectURL).toHaveBeenCalledTimes(2)
    expect(clickSpy).toHaveBeenCalledTimes(2)

    clickSpy.mockRestore()
    vi.unstubAllGlobals()
  })
})
