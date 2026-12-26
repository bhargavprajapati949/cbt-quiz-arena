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
})
