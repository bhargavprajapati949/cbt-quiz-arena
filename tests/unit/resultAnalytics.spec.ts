import { describe, expect, it } from 'vitest'
import {
  buildQuestionReviews,
  computeScoringResult,
  computeTopicBreakdown,
  computeTotalTimeSpentSec,
  formatDurationSec,
  formatMark,
  getOutcomeCategory,
  isDefaultMarkingScheme,
  resolveMarkingScheme,
} from '@/lib/resultAnalytics'
import { QuestionStatus, type RawQuestion } from '@/types'

const questions: RawQuestion[] = [
  { id: 1, topic: 'Algebra', question: '2+2?', options: { A: '3', B: '4' }, answer: 'B' },
  { id: 2, topic: 'Algebra', question: '5+5?', options: { A: '10', B: '11' }, answer: 'A' },
  { id: 3, topic: 'Writing', question: 'Explain.', options: {}, answer: '' },
  { id: 4, topic: 'Writing', question: 'Blank subj.', options: {}, answer: '' },
]

describe('marking helpers', () => {
  it('formats marks cleanly and avoids -0', () => {
    expect(formatMark(-0)).toBe('0')
    expect(formatMark(1.0)).toBe('1')
    expect(formatMark(0.25)).toBe('0.25')
    expect(formatMark(0.333333)).toBe('0.3333')
  })

  it('resolves legacy defaults and small marksPerQuestion safely', () => {
    expect(resolveMarkingScheme({ enableNegativeMarking: true })).toEqual({
      marksPerQuestion: 1,
      negativePenalty: 0.25,
    })
    expect(resolveMarkingScheme({ enableNegativeMarking: true, marksPerQuestion: 0.1 })).toEqual({
      marksPerQuestion: 0.1,
      negativePenalty: 0.1,
    })
    expect(resolveMarkingScheme({ enableNegativeMarking: true, marksPerQuestion: 4, negativeMarks: 0 })).toEqual({
      marksPerQuestion: 4,
      negativePenalty: 0,
    })
    expect(resolveMarkingScheme({ enableNegativeMarking: false, marksPerQuestion: 4, negativeMarks: 1 })).toEqual({
      marksPerQuestion: 4,
      negativePenalty: 0,
    })
    expect(isDefaultMarkingScheme({ enableNegativeMarking: true })).toBe(true)
    expect(isDefaultMarkingScheme({ enableNegativeMarking: false })).toBe(false)
    expect(isDefaultMarkingScheme({ enableNegativeMarking: true, marksPerQuestion: 4, negativeMarks: 1 })).toBe(false)
  })
})

