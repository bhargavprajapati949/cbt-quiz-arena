import { QuestionStatus, type AttemptRecord, type RawQuestion, type SessionConfig } from '@/types'

export const DEFAULT_MARKS_PER_QUESTION = 1
export const DEFAULT_NEGATIVE_MARKS = 0.25
export const MAX_MARKS_PER_QUESTION = 100

export type MarkingConfig = Pick<
  SessionConfig,
  'enableNegativeMarking' | 'marksPerQuestion' | 'negativeMarks'
>

export interface MarkingScheme {
  marksPerQuestion: number
  negativePenalty: number
}

/**
 * Formats a mark value cleanly without trailing zeros or "-0" / floating-point noise.
 */
export function formatMark(value: number): string {
  const safe = Number(value.toFixed(4))
  return (Object.is(safe, -0) ? 0 : safe).toString()
}

/**
 * Resolves quiz-level marking weights with safe fallbacks for legacy sessions and exports.
 */
export function resolveMarkingScheme(config: MarkingConfig): MarkingScheme {
  const marksPerQuestion =
    typeof config.marksPerQuestion === 'number' &&
    Number.isFinite(config.marksPerQuestion) &&
    config.marksPerQuestion > 0
      ? config.marksPerQuestion
      : DEFAULT_MARKS_PER_QUESTION

  const fallbackNegative = Math.min(DEFAULT_NEGATIVE_MARKS, marksPerQuestion)
  const rawNegative =
    typeof config.negativeMarks === 'number' &&
    Number.isFinite(config.negativeMarks) &&
    config.negativeMarks >= 0
      ? Math.min(config.negativeMarks, marksPerQuestion)
      : fallbackNegative

  const negativePenalty = config.enableNegativeMarking ? rawNegative : 0

  return {
    marksPerQuestion,
    negativePenalty: Object.is(negativePenalty, -0) ? 0 : negativePenalty,
  }
}

export function isDefaultMarkingScheme(config: MarkingConfig): boolean {
  const { marksPerQuestion, negativePenalty } = resolveMarkingScheme(config)
  return (
    marksPerQuestion === DEFAULT_MARKS_PER_QUESTION &&
    negativePenalty === DEFAULT_NEGATIVE_MARKS
  )
}

export type OutcomeCategory = 'correct' | 'incorrect' | 'unattempted' | 'subjective'

export interface ScoringResult {
  correct: number
  incorrect: number
  unattempted: number
  subjective: number
  gradedSubjective: number
  pendingGrading: number
  manualTotal: number
  total: number
  maxMarks: number
  scorePct: number
  accuracyPct: number | null
}

export interface TopicBreakdownItem {
  topic: string
  total: number
  correct: number
  incorrect: number
  unattempted: number
  subjective: number
  accuracyPct: number | null
}

export interface QuestionReview {
  index: number
  questionId: string | number
  questionText: string
  options: Record<string, string>
  correctAnswerKey: string
  selectedOptionKey: string | null
  isCorrect: boolean
  isSubjective: boolean
  isOther: boolean
  isUnattempted: boolean
  isMarkedForReview: boolean
  isManuallyGraded: boolean
  manualScore: number
  timeSpentSec: number
  textResponse: string | null
  explanation?: string
  topic?: string
}

/**
 * Formats seconds into a compact human-readable duration (e.g. "42s", "3m 12s", "1h 05m 10s").
 */
