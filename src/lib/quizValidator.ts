import type { QuizConfig } from '@/types'

export type JsonParseResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string }

export type QuizValidationResult =
  | { ok: true; config: QuizConfig }
  | { ok: false; error: string }

/**
 * Performs general JSON syntax verification without stripping extra wrappers.
 * Provides an actionable hint when markdown code fences or extra characters are detected.
 */
export function parseJsonSyntax(raw: string): JsonParseResult {
  const trimmed = raw.trim()
  try {
    return { ok: true, data: JSON.parse(raw) }
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unexpected syntax error'
    const hasCodeFence = trimmed.startsWith('```') || trimmed.endsWith('```')
    const hint = hasCodeFence
      ? ' Remove any markdown code fences (like ```json or ```) or extra text around the JSON.'
      : ''
    return {
      ok: false,
      error: `Invalid JSON syntax: ${detail}.${hint}`,
    }
  }
}

/**
 * Validates that a parsed JSON value conforms to the CBT QuizConfig schema.
 */
export function validateQuizSchema(data: unknown): QuizValidationResult {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return {
      ok: false,
      error: 'Invalid quiz format: Root JSON value must be an object with a "questions" array.',
    }
  }

  const record = data as Record<string, unknown>
  if (!('questions' in record) || !Array.isArray(record.questions)) {
    return {
      ok: false,
      error: 'Invalid quiz format: "questions" array is missing.',
    }
  }

  if (record.questions.length === 0) {
    return {
      ok: false,
      error: 'The quiz contains no questions. Please provide at least one question.',
    }
  }

  const rawTitle = record.title ?? record.testName ?? record.name
  const normalizedTitle =
    typeof rawTitle === 'string' && rawTitle.trim() !== '' ? rawTitle.trim() : undefined

  const config: QuizConfig = {
    ...(record as unknown as QuizConfig),
    ...(normalizedTitle ? { title: normalizedTitle } : {}),
  }
  if (!normalizedTitle) {
    delete config.title
  }

  return {
    ok: true,
    config,
  }
}
