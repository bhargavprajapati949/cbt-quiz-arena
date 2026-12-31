// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, nextTick, reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'

const routeMock = reactive<{ name: string | undefined }>({ name: 'home' })
const replaceMock = vi.fn().mockResolvedValue(undefined)
const rehydrateHistoryMock = vi.fn().mockResolvedValue(undefined)
const flushQuestionTimeMock = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => routeMock,
  useRouter: () => ({ replace: replaceMock }),
}))

vi.mock('@/stores/quizHistory', () => ({
  useQuizHistoryStore: () => ({
    rehydrateFromStorage: rehydrateHistoryMock,
  }),
}))

vi.mock('@/composables/useCbtEngine', () => ({
  useCbtEngine: () => ({
    flushQuestionTime: flushQuestionTimeMock,
  }),
}))

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = []
  onmessage: ((ev: MessageEvent) => void) | null = null
  closed = false
  constructor(public name: string) {
    FakeBroadcastChannel.instances.push(this)
  }
  postMessage(data: unknown) {
    for (const inst of FakeBroadcastChannel.instances) {
      if (inst !== this && inst.name === this.name && !inst.closed) {
        inst.onmessage?.({ data } as MessageEvent)
      }
    }
  }
  close() {
    this.closed = true
  }
}

const mountLock = async () => {
  const { useSingleTabLock } = await import('@/composables/useSingleTabLock')
  let lockApi!: ReturnType<typeof useSingleTabLock>
  const Comp = defineComponent({
    setup() {
      lockApi = useSingleTabLock()
      return () => null
    },
  })
  const host = document.createElement('div')
  const app = createApp(Comp)
  app.use(createPinia())
  app.mount(host)
  setActivePinia(app.config.globalProperties.$pinia)
  await Promise.resolve()
  return { app, lockApi }
}

