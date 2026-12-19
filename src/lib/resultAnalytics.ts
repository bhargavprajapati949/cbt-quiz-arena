import { QuestionStatus, type AttemptRecord, type RawQuestion } from '@/types'

export type OutcomeCategory = 'correct' | 'incorrect' | 'unattempted' | 'subjective'

export interface ScoringResult {
  correct: number
  incorrect: number
  unattempted: number
  subjective: number
  manualTotal: number
  total: number
  maxMarks: number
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
  manualScore: number
  textResponse: string | null
}

/**
 * Computes aggregate score and question outcome counts for a completed quiz session.
 */
export function computeScoringResult(
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  enableNegativeMarking: boolean,
  manualScores?: Record<string | number, number>
): ScoringResult {
  let correct = 0
  let incorrect = 0
  let unattempted = 0
  let subjective = 0
  let manualTotal = 0

  for (const q of questions) {
    const attempt = attempts[q.id]
    if (!attempt) {
      unattempted++
      continue
    }

    const isSubjectiveQ = Object.keys(q.options).length === 0
    const isOther = attempt.selectedOption === 'OTHER'

    if (isSubjectiveQ || isOther) {
      subjective++
      manualTotal += manualScores?.[q.id] ?? attempt.manualScore ?? 0
      continue
    }

    if (
      attempt.status === QuestionStatus.NOT_VISITED ||
      attempt.status === QuestionStatus.NOT_ANSWERED ||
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

  const negPenalty = enableNegativeMarking ? -0.25 : 0
  const total = (correct * 1) + (incorrect * negPenalty) + manualTotal

  return {
    correct,
    incorrect,
    unattempted,
    subjective,
    manualTotal,
    total,
    maxMarks: questions.length,
  }
}

/**
 * Builds structured per-question review records used by ResultReport and AI exports.
 */
export function buildQuestionReviews(
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  manualScores?: Record<string | number, number>
): QuestionReview[] {
  return questions.map((q, index) => {
    const attempt = attempts[q.id]
    const isSubjectiveQ = Object.keys(q.options).length === 0
    const isOther = attempt?.selectedOption === 'OTHER'
    const isUnattempted = !attempt ||
      attempt.selectedOption === null ||
      attempt.selectedOption === '' ||
      attempt.status === QuestionStatus.NOT_VISITED ||
      attempt.status === QuestionStatus.NOT_ANSWERED

    const isMarkedForReview =
      attempt?.status === QuestionStatus.MARKED_FOR_REVIEW ||
      attempt?.status === QuestionStatus.ANSWERED_AND_MARKED

    return {
      index,
      questionId: q.id,
      questionText: q.question,
      options: q.options,
      correctAnswerKey: q.answer,
      selectedOptionKey: attempt?.selectedOption ?? null,
      isCorrect: !isSubjectiveQ && !isOther && attempt?.selectedOption === q.answer,
      isSubjective: isSubjectiveQ,
      isOther,
      isUnattempted: isUnattempted && !isSubjectiveQ && !isOther,
      isMarkedForReview,
      manualScore: manualScores?.[q.id] ?? attempt?.manualScore ?? 0,
      textResponse: attempt?.textResponse ?? null,
    }
  })
}

export function getOutcomeCategory(review: QuestionReview): OutcomeCategory {
  if (review.isSubjective || review.isOther) return 'subjective'
  if (review.isUnattempted) return 'unattempted'
  if (review.isCorrect) return 'correct'
  return 'incorrect'
}