describe('computeScoringResult', () => {
  it('scores custom +4 / -1 with subjective manual score and treats blank subjective as unattempted', () => {
    const attempts = {
      1: { questionId: 1, selectedOption: 'B', textResponse: null, status: QuestionStatus.ANSWERED },
      2: { questionId: 2, selectedOption: 'B', textResponse: null, status: QuestionStatus.ANSWERED },
      3: {
        questionId: 3,
        selectedOption: null,
        textResponse: 'Detailed answer',
        status: QuestionStatus.ANSWERED,
        manualScore: 2.5,
      },
      4: {
        questionId: 4,
        selectedOption: null,
        textResponse: '   ',
        status: QuestionStatus.ANSWERED,
      },
    }

    const res = computeScoringResult(questions, attempts, {
      enableNegativeMarking: true,
      marksPerQuestion: 4,
      negativeMarks: 1,
    })

    expect(res.correct).toBe(1)
    expect(res.incorrect).toBe(1)
    expect(res.subjective).toBe(1)
    expect(res.gradedSubjective).toBe(1)
    expect(res.pendingGrading).toBe(0)
    expect(res.unattempted).toBe(1)
    expect(res.total).toBe(5.5)
    expect(res.maxMarks).toBe(16)
    expect(res.scorePct).toBe(34.4)
    expect(res.accuracyPct).toBe(50)

    const reviews = buildQuestionReviews(questions, attempts)
    const breakdown = computeTopicBreakdown(reviews)
    expect(breakdown).toHaveLength(2)
    expect(breakdown[0].topic).toBe('Algebra')
    expect(breakdown[0].accuracyPct).toBe(50)
  })

  it('rounds floating-point totals cleanly', () => {
    const qs: RawQuestion[] = [
      { id: 1, question: 'A', options: { A: '1', B: '2' }, answer: 'A' },
      { id: 2, question: 'B', options: { A: '1', B: '2' }, answer: 'A' },
      { id: 3, question: 'C', options: { A: '1', B: '2' }, answer: 'A' },
    ]
    const attempts = Object.fromEntries(
      qs.map((q) => [q.id, { questionId: q.id, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED }])
    )
    const res = computeScoringResult(qs, attempts, {
      enableNegativeMarking: true,
      marksPerQuestion: 0.1,
      negativeMarks: 0.05,
    })
    expect(res.total).toBe(0.3)
    expect(res.maxMarks).toBe(0.3)
  })

  it('handles missing attempts, empty MCQ selections, manualScores overrides, empty quizzes, and topicless/mixed topics', () => {
    const mixedQs: RawQuestion[] = [
      { id: 1, question: 'No topic MCQ', options: { A: '1', B: '2' }, answer: 'A' },
      { id: 2, topic: 'Alpha', question: 'Skipped MCQ', options: { A: '1', B: '2' }, answer: 'A' },
      { id: 3, topic: 'Beta', question: 'Subj ungraded', options: {}, answer: '' },
      { id: 4, topic: 'Alpha', question: 'Other', options: { A: '1', B: '2' }, answer: 'A' },
      { id: 5, topic: 'Gamma', question: 'Missing', options: { A: '1', B: '2' }, answer: 'A' },
    ]
    const attempts = {
      1: { questionId: 1, selectedOption: '', textResponse: null, status: QuestionStatus.ANSWERED },
      2: { questionId: 2, selectedOption: 'A', textResponse: null, status: QuestionStatus.NOT_ANSWERED },
      3: { questionId: 3, selectedOption: null, textResponse: 'Written', status: QuestionStatus.ANSWERED },
      4: { questionId: 4, selectedOption: 'OTHER', textResponse: 'Custom', status: QuestionStatus.MARKED_FOR_REVIEW, manualScore: 0.5 },
    }

    const res = computeScoringResult(
      mixedQs,
      attempts,
      { enableNegativeMarking: true, marksPerQuestion: 2, negativeMarks: 0.5 },
      { 3: 1.5, 4: undefined }
    )
    expect(res.unattempted).toBe(3)
    expect(res.subjective).toBe(2)
    expect(res.gradedSubjective).toBe(1)
    expect(res.pendingGrading).toBe(1)
    expect(res.manualTotal).toBe(1.5)
    expect(res.accuracyPct).toBeNull()

    // Empty quiz -> maxMarks = 0, scorePct = 0
    const empty = computeScoringResult([], {}, { enableNegativeMarking: true })
    expect(empty.maxMarks).toBe(0)
    expect(empty.scorePct).toBe(0)

    // Topicless returns []
    const noTopicReviews = buildQuestionReviews(
      [{ id: 9, question: 'T?', options: { A: '1' }, answer: 'A' }],
      { 9: { questionId: 9, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED } }
    )
    expect(computeTopicBreakdown(noTopicReviews)).toEqual([])

    const reviews = buildQuestionReviews(mixedQs, attempts, { 3: 1.5 })
    expect(getOutcomeCategory(reviews[0])).toBe('unattempted')
    expect(getOutcomeCategory(reviews[2])).toBe('subjective')
    const breakdown = computeTopicBreakdown(reviews)
    expect(breakdown.map((b) => b.topic)).toEqual(expect.arrayContaining(['General', 'Alpha', 'Beta', 'Gamma']))

    // Sort comparator when one topic has numeric accuracy and another has null
    const sortQs: RawQuestion[] = [
      { id: 1, topic: 'NullTopic', question: 'S', options: {}, answer: '' },
      { id: 2, topic: 'AccTopic', question: 'M', options: { A: '1', B: '2' }, answer: 'A' },
    ]
    const sortReviews = buildQuestionReviews(sortQs, {
      1: { questionId: 1, selectedOption: null, textResponse: 'ok', status: QuestionStatus.ANSWERED },
      2: { questionId: 2, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED },
    })
    const sorted = computeTopicBreakdown(sortReviews)
    expect(sorted[0].topic).toBe('AccTopic')
    expect(sorted[1].topic).toBe('NullTopic')
  })

  it('returns 0 negativePenalty even for -0 input', () => {
    expect(resolveMarkingScheme({ enableNegativeMarking: true, marksPerQuestion: 1, negativeMarks: -0 }).negativePenalty).toBe(0)
  })
})

describe('time helpers', () => {
  it('preserves -1 sentinel and adds overtime properly', () => {
    expect(computeTotalTimeSpentSec(30, -1, 0)).toBeNull()
    expect(computeTotalTimeSpentSec(1, 0, 47)).toBe(107)
    expect(computeTotalTimeSpentSec(10, 420, 0)).toBe(180)
    expect(formatDurationSec(42)).toBe('42s')
    expect(formatDurationSec(107)).toBe('1m 47s')
    expect(formatDurationSec(3665)).toBe('1h 01m 05s')
  })
})
