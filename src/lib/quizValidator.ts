import type { QuizConfig, RawQuestion } from '@/types'
import { DEFAULT_MARKS_PER_QUESTION, MAX_MARKS_PER_QUESTION } from '@/lib/resultAnalytics'
import { activeMessages, tf } from '@/i18n'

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
    const errs = activeMessages.value.errors
    const detail = err instanceof Error ? err.message : 'Unexpected syntax error'
    const hasCodeFence = trimmed.startsWith('```') || trimmed.endsWith('```')
    const hint = hasCodeFence ? errs.invalidJsonFenceHint : ''
    return {
      ok: false,
      error: `${tf(errs.invalidJson, { detail })}${hint}`,
    }
  }
}

/**
 * Validates that a parsed JSON value conforms to the CBT QuizConfig schema,
 * including per-question checks for duplicate IDs, options shape, and valid answer keys.
 */
export function validateQuizSchema(data: unknown): QuizValidationResult {
  const errs = activeMessages.value.errors

  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return {
      ok: false,
      error: errs.rootNotObject,
    }
  }

  const record = data as Record<string, unknown>
  if (!('questions' in record) || !Array.isArray(record.questions)) {
    return {
      ok: false,
      error: errs.missingQuestions,
    }
  }

  if (record.questions.length === 0) {
    return {
      ok: false,
      error: errs.emptyQuestions,
    }
  }

  const seenIds = new Set<string>()
  const normalizedQuestions: RawQuestion[] = []

  for (let i = 0; i < record.questions.length; i++) {
    const label = tf(errs.questionLabel, { num: i + 1 })
    const item = record.questions[i]

    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, error: tf(errs.qNotObject, { label }) }
    }

    const q = item as Record<string, unknown>
    if (
      (typeof q.id !== 'string' && typeof q.id !== 'number') ||
      (typeof q.id === 'string' && q.id.trim() === '')
    ) {
      return { ok: false, error: tf(errs.qInvalidId, { label }) }
    }

    const idKey = String(q.id)
    if (seenIds.has(idKey)) {
      return { ok: false, error: tf(errs.qDuplicateId, { label, id: idKey }) }
    }
    seenIds.add(idKey)

    if (typeof q.question !== 'string' || q.question.trim() === '') {
      return { ok: false, error: tf(errs.qInvalidQuestion, { label }) }
    }

    if (typeof q.options !== 'object' || q.options === null || Array.isArray(q.options)) {
      return {
        ok: false,
        error: tf(errs.qInvalidOptions, { label }),
      }
    }

    const optionsRecord: Record<string, string> = {}
    for (const [optKey, optVal] of Object.entries(q.options as Record<string, unknown>)) {
      if (typeof optVal !== 'string') {
        return {
          ok: false,
          error: tf(errs.qInvalidOptionVal, { label, key: optKey }),
        }
      }
      optionsRecord[optKey] = optVal
    }

    const optionKeys = Object.keys(optionsRecord)
    const rawAnswer = q.answer === undefined || q.answer === null ? '' : q.answer
    if (typeof rawAnswer !== 'string') {
      return { ok: false, error: tf(errs.qInvalidAnswerType, { label }) }
    }

    if (optionKeys.length > 0) {
      if (!optionKeys.includes(rawAnswer)) {
        return {
          ok: false,
          error: tf(errs.qAnswerMismatch, { label, answer: rawAnswer, options: optionKeys.join(', ') }),
        }
      }
    }

    const normalized: RawQuestion = {
      id: q.id,
      question: q.question,
      options: optionsRecord,
      answer: rawAnswer,
    }

    if (typeof q.explanation === 'string' && q.explanation.trim() !== '') {
      normalized.explanation = q.explanation.trim()
    }
    if (typeof q.topic === 'string' && q.topic.trim() !== '') {
      normalized.topic = q.topic.trim()
    }

    normalizedQuestions.push(normalized)
  }

  const rawTitle = record.title ?? record.testName ?? record.name
  const normalizedTitle =
    typeof rawTitle === 'string' && rawTitle.trim() !== '' ? rawTitle.trim() : undefined

  const duration =
    typeof record.duration === 'number' && Number.isFinite(record.duration) && record.duration > 0
      ? record.duration
      : 60

  let normalizedMarksPerQuestion: number | undefined
  if ('marksPerQuestion' in record && record.marksPerQuestion !== undefined) {
    if (
      typeof record.marksPerQuestion !== 'number' ||
      !Number.isFinite(record.marksPerQuestion) ||
      record.marksPerQuestion <= 0 ||
      record.marksPerQuestion > MAX_MARKS_PER_QUESTION
    ) {
      return {
        ok: false,
        error: tf(errs.qInvalidMarks, { max: MAX_MARKS_PER_QUESTION }),
      }
    }
    normalizedMarksPerQuestion = record.marksPerQuestion
  }

  const effectiveMarksPerQuestion = normalizedMarksPerQuestion ?? DEFAULT_MARKS_PER_QUESTION

  let normalizedNegativeMarks: number | undefined
  if ('negativeMarks' in record && record.negativeMarks !== undefined) {
    if (
      typeof record.negativeMarks !== 'number' ||
      !Number.isFinite(record.negativeMarks) ||
      record.negativeMarks <= 0 ||
      record.negativeMarks > effectiveMarksPerQuestion
    ) {
      return {
        ok: false,
        error: tf(errs.qInvalidNegMarks, { max: effectiveMarksPerQuestion }),
      }
    }
    normalizedNegativeMarks = record.negativeMarks
  }

  const config: QuizConfig = {
    ...(normalizedTitle ? { title: normalizedTitle } : {}),
    duration,
    ...(normalizedMarksPerQuestion !== undefined ? { marksPerQuestion: normalizedMarksPerQuestion } : {}),
    ...(normalizedNegativeMarks !== undefined ? { negativeMarks: normalizedNegativeMarks } : {}),
    questions: normalizedQuestions,
  }

  return {
    ok: true,
    config,
  }
}
