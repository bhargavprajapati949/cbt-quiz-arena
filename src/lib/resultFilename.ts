/**
 * Sanitizes a test title into a cross-platform filename-safe slug.
 */
export function sanitizeFileSlug(title?: string): string {
  if (!title) return 'quiz'

  const cleaned = Array.from(title.trim())
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join('')
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)
    .replace(/_+$/g, '')

  return cleaned || 'quiz'
}

/**
 * Builds a collision-resistant base filename for result downloads,
 * e.g. `Mathematics_test_result_2026-12-10_10-44`.
 */
export function buildResultFileBaseName(
  title?: string,
  date: Date = new Date(),
  suffix: string = 'test_result'
): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const slug = sanitizeFileSlug(title)
  const yyyy = date.getFullYear()
  const mm = pad(date.getMonth() + 1)
  const dd = pad(date.getDate())
  const hh = pad(date.getHours())
  const min = pad(date.getMinutes())

  return `${slug}_${suffix}_${yyyy}-${mm}-${dd}_${hh}-${min}`
}
