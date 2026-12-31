// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  buildAiFeedbackMarkdown,
  copyAiFeedbackMarkdown,
  downloadAiFeedbackMarkdown,
} from '@/lib/exportAiReport'
import { QuestionStatus, type RawQuestion } from '@/types'

describe('buildAiFeedbackMarkdown', () => {
  it('includes custom marking scheme, overtime stats, and English headings', () => {
    const questions: RawQuestion[] = [
      { id: 1, topic: 'Maths', question: '2+2?', options: { A: '3', B: '4' }, answer: 'B', explanation: 'Sum is 4.' },
      { id: 2, topic: 'Maths', question: '5+5?', options: { A: '10', B: '11' }, answer: 'A' },
      { id: 3, topic: 'Writing', question: 'Explain.', options: {}, answer: '' },
    ]
    const attempts = {
      1: { questionId: 1, selectedOption: 'B', textResponse: null, status: QuestionStatus.ANSWERED, timeSpentSec: 12 },
      2: { questionId: 2, selectedOption: 'B', textResponse: null, status: QuestionStatus.ANSWERED_AND_MARKED, timeSpentSec: 25 },
      3: { questionId: 3, selectedOption: null, textResponse: 'My answer', status: QuestionStatus.ANSWERED, manualScore: 2.5 },
    }

    const md = buildAiFeedbackMarkdown({
      config: {
        title: 'JEE Mock',
        duration: 10,
        enableNegativeMarking: true,
        marksPerQuestion: 4,
        negativeMarks: 1,
      },
      questions,
      attempts,
      timeRemainingSec: 0,
      overtimeSec: 75,
      wasPausedOrResumed: true,
    })

    expect(md).toContain('# Quiz Performance Summary')
    expect(md).toContain('- **Marking Scheme:** +4 correct / -1 incorrect / 0 unattempted')
    expect(md).toContain('- **Final Score:** 5.50 / 12 (45.8%)')
    expect(md).toContain('- **Time Spent:** 11m 15s (incl. 1m 15s overtime)')
    expect(md).toContain('- **Overtime Used:** 1m 15s')
    expect(md).toContain('- **Timer Note:** Paused / resumed')
    expect(md).toContain('[CORRECT] (+4)')
    expect(md).toContain('[INCORRECT] (-1) · Marked for Review')
    expect(md).toContain('[SUBJECTIVE / MANUAL] (2.5 / 4)')
    expect(md).toContain('**Explanation:** Sum is 4.')
    expect(md).not.toContain('Slowest Questions')
  })

  it('shows no negative marking cleanly when disabled and covers OTHER/unattempted/topicless/no-MCQ branches', () => {
    const questions: RawQuestion[] = [
      { id: 1, question: '1+1?', options: { A: '1', B: '2' }, answer: 'B' },
      { id: 2, question: 'Skipped?', options: { A: 'Yes', B: 'No' }, answer: 'A' },
      { id: 3, question: 'Skipped bare?', options: { A: '' }, answer: 'Z' },
      { id: 4, question: 'Custom?', options: { A: 'One' }, answer: 'A' },
      { id: 5, question: 'Selected bare?', options: { A: '' }, answer: 'Z' },
    ]
    const md = buildAiFeedbackMarkdown(
      {
        config: { duration: 0, enableNegativeMarking: false, marksPerQuestion: 2, negativeMarks: 0.5 },
        questions,
        attempts: {
          1: { questionId: 1, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED },
          4: { questionId: 4, selectedOption: 'OTHER', textResponse: 'My custom', status: QuestionStatus.ANSWERED },
          5: { questionId: 5, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED },
        },
      },
      new Date(2026, 0, 1, 8, 5)
    )
    expect(md).toContain('- **Test Name:** Quiz')
    expect(md).toContain('- **Marking Scheme:** +2 correct / No negative marking')
    expect(md).toContain('[INCORRECT] (0)')
    expect(md).toContain('**Student Answer:** None (Unattempted)')
    expect(md).toContain('**Correct Answer:** A (Yes)')
    expect(md).toContain('**Correct Answer:** Z\n')
    expect(md).toContain('**Student Answer (Other (Custom Text)):** My custom')
    expect(md).toContain('**Reference Answer Key:** A')
    expect(md).toContain('**Student Answer:** A\n')

    const noMcqMd = buildAiFeedbackMarkdown({
      config: { title: 'Essay', duration: 15, enableNegativeMarking: false },
      questions: [{ id: 1, topic: 'Essays', question: 'Write.', options: {}, answer: '' }],
      attempts: {
        1: { questionId: 1, selectedOption: null, textResponse: 'Hi', status: QuestionStatus.ANSWERED },
      },
      timeRemainingSec: 300,
    })
    expect(noMcqMd).toContain('N/A (no MCQs attempted)')
    expect(noMcqMd).toContain('No MCQs attempted')
    expect(noMcqMd).toContain('**Time Spent:** 10m 0s')

    const missingTimeMd = buildAiFeedbackMarkdown({
      config: { title: 'NoTime', duration: 15, enableNegativeMarking: false },
      questions: [{ id: 1, question: 'Q', options: {}, answer: '' }],
      attempts: {},
      timeRemainingSec: -1,
    })
    expect(missingTimeMd).toContain('- **Duration Configured:** 15 min')
    expect(missingTimeMd).not.toContain('- **Time Spent:**')
    expect(missingTimeMd).toContain('Incorrect: None | Unattempted: Q1 | Marked for Review: None')

    const telemetryMd = buildAiFeedbackMarkdown({
      config: { title: 'Paused Test', duration: 10, enableNegativeMarking: false },
      questions: [{ id: 1, question: 'Q', options: {}, answer: '' }],
      attempts: {},
      wasPausedOrResumed: true,
      pauseCount: 2,
      totalPausedSec: 195,
    })
    expect(telemetryMd).toContain('- **Timer Note:** Paused 2× (total 3m 15s) / resumed')

    const countOnlyMd = buildAiFeedbackMarkdown({
      config: { title: 'Paused Quick', duration: 10, enableNegativeMarking: false },
      questions: [{ id: 1, question: 'Q', options: {}, answer: '' }],
      attempts: {},
      wasPausedOrResumed: true,
      pauseCount: 1,
      totalPausedSec: 0,
    })
    expect(countOnlyMd).toContain('- **Timer Note:** Paused 1× / resumed')
  })

  it('downloads Markdown file and copies Markdown to clipboard', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-md')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const input = {
      config: { title: 'Export Test', duration: 5, enableNegativeMarking: true },
      questions: [{ id: 1, question: 'Q?', options: { A: '1' }, answer: 'A' }],
      attempts: { 1: { questionId: 1, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED } },
    }

    downloadAiFeedbackMarkdown(input)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-md')

    await copyAiFeedbackMarkdown(input)
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('# Quiz Performance Summary')

    clickSpy.mockRestore()
  })
})
