import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appendCacheBuster, normalizeQuizUrl, useRemoteQuiz } from '@/composables/useRemoteQuiz'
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
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://raw.githubusercontent.com/org/repo/main/quiz.json',
      { cache: 'no-cache' }
    )

    vi.unstubAllGlobals()
  })

  it('appends cache buster cleanly and handles forceFresh with 400/403 fallback', async () => {
    expect(appendCacheBuster('https://api.npoint.io/abc123', 1700000000000)).toBe(
      'https://api.npoint.io/abc123?_t=1700000000000'
    )
    expect(appendCacheBuster('https://example.com/quiz.json?v=2#frag', 123)).toBe(
      'https://example.com/quiz.json?v=2&_t=123#frag'
    )

    const updatedQuiz = {
      title: 'Refreshed Quiz',
      duration: 12,
      questions: [{ id: 1, question: 'Q?', options: { A: '1' }, answer: 'A' }],
    }

    const fetchMock = vi
      .fn()
      // 1) Normal forceFresh succeeds on busted URL with cache: 'reload'
      .mockResolvedValueOnce({ ok: true, json: async () => updatedQuiz })
      // 2) Signed URL rejects _t with 403 -> retries clean URL with cache: 'reload'
      .mockResolvedValueOnce({ ok: false, status: 403, statusText: 'Forbidden' })
      .mockResolvedValueOnce({ ok: true, json: async () => updatedQuiz })
      // 3) Signed URL rejects _t with 400 -> retries clean URL with cache: 'reload'
      .mockResolvedValueOnce({ ok: false, status: 400, statusText: 'Bad Request' })
      .mockResolvedValueOnce({ ok: true, json: async () => updatedQuiz })
      // 4) Real 404 does NOT trigger a redundant clean-URL retry
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found' })

    vi.stubGlobal('fetch', fetchMock)
    const { fetchError, loadFromUrl } = useRemoteQuiz()

    const r1 = await loadFromUrl('https://api.npoint.io/abc123', { forceFresh: true })
    expect(r1?.title).toBe('Refreshed Quiz')
    expect(fetchMock.mock.calls[0][0]).toMatch(/^https:\/\/api\.npoint\.io\/abc123\?_t=\d+$/)
    expect(fetchMock.mock.calls[0][1]).toEqual({ cache: 'reload' })

    const r2 = await loadFromUrl('https://signed.example.com/quiz.json?sig=ok', { forceFresh: true })
    expect(r2?.title).toBe('Refreshed Quiz')
    expect(fetchMock.mock.calls[1][0]).toContain('&_t=')
    expect(fetchMock.mock.calls[2]).toEqual([
      'https://signed.example.com/quiz.json?sig=ok',
      { cache: 'reload' },
    ])

    const r3 = await loadFromUrl('https://strict.example.com/quiz.json', { forceFresh: true })
    expect(r3?.title).toBe('Refreshed Quiz')
    expect(fetchMock.mock.calls[3][0]).toContain('?_t=')
    expect(fetchMock.mock.calls[4]).toEqual([
      'https://strict.example.com/quiz.json',
      { cache: 'reload' },
    ])

    const r4 = await loadFromUrl('https://example.com/gone.json', { forceFresh: true })
    expect(r4).toBeNull()
    expect(fetchError.value).toMatch(/HTTP 404/)
    expect(fetchMock).toHaveBeenCalledTimes(6)

    vi.unstubAllGlobals()
  })
})
