// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import { nextTick } from 'vue'
import { QuestionStatus } from '@/types'

const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockReturnValue({ matches }),
  })
}

describe('testSession store', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    document.documentElement.classList.remove('dark')
    mockMatchMedia(false)
    const pinia = createPinia()
    pinia.use(piniaPluginPersistedstate)
    setActivePinia(pinia)
  })

  it('tracks sessionStats, rehydrates valid/malformed/missing snapshots, and clears session', async () => {
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('fontScale', 'lg')
    localStorage.setItem('testSession', JSON.stringify({ isActive: false }))

    const { useTestSessionStore } = await import('@/stores/testSession')
    const store = useTestSessionStore()
    store.isActive = false
    store.isActive = true
    await nextTick()
    expect(store.isDarkMode).toBe(true)
    expect(store.fontScale).toBe('lg')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    store.questions = [
      { id: 1, question: '1', options: { A: 'a' }, answer: 'A' },
      { id: 2, question: '2', options: { A: 'a' }, answer: 'A' },
      { id: 3, question: '3', options: { A: 'a' }, answer: 'A' },
      { id: 4, question: '4', options: { A: 'a' }, answer: 'A' },
      { id: 5, question: '5', options: { A: 'a' }, answer: 'A' },
      { id: 6, question: '6', options: { A: 'a' }, answer: 'A' },
    ]
    store.attempts = {
      1: { questionId: 1, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED },
      2: { questionId: 2, selectedOption: 'A', textResponse: null, status: QuestionStatus.ANSWERED_AND_MARKED },
      3: { questionId: 3, selectedOption: null, textResponse: null, status: QuestionStatus.MARKED_FOR_REVIEW },
      4: { questionId: 4, selectedOption: null, textResponse: null, status: QuestionStatus.NOT_ANSWERED },
      5: { questionId: 5, selectedOption: null, textResponse: null, status: QuestionStatus.NOT_VISITED },
    }
    expect(store.sessionStats).toEqual({
      answered: 2,
      answeredOnly: 1,
      answeredAndMarked: 1,
      notAnswered: 1,
      markedForReview: 1,
      notVisited: 2,
      unattempted: 4,
    })

    // Rehydrate valid snapshot + light/sm prefs
    localStorage.setItem(
      'testSession',
      JSON.stringify({
        currentAttemptId: 'att-1',
        isActive: true,
        isCompleted: false,
        hasSeenInstructions: true,
        wasPausedOrResumed: true,
        isPaused: true,
        pausedAt: 99999,
        pauseCount: 2,
        totalPausedSec: 45,
        endsAt: 123456,
        config: { title: 'Saved', duration: 10, enableNegativeMarking: true },
        questions: [{ id: 1, question: 'Q', options: {}, answer: '' }],
        attempts: { 1: { questionId: 1, selectedOption: null, textResponse: 'x', status: QuestionStatus.ANSWERED } },
        currentIndex: 0,
        timeRemainingSec: 300,
        overtimeSec: 12,
        overtimeAccepted: true,
      })
    )
    localStorage.setItem('theme', 'light')
    localStorage.setItem('fontScale', 'sm')
    store.rehydrateFromStorage()
    expect(store.currentAttemptId).toBe('att-1')
    expect(store.isPaused).toBe(true)
    expect(store.pausedAt).toBe(99999)
    expect(store.pauseCount).toBe(2)
    expect(store.totalPausedSec).toBe(45)
    expect(store.overtimeSec).toBe(12)
    expect(store.isDarkMode).toBe(false)
    expect(store.fontScale).toBe('sm')

    // Rehydrate snapshot with minimal/invalid fields
    localStorage.setItem(
      'testSession',
      JSON.stringify({
        currentAttemptId: 99,
        endsAt: 'bad',
        overtimeSec: -5,
        pausedAt: 'bad',
        pauseCount: -1,
        totalPausedSec: -3,
      })
    )
    store.rehydrateFromStorage()
    expect(store.currentAttemptId).toBeNull()
    expect(store.endsAt).toBeUndefined()
    expect(store.overtimeSec).toBe(0)
    expect(store.pausedAt).toBeUndefined()
    expect(store.pauseCount).toBe(0)
    expect(store.totalPausedSec).toBe(0)

    // Malformed JSON ignored safely
    localStorage.setItem('testSession', '{bad json')
    store.rehydrateFromStorage()

    // Missing snapshot resets defaults
    localStorage.removeItem('testSession')
    store.rehydrateFromStorage()
    expect(store.isActive).toBe(false)

    // clearSession removes persisted key and resets pause fields
    store.isPaused = true
    store.pausedAt = 12345
    store.pauseCount = 3
    store.totalPausedSec = 90
    localStorage.setItem('testSession', '{}')
    store.clearSession()
    expect(localStorage.getItem('testSession')).toBeNull()
    expect(store.isPaused).toBe(false)
    expect(store.pausedAt).toBeUndefined()
    expect(store.pauseCount).toBe(0)
    expect(store.totalPausedSec).toBe(0)

    // Trigger fontScale watcher with persistence enabled (flush 'sm' first so 'lg' triggers a change)
    await nextTick()
    expect(localStorage.getItem('fontScale')).toBe('sm')
    store.fontScale = 'lg'
    await nextTick()
    expect(localStorage.getItem('fontScale')).toBe('lg')
  })

  it('respects disablePreferencePersistence and catches localStorage exceptions gracefully', async () => {
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('fontScale', 'lg')
    const mod = await import('@/stores/testSession')
    mod.disablePreferencePersistence()
    const store = mod.useTestSessionStore()
    expect(store.isDarkMode).toBe(false)
    expect(store.fontScale).toBe('md')
    store.fontScale = 'sm'
    store.isDarkMode = true
    await Promise.resolve()
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(localStorage.getItem('fontScale')).toBe('lg')

    // Storage throwing on get/set/remove
    vi.resetModules()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const origGet = Storage.prototype.getItem
    const origSet = Storage.prototype.setItem
    const origRem = Storage.prototype.removeItem
    Storage.prototype.getItem = () => {
      throw new Error('denied')
    }
    Storage.prototype.setItem = () => {
      throw new Error('quota')
    }
    Storage.prototype.removeItem = () => {
      throw new Error('denied')
    }
    try {
      setActivePinia(createPinia())
      const m2 = await import('@/stores/testSession')
      const s2 = m2.useTestSessionStore()
      s2.clearSession()
      s2.isDarkMode = true
      await Promise.resolve()
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      Storage.prototype.getItem = origGet
      Storage.prototype.setItem = origSet
      Storage.prototype.removeItem = origRem
      warnSpy.mockRestore()
    }
  })
})
