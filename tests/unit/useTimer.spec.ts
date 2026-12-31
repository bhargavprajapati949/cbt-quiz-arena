// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { QuestionStatus } from '@/types'

const pushMock = vi.fn()
const saveOrUpdateMock = vi.fn().mockResolvedValue({ saved: true, prunedCount: 0 })

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
}))

vi.mock('@/stores/quizHistory', () => ({
  createAttemptId: () => 'attempt-mock',
  useQuizHistoryStore: () => ({
    saveOrUpdateAttempt: saveOrUpdateMock,
  }),
}))

const mountTimer = async () => {
  const { useTimer } = await import('@/composables/useTimer')
  let timerApi!: ReturnType<typeof useTimer>
  const Comp = defineComponent({
    setup() {
      timerApi = useTimer()
      return () => null
    },
  })
  const host = document.createElement('div')
  const app = createApp(Comp)
  app.use(createPinia())
  app.mount(host)
  setActivePinia(app.config.globalProperties.$pinia)
  return { app, timerApi }
}

describe('useTimer', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-26T10:00:00Z'))
    pushMock.mockClear()
    saveOrUpdateMock.mockClear()
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
  })

  it('handles flexible pause on fresh boot, overtime continuation, non-stacking Time Up, and cleanup', async () => {
    const { useTestSessionStore } = await import('@/stores/testSession')
    const { app, timerApi } = await mountTimer()
    const store = useTestSessionStore()

    // Inactive guard
    timerApi.startTimer()

    store.isActive = true
    store.isCompleted = false
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: true, strictExamClock: false }
    store.questions = [{ id: 1, question: 'Q', options: { A: '1' }, answer: 'A' }]
    store.attempts = { 1: { questionId: 1, selectedOption: null, textResponse: null, status: QuestionStatus.NOT_ANSWERED } }
    store.timeRemainingSec = 30
    store.endsAt = Date.now() - 10_000 // stale past deadline from closed tab

    // Fresh load in flexible mode restores exact remainingSec & marks wasPausedOrResumed
    timerApi.startTimer()
    expect(store.wasPausedOrResumed).toBe(true)
    expect(store.timeRemainingSec).toBe(30)

    // Calling startTimer again clears existing interval
    timerApi.startTimer()

    // While submit dialog is open, reaching 00:00 does NOT open Time's Up!
    store.isSubmitDialogOpen = true
    vi.advanceTimersByTime(31_000)
    expect(store.timeRemainingSec).toBe(0)
    expect(store.isTimeUpDialogOpen).toBe(false)

    // Closing submit dialog and calling startTimer with no endsAt triggers Time's Up!
    store.isSubmitDialogOpen = false
    timerApi.startTimer()
    expect(store.isTimeUpDialogOpen).toBe(true)

    // Calling visibilitychange while Time's Up dialog is open is ignored
    document.dispatchEvent(new Event('visibilitychange'))
    expect(store.isTimeUpDialogOpen).toBe(true)

    // Continue in overtime from 0
    timerApi.continueInOvertime()
    expect(store.overtimeAccepted).toBe(true)
    vi.advanceTimersByTime(15_000)
    expect(store.overtimeSec).toBe(15)

    // Focus triggers sync (and ignored when completed)
    window.dispatchEvent(new Event('focus'))

    // Fresh timer with endsAt undefined and timeRemainingSec > 0 initializes endsAt
    store.overtimeAccepted = false
    store.timeRemainingSec = 10
    store.endsAt = undefined
    timerApi.startTimer()
    expect(store.endsAt).toBeDefined()

    // Back to overtime for continueInOvertime when overtimeSec > 0
    store.timeRemainingSec = 0
    store.overtimeAccepted = true
    store.overtimeSec = 15
    timerApi.continueInOvertime()
    expect(store.overtimeSec).toBe(15)

    // Submit test (with missing currentAttemptId generates one) and verify idempotence
    store.currentAttemptId = null
    await timerApi.submitTest()
    expect(store.isCompleted).toBe(true)
    expect(store.currentAttemptId).toBe('attempt-mock')
    expect(saveOrUpdateMock).toHaveBeenCalledTimes(1)
    expect(pushMock).toHaveBeenCalledWith('/result')
    window.dispatchEvent(new Event('focus'))
    await timerApi.submitTest()
    expect(saveOrUpdateMock).toHaveBeenCalledTimes(1)

    app.unmount()
  })

  it('handles fresh-boot flexible overtime & time-up stale deadlines, and strict auto-submit', async () => {
    // 1) Fresh boot with overtimeAccepted + stale endsAt
    let mounted = await mountTimer()
    const { useTestSessionStore } = await import('@/stores/testSession')
    let store = useTestSessionStore()
    store.isActive = true
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: false, strictExamClock: false }
    store.timeRemainingSec = 0
    store.overtimeSec = 20
    store.overtimeAccepted = true
    store.endsAt = Date.now() - 999_000
    mounted.timerApi.startTimer()
    expect(store.overtimeSec).toBe(20)
    mounted.app.unmount()

    // 2) Fresh boot with overtimeAccepted and NO endsAt
    vi.resetModules()
    mounted = await mountTimer()
    store = (await import('@/stores/testSession')).useTestSessionStore()
    store.isActive = true
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: false, strictExamClock: false }
    store.timeRemainingSec = 0
    store.overtimeSec = 10
    store.overtimeAccepted = true
    store.endsAt = undefined
    mounted.timerApi.startTimer()
    expect(store.overtimeSec).toBe(10)
    mounted.app.unmount()

    // 3) Fresh boot with timeRemainingSec <= 0, undecided, stale endsAt -> opens Time's Up!
    vi.resetModules()
    mounted = await mountTimer()
    store = (await import('@/stores/testSession')).useTestSessionStore()
    store.isActive = true
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: false, strictExamClock: false }
    store.timeRemainingSec = 0
    store.overtimeAccepted = false
    store.endsAt = Date.now() - 5000
    mounted.timerApi.startTimer()
    expect(store.isTimeUpDialogOpen).toBe(true)
    mounted.app.unmount()

    // 4) Strict exam clock auto-submits immediately on expiry without overtime
    vi.resetModules()
    mounted = await mountTimer()
    store = (await import('@/stores/testSession')).useTestSessionStore()
    store.currentAttemptId = 'existing-id'
    store.isActive = true
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: true, strictExamClock: true }
    store.timeRemainingSec = 5
    store.endsAt = Date.now() + 5000
    mounted.timerApi.startTimer()
    vi.advanceTimersByTime(6000)
    await Promise.resolve()
    expect(store.isCompleted).toBe(true)
    expect(store.currentAttemptId).toBe('existing-id')
    expect(saveOrUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ overtimeSec: 0 }))
    mounted.app.unmount()
  })

  it('handles explicit pauseTest, resumeTest, overtime pause, 00:00 race, guards, and backward clock clamp', async () => {
    const { useTestSessionStore } = await import('@/stores/testSession')
    const { app, timerApi } = await mountTimer()
    const store = useTestSessionStore()

    // Early no-op when inactive or strict mode
    timerApi.pauseTest()
    timerApi.resumeTest()

    store.isActive = true
    store.isCompleted = false
    store.hasSeenInstructions = true
    store.config = { duration: 1, enableNegativeMarking: false, strictExamClock: true }
    store.timeRemainingSec = 30
    timerApi.pauseTest()
    expect(store.isPaused).toBe(false)

    // Flexible mode pause/resume
    store.config.strictExamClock = false
    store.questions = [{ id: 1, question: 'Q', options: { A: '1' }, answer: 'A' }]
    store.attempts = { 1: { questionId: 1, selectedOption: 'A', textResponse: null, status: QuestionStatus.NOT_ANSWERED } }
    store.timeRemainingSec = 40
    store.endsAt = Date.now() + 40_000
    timerApi.startTimer()

    vi.advanceTimersByTime(10_000)
    store.isInstructionsOpen = true
    store.isSubmitDialogOpen = true
    timerApi.pauseTest()
    expect(store.isPaused).toBe(true)
    expect(store.pauseCount).toBe(1)
    expect(store.isInstructionsOpen).toBe(false)
    expect(store.isSubmitDialogOpen).toBe(false)
    expect(store.endsAt).toBeUndefined()
    expect(store.timeRemainingSec).toBe(30)
    expect(store.attempts[1].selectedOption).toBe('A') // unsaved selection preserved

    // Second pauseTest while already paused is a no-op
    timerApi.pauseTest()
    expect(store.pauseCount).toBe(1)

    // Advancing clock + visibility/focus while paused does NOT deduct time
    vi.advanceTimersByTime(60_000)
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    timerApi.startTimer()
    expect(store.timeRemainingSec).toBe(30)

    // Resume accumulates totalPausedSec (60s) and restores endsAt
    timerApi.resumeTest()
    expect(store.isPaused).toBe(false)
    expect(store.pausedAt).toBeUndefined()
    expect(store.totalPausedSec).toBe(60)
    expect(store.endsAt).toBe(Date.now() + 30_000)

    // Calling resumeTest when not paused is a no-op
    timerApi.resumeTest()

    // Backward system clock while paused clamps delta >= 0
    timerApi.pauseTest()
    store.pausedAt = Date.now() + 50_000
    timerApi.resumeTest()
    expect(store.totalPausedSec).toBe(60)

    // Race at 00:00:00 -> pauseTest syncs first, opens Time's Up!, and aborts pause
    store.endsAt = Date.now() - 1000
    timerApi.pauseTest()
    expect(store.isTimeUpDialogOpen).toBe(true)
    expect(store.isPaused).toBe(false)

    // Overtime pause & resume freezes +MM:SS cleanly
    timerApi.continueInOvertime()
    vi.advanceTimersByTime(12_000)
    timerApi.pauseTest()
    expect(store.isPaused).toBe(true)
    expect(store.overtimeSec).toBe(12)
    expect(store.pauseCount).toBe(3)
    vi.advanceTimersByTime(20_000)
    expect(store.overtimeSec).toBe(12)

    // Submitting while paused flushes ongoing pause duration (20s) and clears pause flags
    await timerApi.submitTest()
    expect(store.isPaused).toBe(false)
    expect(store.pausedAt).toBeUndefined()
    expect(store.totalPausedSec).toBe(80)
    expect(saveOrUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pauseCount: 3,
        totalPausedSec: 80,
        wasPausedOrResumed: true,
        overtimeSec: 12,
      })
    )

    app.unmount()
  })
})
