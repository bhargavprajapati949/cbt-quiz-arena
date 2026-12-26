import { describe, expect, it } from 'vitest'
import { normalizeQuizUrl } from '@/composables/useRemoteQuiz'
import { buildResultFileBaseName, sanitizeFileSlug } from '@/lib/resultFilename'

describe('normalizeQuizUrl', () => {
  it('converts GitHub blob URLs to raw.githubusercontent.com URLs', () => {
    const result = normalizeQuizUrl(
      'https://github.com/bhargavprajapati949/cbt-quiz-arena/blob/main/quiz.json'
    )
    expect(result).toEqual({
      normalized: 'https://raw.githubusercontent.com/bhargavprajapati949/cbt-quiz-arena/main/quiz.json',
      wasConverted: true,
    })
  })

  it('trims surrounding whitespace on GitHub blob URLs and nested paths', () => {
    const result = normalizeQuizUrl(
      '  https://github.com/org/repo/blob/feature-branch/quizzes/math/test.json  '
    )
    expect(result).toEqual({
      normalized: 'https://raw.githubusercontent.com/org/repo/feature-branch/quizzes/math/test.json',
      wasConverted: true,
    })
  })

  it('passes non-GitHub URLs and raw GitHub URLs through unchanged (trimmed)', () => {
    const raw = '  https://raw.githubusercontent.com/org/repo/refs/heads/main/quiz.json '
    expect(normalizeQuizUrl(raw)).toEqual({
      normalized: raw.trim(),
      wasConverted: false,
    })

    const external = 'https://api.jsonbin.io/v3/b/12345'
    expect(normalizeQuizUrl(external)).toEqual({
      normalized: external,
      wasConverted: false,
    })
  })
})

describe('sanitizeFileSlug', () => {
  it('returns "quiz" when title is missing, blank, or only invalid characters', () => {
    expect(sanitizeFileSlug(undefined)).toBe('quiz')
    expect(sanitizeFileSlug('')).toBe('quiz')
    expect(sanitizeFileSlug('   ')).toBe('quiz')
    expect(sanitizeFileSlug('***???')).toBe('quiz')
  })

  it('strips control chars, replaces invalid filename chars and whitespace, and collapses underscores', () => {
    expect(sanitizeFileSlug('  Math: Algebra / Set 1?  \u0007')).toBe('Math_Algebra_Set_1')
    expect(sanitizeFileSlug('a<b:c"d/e\\f|g?h*i')).toBe('a_b_c_d_e_f_g_h_i')
  })

  it('caps slug length at 50 chars and trims trailing underscores after truncation', () => {
    const longTitle = `${'a'.repeat(49)}   ${'b'.repeat(20)}`
    const slug = sanitizeFileSlug(longTitle)
    expect(slug.length).toBeLessThanOrEqual(50)
    expect(slug.endsWith('_')).toBe(false)
    expect(slug).toBe('a'.repeat(49))
  })
})

describe('buildResultFileBaseName', () => {
  it('formats a collision-resistant base name with padded local date and time', () => {
    const date = new Date(2026, 0, 5, 9, 4) // 2026-01-05 09:04 local
    expect(buildResultFileBaseName('Physics Mock #1', date)).toBe(
      'Physics_Mock_#1_test_result_2026-01-05_09-04'
    )
  })

  it('supports custom suffixes and falls back to quiz slug', () => {
    const date = new Date(2026, 11, 25, 23, 59)
    expect(buildResultFileBaseName(undefined, date, 'ai_summary')).toBe(
      'quiz_ai_summary_2026-12-25_23-59'
    )
  })
})
