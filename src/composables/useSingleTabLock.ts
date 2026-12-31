import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { rehydrateLocaleFromStorage } from '@/i18n'

export const TAB_LOCK_STORAGE_KEY = 'activeTabLock'
const TAB_LOCK_CHANNEL = 'cbt-quiz-arena-tab-lock'
const HEARTBEAT_MS = 2000
const STALE_LOCK_MS = 6000
const PING_WAIT_MS = 220
const CLAIM_FLUSH_WAIT_MS = 250

export type TabLockStatus = 'checking' | 'owner' | 'blocked' | 'displaced'

export interface ActiveTabLockInfo {
  tabId: string
  route: string
  quizTitle?: string
  isPaused?: boolean
  ts: number
}

type TabLockMessage =
  | { type: 'PING'; from: string }
  | { type: 'PONG'; to: string; info: ActiveTabLockInfo }
  | { type: 'CLAIM'; from: string; info: ActiveTabLockInfo }
  | { type: 'FLUSH_ACK'; to: string; from: string }
  | { type: 'RELEASE'; from: string }

const createTabId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

// Memory-only tab identifier so "Duplicate Tab" (which clones sessionStorage) gets a fresh ID.
const TAB_ID = createTabId()

const readLock = (): ActiveTabLockInfo | null => {
  try {
    const raw = localStorage.getItem(TAB_LOCK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ActiveTabLockInfo>
    if (!parsed || typeof parsed.tabId !== 'string' || typeof parsed.ts !== 'number') {
      return null
    }
    return {
      tabId: parsed.tabId,
      route: typeof parsed.route === 'string' ? parsed.route : 'home',
      quizTitle: typeof parsed.quizTitle === 'string' ? parsed.quizTitle : undefined,
      isPaused: Boolean(parsed.isPaused),
      ts: parsed.ts,
    }
  } catch {
    return null
  }
}

const writeLock = (info: ActiveTabLockInfo): void => {
  try {
    localStorage.setItem(TAB_LOCK_STORAGE_KEY, JSON.stringify(info))
  } catch {
    // Ignore storage errors (e.g. restricted contexts)
  }
}

const clearOwnLock = (): void => {
  try {
    const existing = readLock()
    if (existing && existing.tabId === TAB_ID) {
      localStorage.removeItem(TAB_LOCK_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function useSingleTabLock() {
  const route = useRoute()
  const router = useRouter()
  const sessionStore = useTestSessionStore()
  const historyStore = useQuizHistoryStore()
  const { flushQuestionTime } = useCbtEngine()

  const status = ref<TabLockStatus>('checking')
  const otherTabInfo = ref<ActiveTabLockInfo | null>(null)
  const stayInactiveChosen = ref<boolean>(false)
  const otherTabClosed = ref<boolean>(false)

  let channel: BroadcastChannel | null = null
  let heartbeatTimer: number | null = null
  let pendingPongResolve: ((info: ActiveTabLockInfo | null) => void) | null = null
  let pendingFlushResolve: (() => void) | null = null

  const buildLockInfo = (): ActiveTabLockInfo => {
    const routeName = typeof route.name === 'string' ? route.name : 'home'
    const quizTitle = sessionStore.config.title?.trim() || undefined
    return {
      tabId: TAB_ID,
      route: routeName,
      ...(quizTitle ? { quizTitle } : {}),
      ...(sessionStore.isActive && !sessionStore.isCompleted && sessionStore.isPaused ? { isPaused: true } : {}),
      ts: Date.now(),
    }
  }

  const flushActiveSessionNow = () => {
    if (!sessionStore.isActive || sessionStore.isCompleted || sessionStore.isPaused) return
    flushQuestionTime()
    if (sessionStore.hasSeenInstructions && sessionStore.endsAt && !sessionStore.isTimeUpDialogOpen) {
      const deltaMs = sessionStore.endsAt - Date.now()
      if (deltaMs > 0) {
        sessionStore.timeRemainingSec = Math.max(0, Math.round(deltaMs / 1000))
        sessionStore.overtimeSec = 0
      } else {
        sessionStore.timeRemainingSec = 0
        if (!sessionStore.config.strictExamClock && sessionStore.overtimeAccepted) {
          sessionStore.overtimeSec = Math.max(0, Math.round(-deltaMs / 1000))
        }
      }
    }
  }

  const stopHeartbeat = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }
  }

  const startHeartbeat = () => {
    stopHeartbeat()
    heartbeatTimer = window.setInterval(() => {
      if (status.value === 'owner') {
        writeLock(buildLockInfo())
      }
    }, HEARTBEAT_MS)
  }

  const postMessageSafe = (msg: TabLockMessage) => {
    try {
      channel?.postMessage(msg)
    } catch {
      // Ignore closed/unavailable channel errors
    }
  }

  const displaceSelf = (newOwner: ActiveTabLockInfo) => {
    flushActiveSessionNow()
    stopHeartbeat()
    otherTabInfo.value = newOwner
    otherTabClosed.value = false
    stayInactiveChosen.value = false
    status.value = 'displaced'
  }

  const syncRouteAfterRehydrate = async (previousOwnerRoute?: string) => {
    const currentName = route.name
    if (currentName === 'home') {
      if (previousOwnerRoute === 'test' && sessionStore.isActive && !sessionStore.isCompleted) {
        await router.replace({ name: 'test' })
      }
      return
    }
    if (currentName === 'result') {
      if (!sessionStore.isActive) {
        await router.replace({ name: 'home' })
      } else if (!sessionStore.isCompleted) {
        await router.replace({ name: 'test' })
      }
    } else if (currentName === 'test') {
      if (!sessionStore.isActive) {
        await router.replace({ name: 'home' })
      } else if (sessionStore.isCompleted) {
        await router.replace({ name: 'result' })
      }
    }
  }

  const waitForPong = (): Promise<ActiveTabLockInfo | null> => {
    if (!channel) return Promise.resolve(null)
    return new Promise((resolve) => {
      let settled = false
      const done = (info: ActiveTabLockInfo | null) => {
        if (settled) return
        settled = true
        pendingPongResolve = null
        clearTimeout(timeoutId)
        resolve(info)
      }
      const timeoutId = window.setTimeout(() => done(null), PING_WAIT_MS)
      pendingPongResolve = done
      postMessageSafe({ type: 'PING', from: TAB_ID })
    })
  }

  const waitForFlushAck = (info: ActiveTabLockInfo): Promise<void> => {
    if (!channel) return Promise.resolve()
    return new Promise((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        pendingFlushResolve = null
        clearTimeout(timeoutId)
        resolve()
      }
      const timeoutId = window.setTimeout(done, CLAIM_FLUSH_WAIT_MS)
      pendingFlushResolve = done
      postMessageSafe({ type: 'CLAIM', from: TAB_ID, info })
    })
  }

  const handleChannelMessage = (event: MessageEvent<TabLockMessage>) => {
    const msg = event.data
    if (!msg || typeof msg !== 'object') return

    switch (msg.type) {
      case 'PING':
        if (status.value === 'owner' && msg.from !== TAB_ID) {
          postMessageSafe({ type: 'PONG', to: msg.from, info: buildLockInfo() })
        }
        break
      case 'PONG':
        if (msg.to === TAB_ID && pendingPongResolve) {
          pendingPongResolve(msg.info)
        }
        break
      case 'CLAIM':
        if (msg.from === TAB_ID) break
        if (status.value === 'owner') {
          displaceSelf(msg.info)
          postMessageSafe({ type: 'FLUSH_ACK', to: msg.from, from: TAB_ID })
        } else if (status.value === 'blocked' || status.value === 'displaced') {
          otherTabInfo.value = msg.info
          otherTabClosed.value = false
        }
        break
      case 'FLUSH_ACK':
        if (msg.to === TAB_ID && pendingFlushResolve) {
          pendingFlushResolve()
        }
        break
      case 'RELEASE':
        if (
          msg.from !== TAB_ID &&
          (status.value === 'blocked' || status.value === 'displaced') &&
          (!otherTabInfo.value || otherTabInfo.value.tabId === msg.from)
        ) {
          otherTabClosed.value = true
        }
        break
    }
  }

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== TAB_LOCK_STORAGE_KEY) return
    if (!event.newValue) {
      if (status.value === 'blocked' || status.value === 'displaced') {
        otherTabClosed.value = true
      }
      return
    }
    try {
      const parsed = JSON.parse(event.newValue) as ActiveTabLockInfo
      if (!parsed || typeof parsed.tabId !== 'string') return
      if (parsed.tabId !== TAB_ID && status.value === 'owner') {
        displaceSelf(parsed)
      } else if (parsed.tabId !== TAB_ID && (status.value === 'blocked' || status.value === 'displaced')) {
        otherTabInfo.value = parsed
        otherTabClosed.value = false
      }
    } catch {
      // Ignore malformed storage payload
    }
  }

  const handlePageHide = () => {
    if (status.value === 'owner') {
      flushActiveSessionNow()
      stopHeartbeat()
      postMessageSafe({ type: 'RELEASE', from: TAB_ID })
      clearOwnLock()
    }
  }

  const claimInitialOwnership = () => {
    const info = buildLockInfo()
    writeLock(info)
    otherTabInfo.value = null
    otherTabClosed.value = false
    stayInactiveChosen.value = false
    status.value = 'owner'
    startHeartbeat()
  }

  const init = async () => {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(TAB_LOCK_CHANNEL)
        channel.onmessage = handleChannelMessage
      } catch {
        channel = null
      }
    }

    window.addEventListener('storage', handleStorageEvent)
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('beforeunload', handlePageHide)

    const existing = readLock()
    if (!existing || existing.tabId === TAB_ID) {
      claimInitialOwnership()
      return
    }

    // Ping live tabs first so a throttled background tab still responds immediately.
    const pongInfo = await waitForPong()
    if (pongInfo) {
      otherTabInfo.value = pongInfo
      otherTabClosed.value = false
      status.value = 'blocked'
      return
    }

    // No PONG arrived: reclaim silently if heartbeat is stale (tab crashed or closed abruptly).
    if (Date.now() - existing.ts > STALE_LOCK_MS) {
      claimInitialOwnership()
      return
    }

    otherTabInfo.value = existing
    otherTabClosed.value = false
    status.value = 'blocked'
  }

  const takeOver = async () => {
    const previousOwnerRoute = otherTabInfo.value?.route
    const info = buildLockInfo()
    stayInactiveChosen.value = false
    otherTabClosed.value = false

    await waitForFlushAck(info)
    writeLock(info)

    rehydrateLocaleFromStorage()
    sessionStore.rehydrateFromStorage()
    await historyStore.rehydrateFromStorage()

    // In flexible mode, clear stale deadline so useTimer restores exact flushed remaining/overtime seconds.
    if (
      !sessionStore.config.strictExamClock &&
      sessionStore.hasSeenInstructions &&
      !sessionStore.isCompleted &&
      sessionStore.endsAt
    ) {
      sessionStore.endsAt = undefined
    }

    await syncRouteAfterRehydrate(previousOwnerRoute)
    status.value = 'owner'
    writeLock(buildLockInfo())
    startHeartbeat()
  }

  const keepOtherTab = () => {
    stayInactiveChosen.value = true
  }

  // Keep lock metadata fresh while this tab owns the session.
  watch(
    [() => route.name, () => sessionStore.config.title, () => sessionStore.isActive, () => sessionStore.isPaused],
    () => {
      if (status.value === 'owner') {
        writeLock(buildLockInfo())
      }
    }
  )

  onMounted(() => {
    void init()
  })

  onUnmounted(() => {
    handlePageHide()
    window.removeEventListener('storage', handleStorageEvent)
    window.removeEventListener('pagehide', handlePageHide)
    window.removeEventListener('beforeunload', handlePageHide)
    if (channel) {
      channel.close()
      channel = null
    }
  })

  return {
    status,
    otherTabInfo,
    stayInactiveChosen,
    otherTabClosed,
    takeOver,
    keepOtherTab,
  }
}
