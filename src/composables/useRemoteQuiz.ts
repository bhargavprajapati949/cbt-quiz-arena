import { ref } from 'vue'
import type { QuizConfig } from '@/types'
import { validateQuizSchema } from '@/lib/quizValidator'
import { activeMessages, tf } from '@/i18n'

/**
 * Converts standard GitHub blob page URLs into raw.githubusercontent.com URLs
 * so non-technical users pasting a GitHub file link get direct JSON automatically.
 */
export function normalizeQuizUrl(url: string): { normalized: string; wasConverted: boolean } {
  const trimmed = url.trim()
  const blobMatch = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i.exec(trimmed)
  if (blobMatch) {
    const [, owner, repo, refName, filePath] = blobMatch
    return {
      normalized: `https://raw.githubusercontent.com/${owner}/${repo}/${refName}/${filePath}`,
      wasConverted: true,
    }
  }
  return { normalized: trimmed, wasConverted: false }
}

/**
 * Appends a temporary cache-busting query parameter (`_t`) for explicit refreshes
 * so upstream CDN edge caches return the latest quiz JSON without mutating the shared URL.
 */
export function appendCacheBuster(url: string, timestamp: number = Date.now()): string {
  const parsed = new URL(url)
  parsed.searchParams.set('_t', String(timestamp))
  return parsed.toString()
}

export interface LoadQuizUrlOptions {
  forceFresh?: boolean
}

export function useRemoteQuiz() {
  const isLoading = ref<boolean>(false)
  const fetchError = ref<string>('')

  const loadFromUrl = async (
    url: string,
    options: LoadQuizUrlOptions = {}
  ): Promise<QuizConfig | null> => {
    const { normalized: trimmedUrl } = normalizeQuizUrl(url)
    isLoading.value = true
    fetchError.value = ''

    // Validate URL format — must be absolute http(s) URL
    if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
      fetchError.value = activeMessages.value.errors.remoteInvalidUrl
      isLoading.value = false
      return null
    }

    let response: Response
    try {
      if (options.forceFresh) {
        const bustedUrl = appendCacheBuster(trimmedUrl)
        response = await fetch(bustedUrl, { cache: 'reload' })
        // Signed or strict URLs may reject unknown query params — retry the clean URL directly.
        if (response.status === 400 || response.status === 403) {
          response = await fetch(trimmedUrl, { cache: 'reload' })
        }
      } else {
        // Revalidate browser cache without adding custom CORS-preflight headers.
        response = await fetch(trimmedUrl, { cache: 'no-cache' })
      }
    } catch {
      fetchError.value = activeMessages.value.errors.remoteNetworkError
      isLoading.value = false
      return null
    }

    if (!response.ok) {
      fetchError.value = tf(activeMessages.value.errors.remoteHttpError, {
        status: response.status,
        statusText: response.statusText,
      })
      isLoading.value = false
      return null
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      fetchError.value = activeMessages.value.errors.remoteInvalidJson
      isLoading.value = false
      return null
    }

    const validation = validateQuizSchema(data)
    if (!validation.ok) {
      fetchError.value = validation.error
      isLoading.value = false
      return null
    }

    isLoading.value = false
    return validation.config
  }

  return { isLoading, fetchError, loadFromUrl }
}
