import { beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeQuizUrl, useRemoteQuiz } from '@/composables/useRemoteQuiz'
import { setLocale } from '@/i18n'

describe('useRemoteQuiz', () => {
  beforeEach(() => {
    setLocale('en', { persist: false })
  })

  it('rejects invalid URLs without calling fetch', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { isLoading, fetchError, loadFromUrl } = useRemoteQuiz()

    expect(await loadFromUrl('ftp://bad.example.com/a.json')).toBeNull()
    expect(fetchError.value).toMatch(/Invalid URL/)
    expect(isLoading.value).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('handles network error, HTTP error, invalid JSON, schema error, and valid GitHub blob conversion', async () => {
    const validQuiz = {
      title: 'Remote OK',
      duration: 10,
      questions: [{ id: 1, question: 'Q?', options: { A: '1' }, answer: 'A' }],
    }

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: 'Forbidden' })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token')
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ questions: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => validQuiz,
      })

    vi.stubGlobal('fetch', fetchMock)
    const { fetchError, loadFromUrl } = useRemoteQuiz()

    expect(await loadFromUrl('https://example.com/net.json')).toBeNull()
    expect(fetchError.value).toMatch(/Network error/)

    expect(await loadFromUrl('https://example.com/403.json')).toBeNull()
    expect(fetchError.value).toMatch(/HTTP 403/)

    expect(await loadFromUrl('https://example.com/badjson.json')).toBeNull()
    expect(fetchError.value).toMatch(/valid JSON/)

    expect(await loadFromUrl('https://example.com/empty.json')).toBeNull()
    expect(fetchError.value).toMatch(/no questions/)

    const blobUrl = 'https://github.com/org/repo/blob/main/quiz.json'
    expect(normalizeQuizUrl(blobUrl).wasConverted).toBe(true)
    const loaded = await loadFromUrl(blobUrl)
    expect(loaded?.title).toBe('Remote OK')
    expect(fetchError.value).toBe('')
    expect(fetchMock).toHaveBeenLastCalledWith('https://raw.githubusercontent.com/org/repo/main/quiz.json')

    vi.unstubAllGlobals()
  })
})
