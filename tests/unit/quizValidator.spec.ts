import { describe, expect, it } from 'vitest'
import { parseJsonSyntax, validateQuizSchema } from '@/lib/quizValidator'
import { setLocale } from '@/i18n'

const baseQuestions = [
  { id: 1, question: 'Q1', options: { A: '1', B: '2' }, answer: 'B' },
  { id: 2, question: 'Q2', options: {}, answer: '' },
]

describe('parseJsonSyntax', () => {
  it('parses valid JSON cleanly', () => {
    const res = parseJsonSyntax('{"duration": 5, "questions": []}')
    expect(res.ok).toBe(true)
  })

  it('adds fence-removal hint when markdown code fences wrap JSON', () => {
    setLocale('en', { persist: false })
    const res = parseJsonSyntax('```json\n{"duration": 5}\n```')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error).toContain('markdown code fences')
    }

    const noFence = parseJsonSyntax('{bad json')
    expect(noFence.ok).toBe(false)
    if (!noFence.ok) {
      expect(noFence.error).not.toContain('markdown code fences')
    }
  })

  it('handles non-Error values thrown from JSON.parse', () => {
    setLocale('en', { persist: false })
    const origParse = JSON.parse
    JSON.parse = () => {
      throw 'non-error string'
    }
    try {
      const res = parseJsonSyntax('x')
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error).toContain('Unexpected syntax error')
    } finally {
      JSON.parse = origParse
    }
  })
})

describe('validateQuizSchema', () => {
  it('accepts valid default quiz, testName/name aliases, and normalizes optional fields', () => {
    const res = validateQuizSchema({
      title: '  Demo Maths  ',
      duration: 20,
      questions: [
        {
          id: 1,
          topic: '  Algebra ',
          explanation: '  Because 1+1=2 ',
          question: '1+1=?',
          options: { A: '1', B: '2' },
          answer: 'B',
        },
        { id: 'q2', question: 'Explain.', options: {}, answer: '' },
        { id: 'q3', question: 'Null answer.', options: {}, answer: null },
        { id: 'q4', question: 'Missing answer.', options: {} },
      ],
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.config.title).toBe('Demo Maths')
      expect(res.config.duration).toBe(20)
      expect(res.config.questions[0].topic).toBe('Algebra')
      expect(res.config.questions[0].explanation).toBe('Because 1+1=2')
      expect(res.config.questions[2].answer).toBe('')
      expect(res.config.questions[3].answer).toBe('')
    }

    const fromTestName = validateQuizSchema({ testName: '  Physics ', duration: 15, questions: baseQuestions })
    expect(fromTestName.ok && fromTestName.config.title).toBe('Physics')

    const fromName = validateQuizSchema({ name: '  Chem ', duration: 15, questions: baseQuestions })
    expect(fromName.ok && fromName.config.title).toBe('Chem')

    const blankTitle = validateQuizSchema({ title: '   ', duration: 15, questions: baseQuestions })
    expect(blankTitle.ok && blankTitle.config.title).toBeUndefined()
  })

  it('defaults non-positive or missing duration to 60', () => {
    const res = validateQuizSchema({ duration: 0, questions: baseQuestions })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.config.duration).toBe(60)
  })

  it('rejects missing/empty questions, duplicate ids, malformed items/options/answers, and answer mismatch', () => {
    setLocale('en', { persist: false })
    expect(validateQuizSchema(null).ok).toBe(false)
    expect(validateQuizSchema([]).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10 }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, questions: [] }).ok).toBe(false)

    // Non-object question item
    expect(validateQuizSchema({ duration: 10, questions: [null] }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, questions: [['arr']] }).ok).toBe(false)

    // Invalid id types / empty string
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: '   ', question: 'Q', options: {}, answer: '' }],
      }).ok
    ).toBe(false)
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: true, question: 'Q', options: {}, answer: '' }],
      }).ok
    ).toBe(false)

    // Invalid question text
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: 1, question: '   ', options: {}, answer: '' }],
      }).ok
    ).toBe(false)

    // Invalid options container
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: 1, question: 'Q', options: ['A'], answer: 'A' }],
      }).ok
    ).toBe(false)

    // Non-string option value
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: 1, question: 'Q', options: { A: 123 }, answer: 'A' }],
      }).ok
    ).toBe(false)

    // Non-string answer
    expect(
      validateQuizSchema({
        duration: 10,
        questions: [{ id: 1, question: 'Q', options: {}, answer: 42 }],
      }).ok
    ).toBe(false)

    const dup = validateQuizSchema({
      duration: 10,
      questions: [
        { id: 1, question: 'A', options: { A: '1' }, answer: 'A' },
        { id: '1', question: 'B', options: { A: '1' }, answer: 'A' },
      ],
    })
    expect(dup.ok).toBe(false)

    const mismatch = validateQuizSchema({
      duration: 10,
      questions: [{ id: 1, question: 'A', options: { A: '1', B: '2' }, answer: 'C' }],
    })
    expect(mismatch.ok).toBe(false)
  })

  it('validates quiz-level marksPerQuestion and negativeMarks strictly', () => {
    setLocale('en', { persist: false })
    const valid = validateQuizSchema({
      duration: 10,
      marksPerQuestion: 4,
      negativeMarks: 1,
      questions: baseQuestions,
    })
    expect(valid.ok).toBe(true)
    if (valid.ok) {
      expect(valid.config.marksPerQuestion).toBe(4)
      expect(valid.config.negativeMarks).toBe(1)
    }

    expect(
      validateQuizSchema({ duration: 10, marksPerQuestion: 2, negativeMarks: 2, questions: baseQuestions }).ok
    ).toBe(true)
    expect(validateQuizSchema({ duration: 10, marksPerQuestion: 0.1, questions: baseQuestions }).ok).toBe(true)

    expect(validateQuizSchema({ duration: 10, marksPerQuestion: 0, questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, marksPerQuestion: -2, questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, marksPerQuestion: 101, questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, marksPerQuestion: '4', questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, negativeMarks: 0, questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, negativeMarks: -0.25, questions: baseQuestions }).ok).toBe(false)
    expect(validateQuizSchema({ duration: 10, negativeMarks: 2, questions: baseQuestions }).ok).toBe(false)
    expect(
      validateQuizSchema({ duration: 10, marksPerQuestion: 2, negativeMarks: 2.5, questions: baseQuestions }).ok
    ).toBe(false)
  })

  it('localizes validation error messages when locale switches to Gujarati or Hindi', () => {
    setLocale('gu', { persist: false })
    const guErr = validateQuizSchema({ duration: 10, negativeMarks: 0, questions: baseQuestions })
    expect(guErr.ok).toBe(false)
    if (!guErr.ok) expect(guErr.error).toContain('અમાન્ય')

    setLocale('hi', { persist: false })
    const hiErr = validateQuizSchema({ duration: 10, negativeMarks: 0, questions: baseQuestions })
    expect(hiErr.ok).toBe(false)
    if (!hiErr.ok) expect(hiErr.error).toContain('अमान्य')

    setLocale('en', { persist: false })
  })
})