describe('useSingleTabLock', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-26T10:00:00Z'))
    localStorage.clear()
    routeMock.name = 'home'
    replaceMock.mockClear()
    rehydrateHistoryMock.mockClear()
    flushQuestionTimeMock.mockClear()
    FakeBroadcastChannel.instances = []
    ;(globalThis as unknown as { BroadcastChannel: unknown }).BroadcastChannel = FakeBroadcastChannel
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
  })

  it('handles owner claim, heartbeat, PING/PONG, CLAIM/FLUSH_ACK/RELEASE, takeover routing, and unmount', async () => {
    const first = await mountLock()
    const { useTestSessionStore } = await import('@/stores/testSession')
    const store = useTestSessionStore()
    store.config.title = '  Tab Quiz '
    store.isActive = true
    store.isCompleted = false
    store.hasSeenInstructions = true
    store.endsAt = Date.now() + 30_000
    await nextTick()
    vi.advanceTimersByTime(2500)
    expect(first.lockApi.status.value).toBe('owner')

    // Peer responds to PING / sends CLAIM / sends RELEASE
    const peer = new FakeBroadcastChannel('cbt-quiz-arena-tab-lock')
    const received: unknown[] = []
    peer.onmessage = (ev) => received.push(ev.data)

    // Ignore malformed channel message
    peer.postMessage(null)
    // PING triggers PONG from owner
    peer.postMessage({ type: 'PING', from: 'peer-1' })
    expect(received.some((m) => (m as { type: string }).type === 'PONG')).toBe(true)

    // CLAIM displaces owner and flushes remaining time (both positive remaining & overtime branches)
    store.config.strictExamClock = false
    store.overtimeAccepted = true
    store.endsAt = Date.now() - 9000
    peer.postMessage({ type: 'CLAIM', from: 'peer-1', info: { tabId: 'peer-1', route: 'test', ts: Date.now() } })
    expect(first.lockApi.status.value).toBe('displaced')
    expect(store.overtimeSec).toBe(9)
    expect(flushQuestionTimeMock).toHaveBeenCalled()

    // While displaced: ignore self CLAIM/RELEASE, update on other CLAIM, ignore malformed/non-string storage events
    peer.postMessage({ type: 'CLAIM', from: 'peer-2', info: { tabId: 'peer-2', route: 'test', ts: Date.now() } })
    expect(first.lockApi.otherTabInfo.value?.tabId).toBe('peer-2')
    peer.postMessage({ type: 'RELEASE', from: 'wrong-id' })
    expect(first.lockApi.otherTabClosed.value).toBe(false)
    peer.postMessage({ type: 'RELEASE', from: 'peer-2' })
    expect(first.lockApi.otherTabClosed.value).toBe(true)
    window.dispatchEvent(new StorageEvent('storage', { key: 'activeTabLock', newValue: JSON.stringify({ tabId: 123 }) }))

    // keepOtherTab marks stayInactiveChosen
    first.lockApi.keepOtherTab()
    expect(first.lockApi.stayInactiveChosen.value).toBe(true)

    // takeOver when previous route was 'test' and session active -> routes to /test
    routeMock.name = 'home'
    store.config.strictExamClock = false
    store.endsAt = Date.now() + 20_000
    localStorage.setItem(
      'testSession',
      JSON.stringify({
        isActive: true,
        isCompleted: false,
        hasSeenInstructions: true,
        endsAt: Date.now() + 20_000,
        config: { duration: 1, enableNegativeMarking: true, strictExamClock: false },
        questions: [],
        attempts: {},
      })
    )
    const takeOverPromise = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await takeOverPromise
    expect(first.lockApi.status.value).toBe('owner')
    expect(replaceMock).toHaveBeenCalledWith({ name: 'test' })

    // Reclaim on result/test route edge cases via takeOver
    replaceMock.mockClear()
    routeMock.name = 'result'
    localStorage.setItem('testSession', JSON.stringify({ isActive: false, isCompleted: false }))
    let p = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await p
    expect(replaceMock).toHaveBeenCalledWith({ name: 'home' })

    replaceMock.mockClear()
    localStorage.setItem('testSession', JSON.stringify({ isActive: true, isCompleted: false }))
    p = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await p
    expect(replaceMock).toHaveBeenCalledWith({ name: 'test' })

    replaceMock.mockClear()
    routeMock.name = 'test'
    localStorage.setItem('testSession', JSON.stringify({ isActive: false, isCompleted: false }))
    p = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await p
    expect(replaceMock).toHaveBeenCalledWith({ name: 'home' })

    replaceMock.mockClear()
    localStorage.setItem('testSession', JSON.stringify({ isActive: true, isCompleted: true }))
    p = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await p
    expect(replaceMock).toHaveBeenCalledWith({ name: 'result' })

    // Route name undefined fallback on lock metadata
    routeMock.name = undefined
    await nextTick()

    // Storage events: displace, update while blocked, clear while blocked, malformed JSON
    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: null }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'activeTabLock', newValue: '{bad' }))
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'activeTabLock',
        newValue: JSON.stringify({ tabId: 'ext-1', route: 'home', ts: Date.now() }),
      })
    )
    expect(first.lockApi.status.value).toBe('displaced')
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'activeTabLock',
        newValue: JSON.stringify({ tabId: 'ext-2', route: 'result', ts: Date.now() }),
      })
    )
    expect(first.lockApi.otherTabInfo.value?.tabId).toBe('ext-2')
    window.dispatchEvent(new StorageEvent('storage', { key: 'activeTabLock', newValue: null }))
    expect(first.lockApi.otherTabClosed.value).toBe(true)

    // Re-claim, set positive remaining endsAt, and unmount to trigger pagehide flush (deltaMs > 0)
    p = first.lockApi.takeOver()
    vi.advanceTimersByTime(300)
    await p
    store.isActive = true
    store.isCompleted = false
    store.hasSeenInstructions = true
    store.endsAt = Date.now() + 10_000
    first.app.unmount()
    expect(store.timeRemainingSec).toBe(10)
    expect(store.overtimeSec).toBe(0)
  })

  it('covers stale lock reclaim, malformed non-object lock, live PONG blocking, fresh-no-PONG blocking, and fallback when BroadcastChannel/crypto/storage throw', async () => {
    // 0) Malformed non-object JSON shape (valid JSON, invalid lock shape -> line 47)
    localStorage.setItem('activeTabLock', JSON.stringify({ tabId: 123, ts: 'bad' }))
    let m = await mountLock()
    expect(m.lockApi.status.value).toBe('owner')
    m.app.unmount()

    // 1) Stale lock -> reclaims silently
    vi.resetModules()
    localStorage.setItem('activeTabLock', JSON.stringify({ tabId: 'dead-tab', route: 'home', ts: Date.now() - 10_000 }))
    m = await mountLock()
    vi.advanceTimersByTime(300)
    await Promise.resolve()
    expect(m.lockApi.status.value).toBe('owner')
    m.app.unmount()

    // 2) Live PONG blocks immediately
    vi.resetModules()
    localStorage.setItem('activeTabLock', JSON.stringify({ tabId: 'live-tab', route: 'test', ts: Date.now() }))
    const responder = new FakeBroadcastChannel('cbt-quiz-arena-tab-lock')
    responder.onmessage = (ev) => {
      if ((ev.data as { type: string }).type === 'PING') {
        responder.postMessage({
          type: 'PONG',
          to: (ev.data as { from: string }).from,
          info: { tabId: 'live-tab', route: 'test', quizTitle: 'Live', ts: Date.now() },
        })
      }
      if ((ev.data as { type: string }).type === 'CLAIM') {
        responder.postMessage({
          type: 'FLUSH_ACK',
          to: (ev.data as { from: string }).from,
          from: 'live-tab',
        })
      }
    }
    m = await mountLock()
    await Promise.resolve()
    await Promise.resolve()
    expect(m.lockApi.status.value).toBe('blocked')
    // Takeover receives immediate FLUSH_ACK
    await m.lockApi.takeOver()
    expect(m.lockApi.status.value).toBe('owner')
    m.app.unmount()

    // 3) Fresh lock without PONG still blocks
    vi.resetModules()
    FakeBroadcastChannel.instances = []
    localStorage.setItem('activeTabLock', JSON.stringify({ tabId: 'quiet-tab', route: 123, quizTitle: 'Q', ts: Date.now() }))
    m = await mountLock()
    vi.advanceTimersByTime(300)
    await Promise.resolve()
    expect(m.lockApi.status.value).toBe('blocked')
    m.app.unmount()

    // 4) Malformed lock + BroadcastChannel unavailable + crypto.randomUUID missing + storage throws
    vi.resetModules()
    const origBC = (globalThis as unknown as { BroadcastChannel: unknown }).BroadcastChannel
    ;(globalThis as unknown as { BroadcastChannel: unknown }).BroadcastChannel = undefined
    const origUuid = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    const origSet = Storage.prototype.setItem
    const origGet = Storage.prototype.getItem
    const origRem = Storage.prototype.removeItem
    Storage.prototype.getItem = () => {
      throw new Error('blocked')
    }
    Storage.prototype.setItem = () => {
      throw new Error('blocked')
    }
    Storage.prototype.removeItem = () => {
      throw new Error('blocked')
    }
    try {
      m = await mountLock()
      expect(m.lockApi.status.value).toBe('owner')
      await m.lockApi.takeOver()
      m.app.unmount()
    } finally {
      ;(globalThis as unknown as { BroadcastChannel: unknown }).BroadcastChannel = origBC
      Object.defineProperty(crypto, 'randomUUID', { value: origUuid, configurable: true })
      Storage.prototype.getItem = origGet
      Storage.prototype.setItem = origSet
      Storage.prototype.removeItem = origRem
    }

    // 5) BroadcastChannel constructor throws
    vi.resetModules()
    ;(globalThis as unknown as { BroadcastChannel: unknown }).BroadcastChannel = class {
      constructor() {
        throw new Error('bc unsupported')
      }
    }
    localStorage.setItem('activeTabLock', '{bad')
    m = await mountLock()
    expect(m.lockApi.status.value).toBe('owner')
    m.app.unmount()
  })

  it('includes isPaused in lock metadata and skips flushActiveSessionNow while paused', async () => {
    vi.resetModules()
    const mounted = await mountLock()
    const { useTestSessionStore } = await import('@/stores/testSession')
    const store = useTestSessionStore()
    store.config.title = 'Paused Lock Quiz'
    store.isActive = true
    store.isCompleted = false
    store.hasSeenInstructions = true
    store.timeRemainingSec = 42
    store.isPaused = true
    await nextTick()

    const raw = JSON.parse(localStorage.getItem('activeTabLock') || '{}') as { isPaused?: boolean }
    expect(raw.isPaused).toBe(true)

    const peer = new FakeBroadcastChannel('cbt-quiz-arena-tab-lock')
    flushQuestionTimeMock.mockClear()
    peer.postMessage({ type: 'CLAIM', from: 'peer-paused', info: { tabId: 'peer-paused', route: 'test', ts: Date.now() } })
    expect(flushQuestionTimeMock).not.toHaveBeenCalled()
    expect(store.timeRemainingSec).toBe(42)

    mounted.app.unmount()
  })
})