export function formatDurationSec(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`
  }
  return `${seconds}s`
}

/**
 * Computes total elapsed time in seconds (including overtime), or null when time metadata is unavailable.
 */
export function computeTotalTimeSpentSec(
  durationMin: number,
  timeRemainingSec?: number,
  overtimeSec?: number
): number | null {
  if (durationMin <= 0 || typeof timeRemainingSec !== 'number' || timeRemainingSec < 0) {
    return null
  }
  const safeOvertime = typeof overtimeSec === 'number' && overtimeSec > 0 ? overtimeSec : 0
  return Math.max(0, durationMin * 60 - timeRemainingSec) + safeOvertime
}

/**
 * Computes aggregate score, accuracy, and question outcome counts for a completed quiz session.
 */
export function computeScoringResult(
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  markingConfig: MarkingConfig,
  manualScores?: Record<string | number, number | undefined>
): ScoringResult {
  let correct = 0
  let incorrect = 0
  let unattempted = 0
  let subjective = 0
  let gradedSubjective = 0
  let manualTotal = 0

  for (const q of questions) {
    const attempt = attempts[q.id]
    if (!attempt) {
      unattempted++
      continue
    }

    const isSubjectiveQ = Object.keys(q.options).length === 0
    const isOther = attempt.selectedOption === 'OTHER'
    const isRespondedStatus =
      attempt.status !== QuestionStatus.NOT_VISITED &&
      attempt.status !== QuestionStatus.NOT_ANSWERED
    const hasTextResponse = Boolean(attempt.textResponse && attempt.textResponse.trim() !== '')

    if (isSubjectiveQ || isOther) {
      if (!(isRespondedStatus && hasTextResponse)) {
        unattempted++
        continue
      }

      subjective++
      const explicitScore =
        manualScores && Object.prototype.hasOwnProperty.call(manualScores, q.id)
          ? manualScores[q.id]
          : attempt.manualScore
      if (typeof explicitScore === 'number') {
        gradedSubjective++
        manualTotal += explicitScore
      }
      continue
    }

    if (
      !isRespondedStatus ||
      attempt.selectedOption === null ||
      attempt.selectedOption === ''
    ) {
      unattempted++
      continue
    }

    if (attempt.selectedOption === q.answer) {
      correct++
    } else {
      incorrect++
    }
  }

  const { marksPerQuestion, negativePenalty } = resolveMarkingScheme(markingConfig)
  const total = Number(((correct * marksPerQuestion) - (incorrect * negativePenalty) + manualTotal).toFixed(4))
  const maxMarks = Number((questions.length * marksPerQuestion).toFixed(2))
  const scorePct = maxMarks > 0 ? Number(((total / maxMarks) * 100).toFixed(1)) : 0
  const attemptedMcqs = correct + incorrect
  const accuracyPct = attemptedMcqs > 0 ? Number(((correct / attemptedMcqs) * 100).toFixed(1)) : null

  return {
    correct,
    incorrect,
    unattempted,
    subjective,
    gradedSubjective,
    pendingGrading: Math.max(0, subjective - gradedSubjective),
    manualTotal,
    total,
    maxMarks,
    scorePct,
    accuracyPct,
  }
}

/**
 * Builds structured per-question review records used by ResultReport and AI exports.
 */
export function buildQuestionReviews(
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  manualScores?: Record<string | number, number | undefined>
): QuestionReview[] {
  return questions.map((q, index) => {
    const attempt = attempts[q.id]
    const isSubjectiveQ = Object.keys(q.options).length === 0
    const isOther = attempt?.selectedOption === 'OTHER'
    const isRespondedStatus =
      attempt !== undefined &&
      attempt.status !== QuestionStatus.NOT_VISITED &&
      attempt.status !== QuestionStatus.NOT_ANSWERED
    const hasTextResponse = Boolean(attempt?.textResponse && attempt.textResponse.trim() !== '')

    const isUnattempted = isSubjectiveQ || isOther
      ? !(isRespondedStatus && hasTextResponse)
      : !attempt ||
        !isRespondedStatus ||
        attempt.selectedOption === null ||
        attempt.selectedOption === ''

    const isMarkedForReview =
      attempt?.status === QuestionStatus.MARKED_FOR_REVIEW ||
      attempt?.status === QuestionStatus.ANSWERED_AND_MARKED

    const explicitScore =
      manualScores && Object.prototype.hasOwnProperty.call(manualScores, q.id)
        ? manualScores[q.id]
        : attempt?.manualScore

    const isManuallyGraded = typeof explicitScore === 'number'

    return {
      index,
      questionId: q.id,
      questionText: q.question,
      options: q.options,
      correctAnswerKey: q.answer,
      selectedOptionKey: attempt?.selectedOption ?? null,
      isCorrect: !isSubjectiveQ && !isOther && !isUnattempted && attempt?.selectedOption === q.answer,
      isSubjective: isSubjectiveQ,
      isOther,
      isUnattempted,
      isMarkedForReview,
      isManuallyGraded,
      manualScore: isManuallyGraded ? explicitScore : 0,
      timeSpentSec: attempt?.timeSpentSec ?? 0,
      textResponse: attempt?.textResponse ?? null,
      explanation: q.explanation,
      topic: q.topic,
    }
  })
}

export function getOutcomeCategory(review: QuestionReview): OutcomeCategory {
  if ((review.isSubjective || review.isOther) && !review.isUnattempted) {
    return 'subjective'
  }
  if (review.isUnattempted) return 'unattempted'
  if (review.isCorrect) return 'correct'
  return 'incorrect'
}

/**
 * Aggregates per-topic accuracy across questions that include a `topic` field.
 * Returns an empty array if no question defines a topic.
 */
export function computeTopicBreakdown(reviews: QuestionReview[]): TopicBreakdownItem[] {
  const hasAnyTopic = reviews.some((r) => Boolean(r.topic?.trim()))
  if (!hasAnyTopic) return []

  const map = new Map<string, TopicBreakdownItem>()
  for (const r of reviews) {
    const topicName = r.topic?.trim() || 'General'
    let entry = map.get(topicName)
    if (!entry) {
      entry = {
        topic: topicName,
        total: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        subjective: 0,
        accuracyPct: null,
      }
      map.set(topicName, entry)
    }
    entry.total++
    const cat = getOutcomeCategory(r)
    if (cat === 'correct') entry.correct++
    else if (cat === 'incorrect') entry.incorrect++
    else if (cat === 'unattempted') entry.unattempted++
    else entry.subjective++
  }

  const items = Array.from(map.values())
  for (const item of items) {
    const attemptedMcqs = item.correct + item.incorrect
    item.accuracyPct = attemptedMcqs > 0 ? Number(((item.correct / attemptedMcqs) * 100).toFixed(1)) : null
  }
  return items.sort((a, b) => {
    const accA = a.accuracyPct ?? 101
    const accB = b.accuracyPct ?? 101
    return accA - accB
  })
}
