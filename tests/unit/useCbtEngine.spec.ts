// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { useTestSessionStore } from '@/stores/testSession'
import { QuestionStatus, type QuizConfig } from '@/types'

const sampleQuiz: QuizConfig = {
  title: '  Engine Quiz  ',
  duration: 5,
  questions: [
    { id: 1, question: 'Q1', options: { A: '1', B: '2', C: '3' }, answer: 'B' },
    { id: 2, question: 'Q2', options: { A: 'Only' }, answer: 'A' },
    { id: 3, question: 'Q3', options: {}, answer: '' },
  ],
}

describe('useCbtEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-26T10:00:00Z'))
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
    setActivePinia(createPinia())
  })

  it('initializes tests with default/custom weights, shuffling, and trims titles', () => {
    const store = useTestSessionStore()
    const engine = useCbtEngine()

    engine.initializeTest(sampleQuiz, true, {
      marksPerQuestion: 4,
      negativeMarks: 10, // clamped to 4
      allowOtherOption: false,
      enableKeyboardShortcuts: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      strictExamClock: true,
    })

    expect(store.config.title).toBe('Engine Quiz')
    expect(store.config.marksPerQuestion).toBe(4)
    expect(store.config.negativeMarks).toBe(4)
    expect(store.config.allowOtherOption).toBe(false)
    expect(store.config.enableKeyboardShortcuts).toBe(true)
    expect(store.config.strictExamClock).toBe(true)
    expect(store.questions).toHaveLength(3)

    // Verify option shuffling preserved the answer key mapping
    const q1 = store.questions.find((q) => q.id === 1)!
    expect(q1.options[q1.answer]).toBe('2')

    // Invalid weights fallback to 1 / 0.25 and blank title omitted
    engine.initializeTest({ title: '   ', duration: 2, questions: sampleQuiz.questions }, false, {
      marksPerQuestion: 0,
      negativeMarks: -1,
    })
    expect(store.config.title).toBeUndefined()
    expect(store.config.marksPerQuestion).toBe(1)
    expect(store.config.negativeMarks).toBe(0.25)
  })

  it('tracks per-question time, discards unsaved responses on jump, and handles all CBT actions', () => {
    const store = useTestSessionStore()
    const engine = useCbtEngine()

    // Early no-op guards when no active question/attempt exists
    expect(engine.isFirstQuestion.value).toBe(true)
    engine.startQuestionTimer()
    engine.flushQuestionTime()
    engine.saveAndNext()
    engine.markForReviewAndNext()
    engine.clearResponse()
    engine.goToQuestion(-1)
    engine.goToQuestion(5)
    engine.previousQuestion()

    engine.initializeTest(sampleQuiz, true)
    // Before instructions dismissed, startQuestionTimer is a no-op and goToQuestion skips starting timer
    engine.startQuestionTimer()
    engine.goToQuestion(1)
    engine.goToQuestion(0)
    store.hasSeenInstructions = true
    engine.startQuestionTimer()
    vi.advanceTimersByTime(5000)
    engine.pauseQuestionTimer()
    expect(store.attempts[1].timeSpentSec).toBe(5)

    // Start again, select unsaved option on Q1, jump to Q3 -> Q1 discarded, Q3 becomes NOT_ANSWERED
    engine.startQuestionTimer()
    store.attempts[1].selectedOption = 'A'
    vi.advanceTimersByTime(2000)
    engine.goToQuestion(2)
    expect(store.attempts[1].selectedOption).toBeNull()
    expect(store.attempts[1].timeSpentSec).toBe(7)
    expect(store.attempts[3].status).toBe(QuestionStatus.NOT_ANSWERED)

    // On Q3 (last question), mark without response opens submit dialog & clears draft fields
    store.attempts[3].textResponse = '   '
    engine.markForReviewAndNext()
    expect(store.attempts[3].status).toBe(QuestionStatus.MARKED_FOR_REVIEW)
    expect(store.attempts[3].textResponse).toBeNull()
    expect(store.isSubmitDialogOpen).toBe(true)
    store.isSubmitDialogOpen = false

    // Previous to Q2, startQuestionTimer when activeQuestionId differs flushes previous question
    engine.previousQuestion()
    expect(store.currentIndex).toBe(1)
    store.attempts[2].selectedOption = 'A'
    engine.markForReviewAndNext()
    expect(store.attempts[2].status).toBe(QuestionStatus.ANSWERED_AND_MARKED)

    // Now on Q3, answer text and saveAndNext on last question opens submit dialog
    store.attempts[3].textResponse = 'My essay'
    engine.saveAndNext()
    expect(store.attempts[3].status).toBe(QuestionStatus.ANSWERED)
    expect(store.isSubmitDialogOpen).toBe(true)
    store.isSubmitDialogOpen = false

    // Blank saveAndNext on Q1 marks NOT_ANSWERED and advances
    engine.goToQuestion(0)
    engine.saveAndNext()
    expect(store.attempts[1].status).toBe(QuestionStatus.NOT_ANSWERED)
    expect(store.currentIndex).toBe(1)

    // Trigger startQuestionTimer mismatch flush directly
    store.currentIndex = 0
    engine.startQuestionTimer()

    // Clear response & discard test
    store.attempts[1].selectedOption = 'B'
    engine.clearResponse()
    expect(store.attempts[1].selectedOption).toBeNull()
    expect(store.attempts[1].status).toBe(QuestionStatus.NOT_ANSWERED)

    // Missing attempt guard inside clearUnsavedResponse / hasResponded
    const origAttempt = store.attempts[1]
    delete store.attempts[1]
    engine.goToQuestion(1)
    store.attempts[1] = origAttempt

    // Missing attempt guard inside flushQuestionTime
    engine.goToQuestion(0)
    delete store.attempts[1]
    engine.flushQuestionTime()
    store.attempts[1] = origAttempt

    engine.discardTest()
    expect(store.isActive).toBe(false)
  })

  it('guards startQuestionTimer when paused and resets pause telemetry on initializeTest', () => {
    const store = useTestSessionStore()
    const engine = useCbtEngine()

    engine.initializeTest(sampleQuiz, false)
    store.hasSeenInstructions = true
    store.isPaused = true
    store.pausedAt = Date.now()
    store.pauseCount = 2
    store.totalPausedSec = 45

    engine.startQuestionTimer()
    vi.advanceTimersByTime(15_000)
    engine.flushQuestionTime()
    expect(store.attempts[1].timeSpentSec ?? 0).toBe(0)

    engine.initializeTest(sampleQuiz, true)
    expect(store.isPaused).toBe(false)
    expect(store.pausedAt).toBeUndefined()
    expect(store.pauseCount).toBe(0)
    expect(store.totalPausedSec).toBe(0)
  })
})
