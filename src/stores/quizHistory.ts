import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  QuestionStatus,
  type AttemptRecord,
  type HistoryEntry,
  type HistoryEntryMeta,
  type HistoryEntryPayload,
  type HistorySummary,
  type InProgressDraft,
  type InProgressDraftMeta,
  type InProgressDraftPayload,
  type RawQuestion,
  type SessionConfig,
} from '@/types'
import { computeScoringResult, type MarkingConfig } from '@/lib/resultAnalytics'
import { activeMessages } from '@/i18n'
import {
  IDB_STORES,
  isIdbQuotaError,
  isIndexedDbAvailable,
  requestToPromise,
  runIdbTransaction,
} from '@/lib/indexedDb'

export const MAX_NON_FAVORITE_HISTORY = 20
export const MAX_SAVED_DRAFTS = 5

export interface SaveHistoryResult {
  saved: boolean
  prunedCount: number
  error?: string
}

export interface SaveAttemptInput {
  id: string
  config: SessionConfig
  questions: RawQuestion[]
  attempts: Record<string | number, AttemptRecord>
  timeRemainingSec: number
  overtimeSec?: number
  completedAt?: string
  wasPausedOrResumed?: boolean
  pauseCount?: number
  totalPausedSec?: number
  manualScores?: Record<string | number, number | undefined>
}

export interface SaveDraftInput {
  id: string
  config: SessionConfig
  questions: RawQuestion[]
  attempts: Record<string | number, AttemptRecord>
  currentIndex: number
  timeRemainingSec: number
  overtimeSec?: number
  overtimeAccepted?: boolean
  hasSeenInstructions: boolean
  wasPausedOrResumed?: boolean
  pauseCount?: number
  totalPausedSec?: number
  endsAt?: number
  savedAt?: string
}

// Deep-clone to strip Vue 3 reactive Proxies so IndexedDB structured clone never throws DataCloneError.
const cloneValue = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const countAnswered = (
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>
): number => {
  let count = 0
  for (const q of questions) {
    const status = attempts[q.id]?.status
    if (status === QuestionStatus.ANSWERED || status === QuestionStatus.ANSWERED_AND_MARKED) {
      count++
    }
  }
  return count
}

const buildHistorySummary = (
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  markingConfig: MarkingConfig,
  manualScores?: Record<string | number, number | undefined>
): HistorySummary => {
  const scoring = computeScoringResult(questions, attempts, markingConfig, manualScores)
  return {
    total: scoring.total,
    maxMarks: scoring.maxMarks,
    scorePct: scoring.scorePct,
    correct: scoring.correct,
    incorrect: scoring.incorrect,
    unattempted: scoring.unattempted,
    subjective: scoring.subjective,
    pendingGrading: scoring.pendingGrading,
    accuracyPct: scoring.accuracyPct,
  }
}

const findOldestNonFavoriteId = (
  list: HistoryEntryMeta[],
  excludedIds: Set<string>
): string | null => {
  let oldestId: string | null = null
  let oldestTime = Infinity

  for (const item of list) {
    if (item.isFavorite || excludedIds.has(item.id)) continue
    const t = new Date(item.completedAt).getTime()
    const safeT = Number.isNaN(t) ? 0 : t
    if (safeT <= oldestTime) {
      oldestTime = safeT
      oldestId = item.id
    }
  }

  return oldestId
}

const findOldestDraftId = (
  list: InProgressDraftMeta[],
  excludedIds: Set<string>
): string | null => {
  let oldestId: string | null = null
  let oldestTime = Infinity

  for (const item of list) {
    if (excludedIds.has(item.id)) continue
    const t = new Date(item.savedAt).getTime()
    const safeT = Number.isNaN(t) ? 0 : t
    if (safeT <= oldestTime) {
      oldestTime = safeT
      oldestId = item.id
    }
  }

  return oldestId
}

export const createAttemptId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

const unavailableDbMessage = () => activeMessages.value.errors.dbUnavailable

const normalizeEntryMeta = (raw: HistoryEntryMeta): HistoryEntryMeta => ({
  ...raw,
  isFavorite: Boolean(raw.isFavorite),
  wasPausedOrResumed: Boolean(raw.wasPausedOrResumed),
  pauseCount: typeof raw.pauseCount === 'number' && raw.pauseCount > 0 ? raw.pauseCount : 0,
  totalPausedSec:
    typeof raw.totalPausedSec === 'number' && raw.totalPausedSec > 0 ? raw.totalPausedSec : 0,
  questionCount: typeof raw.questionCount === 'number' ? raw.questionCount : 0,
  overtimeSec: typeof raw.overtimeSec === 'number' && raw.overtimeSec > 0 ? raw.overtimeSec : 0,
})

const normalizeDraftMeta = (raw: InProgressDraftMeta): InProgressDraftMeta => ({
  ...raw,
  hasSeenInstructions: Boolean(raw.hasSeenInstructions),
  wasPausedOrResumed: Boolean(raw.wasPausedOrResumed),
  pauseCount: typeof raw.pauseCount === 'number' && raw.pauseCount > 0 ? raw.pauseCount : 0,
  totalPausedSec:
    typeof raw.totalPausedSec === 'number' && raw.totalPausedSec > 0 ? raw.totalPausedSec : 0,
  questionCount: typeof raw.questionCount === 'number' ? raw.questionCount : 0,
  currentIndex: typeof raw.currentIndex === 'number' ? raw.currentIndex : 0,
  timeRemainingSec: typeof raw.timeRemainingSec === 'number' ? raw.timeRemainingSec : 0,
  overtimeSec: typeof raw.overtimeSec === 'number' && raw.overtimeSec > 0 ? raw.overtimeSec : 0,
  overtimeAccepted: Boolean(raw.overtimeAccepted),
  answeredCount: typeof raw.answeredCount === 'number' ? raw.answeredCount : 0,
})

export const useQuizHistoryStore = defineStore('quizHistory', () => {
  const entries = ref<HistoryEntryMeta[]>([])
  const drafts = ref<InProgressDraftMeta[]>([])
  const isHydrated = ref<boolean>(false)
  const storageAvailable = ref<boolean>(isIndexedDbAvailable())
  const lastSaveError = ref<string | null>(null)

  let hydrationPromise: Promise<void> | null = null
  // Serialize all mutations so rapid user clicks or debounced grades never interleave or overwrite newer commits.
  let writeChain: Promise<void> = Promise.resolve()

  const withWriteLock = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = writeChain.then(fn, fn)
    writeChain = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  const sortedEntries = computed<HistoryEntryMeta[]>(() => {
    return [...entries.value].sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) {
        return a.isFavorite ? -1 : 1
      }
      const timeA = new Date(a.completedAt).getTime()
      const timeB = new Date(b.completedAt).getTime()
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
    })
  })

  const sortedDrafts = computed<InProgressDraftMeta[]>(() => {
    return [...drafts.value].sort((a, b) => {
      const timeA = new Date(a.savedAt).getTime()
      const timeB = new Date(b.savedAt).getTime()
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
    })
  })

  const nonFavoriteCount = computed(() => entries.value.filter((e) => !e.isFavorite).length)
  const favoriteCount = computed(() => entries.value.filter((e) => e.isFavorite).length)

  /**
   * Loads lightweight metadata lists only (no SVG payloads loaded into RAM on Home).
   * Verifies payload key presence cheaply via `getAllKeys()` without reading payload bytes.
   */
  const loadMetaFromDb = async (): Promise<void> => {
    if (!isIndexedDbAvailable()) {
      storageAvailable.value = false
      lastSaveError.value = unavailableDbMessage()
      isHydrated.value = true
      return
    }

    try {
      const result = await runIdbTransaction(
        [
          IDB_STORES.ATTEMPTS_META,
          IDB_STORES.ATTEMPTS_PAYLOAD,
          IDB_STORES.DRAFTS_META,
          IDB_STORES.DRAFTS_PAYLOAD,
        ],
        'readonly',
        async (tx) => {
          const [rawAttempts, attemptPayloadKeys, rawDrafts, draftPayloadKeys] = await Promise.all([
            requestToPromise(tx.objectStore(IDB_STORES.ATTEMPTS_META).getAll() as IDBRequest<HistoryEntryMeta[]>),
            requestToPromise(tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD).getAllKeys()),
            requestToPromise(tx.objectStore(IDB_STORES.DRAFTS_META).getAll() as IDBRequest<InProgressDraftMeta[]>),
            requestToPromise(tx.objectStore(IDB_STORES.DRAFTS_PAYLOAD).getAllKeys()),
          ])
          return { rawAttempts, attemptPayloadKeys, rawDrafts, draftPayloadKeys }
        }
      )

      const validAttemptKeys = new Set(result.attemptPayloadKeys.map(String))
      const validDraftKeys = new Set(result.draftPayloadKeys.map(String))

      const cleanAttempts: HistoryEntryMeta[] = []
      for (const item of result.rawAttempts) {
        if (!item || typeof item.id !== 'string' || !item.config || !item.summary) continue
        if (!validAttemptKeys.has(item.id)) {
          console.warn(`Attempt "${item.id}" is missing its payload record in IndexedDB.`)
          continue
        }
        cleanAttempts.push(normalizeEntryMeta(item))
      }

      const cleanDrafts: InProgressDraftMeta[] = []
      for (const item of result.rawDrafts) {
        if (!item || typeof item.id !== 'string' || !item.config) continue
        if (!validDraftKeys.has(item.id)) {
          console.warn(`Draft "${item.id}" is missing its payload record in IndexedDB.`)
          continue
        }
        cleanDrafts.push(normalizeDraftMeta(item))
      }

      entries.value = cleanAttempts
      drafts.value = cleanDrafts
      storageAvailable.value = true
      lastSaveError.value = null
      isHydrated.value = true
    } catch (error) {
      console.warn('Failed to read history metadata from IndexedDB:', error)
      storageAvailable.value = false
      lastSaveError.value = unavailableDbMessage()
      isHydrated.value = true
    }
  }

  const ensureHydrated = (): Promise<void> => {
    if (isHydrated.value) return Promise.resolve()
    if (hydrationPromise) return hydrationPromise
    hydrationPromise = loadMetaFromDb().finally(() => {
      hydrationPromise = null
    })
    return hydrationPromise
  }

  const rehydrateFromStorage = async (): Promise<void> => {
    await writeChain
    hydrationPromise = null
    await loadMetaFromDb()
  }

  const saveOrUpdateAttempt = async (input: SaveAttemptInput): Promise<SaveHistoryResult> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      const clonedConfig = cloneValue(input.config)
      const clonedQuestions = cloneValue(input.questions)
      const clonedAttempts = cloneValue(input.attempts)
      const summary = buildHistorySummary(
        clonedQuestions,
        clonedAttempts,
        clonedConfig,
        input.manualScores
      )
      const safeOvertime =
        typeof input.overtimeSec === 'number' && input.overtimeSec > 0 ? input.overtimeSec : 0
      const safePauseCount =
        typeof input.pauseCount === 'number' && input.pauseCount > 0 ? input.pauseCount : 0
      const safeTotalPausedSec =
        typeof input.totalPausedSec === 'number' && input.totalPausedSec > 0
          ? input.totalPausedSec
          : 0

      if (!storageAvailable.value) {
        lastSaveError.value = unavailableDbMessage()
        return { saved: false, prunedCount: 0, error: unavailableDbMessage() }
      }

      const idsToDelete = new Set<string>()
      let prunedCount = 0

      while (true) {
        try {
          const outcome = await runIdbTransaction(
            [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
            'readwrite',
            async (tx) => {
              const metaStore = tx.objectStore(IDB_STORES.ATTEMPTS_META)
              const payloadStore = tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD)

              const [existingRaw, allMeta] = await Promise.all([
                requestToPromise(metaStore.get(input.id) as IDBRequest<HistoryEntryMeta | undefined>),
                requestToPromise(metaStore.getAll() as IDBRequest<HistoryEntryMeta[]>),
              ])

              const meta: HistoryEntryMeta = existingRaw
                ? {
                    ...existingRaw,
                    wasPausedOrResumed: Boolean(
                      input.wasPausedOrResumed ?? existingRaw.wasPausedOrResumed
                    ),
                    pauseCount:
                      typeof input.pauseCount === 'number' && input.pauseCount > 0
                        ? input.pauseCount
                        : typeof existingRaw.pauseCount === 'number' && existingRaw.pauseCount > 0
                          ? existingRaw.pauseCount
                          : 0,
                    totalPausedSec:
                      typeof input.totalPausedSec === 'number' && input.totalPausedSec > 0
                        ? input.totalPausedSec
                        : typeof existingRaw.totalPausedSec === 'number' &&
                            existingRaw.totalPausedSec > 0
                          ? existingRaw.totalPausedSec
                          : 0,
                    config: clonedConfig,
                    questionCount: clonedQuestions.length,
                    timeRemainingSec: input.timeRemainingSec,
                    overtimeSec: safeOvertime,
                    summary,
                  }
                : {
                    id: input.id,
                    completedAt: input.completedAt ?? new Date().toISOString(),
                    isFavorite: false,
                    wasPausedOrResumed: Boolean(input.wasPausedOrResumed),
                    pauseCount: safePauseCount,
                    totalPausedSec: safeTotalPausedSec,
                    config: clonedConfig,
                    questionCount: clonedQuestions.length,
                    timeRemainingSec: input.timeRemainingSec,
                    overtimeSec: safeOvertime,
                    summary,
                  }

              const payload: HistoryEntryPayload = {
                id: input.id,
                questions: clonedQuestions,
                attempts: clonedAttempts,
              }

              // Compute next list in-memory so non-favorite cap enforcement and deletes happen atomically.
              const projected = allMeta.filter((item) => item.id !== input.id && !idsToDelete.has(item.id))
              projected.push(meta)

              const excluded = new Set<string>([input.id, ...idsToDelete])
              const txDeletes = new Set<string>(idsToDelete)

              while (projected.filter((e) => !e.isFavorite).length > MAX_NON_FAVORITE_HISTORY) {
                const oldestId = findOldestNonFavoriteId(projected, excluded)
                if (!oldestId) break
                excluded.add(oldestId)
                txDeletes.add(oldestId)
                const removeIdx = projected.findIndex((e) => e.id === oldestId)
                if (removeIdx !== -1) projected.splice(removeIdx, 1)
              }

              for (const deleteId of txDeletes) {
                metaStore.delete(deleteId)
                payloadStore.delete(deleteId)
              }
              metaStore.put(meta)
              payloadStore.put(payload)

              return { projected, totalDeleted: txDeletes.size }
            }
          )

          entries.value = outcome.projected.map(normalizeEntryMeta)
          lastSaveError.value = null
          prunedCount = outcome.totalDeleted
          return { saved: true, prunedCount }
        } catch (error) {
          if (!isIdbQuotaError(error)) {
            const message = activeMessages.value.errors.dbSaveAttemptError
            lastSaveError.value = message
            return { saved: false, prunedCount, error: message }
          }

          // Re-attempt in a fresh transaction after marking the oldest non-favorite for atomic removal.
          const excluded = new Set<string>([input.id, ...idsToDelete])
          const oldestId = findOldestNonFavoriteId(entries.value, excluded)
          if (!oldestId) {
            const message = activeMessages.value.errors.dbSaveAttemptFull
            lastSaveError.value = message
            return { saved: false, prunedCount, error: message }
          }
          idsToDelete.add(oldestId)
        }
      }
    })
  }

  const saveDraft = async (input: SaveDraftInput): Promise<SaveHistoryResult> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      const clonedConfig = cloneValue(input.config)
      const clonedQuestions = cloneValue(input.questions)
      const clonedAttempts = cloneValue(input.attempts)
      const isStrict = Boolean(clonedConfig.strictExamClock)
      const safeOvertime =
        !isStrict && typeof input.overtimeSec === 'number' && input.overtimeSec > 0
          ? input.overtimeSec
          : 0
      const isPaused = !isStrict && input.hasSeenInstructions

      const meta: InProgressDraftMeta = {
        id: input.id,
        savedAt: input.savedAt ?? new Date().toISOString(),
        hasSeenInstructions: input.hasSeenInstructions,
        wasPausedOrResumed: Boolean(
          input.wasPausedOrResumed ||
          (isPaused && (input.timeRemainingSec > 0 || Boolean(input.overtimeAccepted)))
        ),
        pauseCount:
          typeof input.pauseCount === 'number' && input.pauseCount > 0 ? input.pauseCount : 0,
        totalPausedSec:
          typeof input.totalPausedSec === 'number' && input.totalPausedSec > 0
            ? input.totalPausedSec
            : 0,
        config: clonedConfig,
        questionCount: clonedQuestions.length,
        currentIndex: Math.min(Math.max(0, input.currentIndex), Math.max(0, clonedQuestions.length - 1)),
        timeRemainingSec: Math.max(0, input.timeRemainingSec),
        overtimeSec: safeOvertime,
        overtimeAccepted: !isStrict && Boolean(input.overtimeAccepted),
        // Only keep wall-clock deadline when strictExamClock is enabled.
        endsAt: isStrict ? input.endsAt : undefined,
        answeredCount: countAnswered(clonedQuestions, clonedAttempts),
      }

      const payload: InProgressDraftPayload = {
        id: input.id,
        questions: clonedQuestions,
        attempts: clonedAttempts,
      }

      if (!storageAvailable.value) {
        lastSaveError.value = unavailableDbMessage()
        return { saved: false, prunedCount: 0, error: unavailableDbMessage() }
      }

      const idsToDelete = new Set<string>()
      let prunedCount = 0

      while (true) {
        try {
          const outcome = await runIdbTransaction(
            [IDB_STORES.DRAFTS_META, IDB_STORES.DRAFTS_PAYLOAD],
            'readwrite',
            async (tx) => {
              const metaStore = tx.objectStore(IDB_STORES.DRAFTS_META)
              const payloadStore = tx.objectStore(IDB_STORES.DRAFTS_PAYLOAD)
              const allMeta = await requestToPromise(
                metaStore.getAll() as IDBRequest<InProgressDraftMeta[]>
              )

              const projected = allMeta.filter((d) => d.id !== input.id && !idsToDelete.has(d.id))
              projected.push(meta)

              const excluded = new Set<string>([input.id, ...idsToDelete])
              const txDeletes = new Set<string>(idsToDelete)

              while (projected.length > MAX_SAVED_DRAFTS) {
                const oldestId = findOldestDraftId(projected, excluded)
                if (!oldestId) break
                excluded.add(oldestId)
                txDeletes.add(oldestId)
                const removeIdx = projected.findIndex((d) => d.id === oldestId)
                if (removeIdx !== -1) projected.splice(removeIdx, 1)
              }

              for (const deleteId of txDeletes) {
                metaStore.delete(deleteId)
                payloadStore.delete(deleteId)
              }
              metaStore.put(meta)
              payloadStore.put(payload)

              return { projected, totalDeleted: txDeletes.size }
            }
          )

          drafts.value = outcome.projected.map(normalizeDraftMeta)
          lastSaveError.value = null
          prunedCount = outcome.totalDeleted
          return { saved: true, prunedCount }
        } catch (error) {
          if (!isIdbQuotaError(error)) {
            const message = activeMessages.value.errors.dbSaveDraftError
            lastSaveError.value = message
            return { saved: false, prunedCount, error: message }
          }

          const excluded = new Set<string>([input.id, ...idsToDelete])
          const oldestId = findOldestDraftId(drafts.value, excluded)
          if (!oldestId) {
            const message = activeMessages.value.errors.dbSaveDraftFull
            lastSaveError.value = message
            return { saved: false, prunedCount, error: message }
          }
          idsToDelete.add(oldestId)
        }
      }
    })
  }

  const getFullEntry = async (id: string): Promise<HistoryEntry | null> => {
    await ensureHydrated()
    if (!storageAvailable.value) return null
    try {
      return await runIdbTransaction(
        [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
        'readonly',
        async (tx) => {
          const [meta, payload] = await Promise.all([
            requestToPromise(
              tx.objectStore(IDB_STORES.ATTEMPTS_META).get(id) as IDBRequest<HistoryEntryMeta | undefined>
            ),
            requestToPromise(
              tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD).get(id) as IDBRequest<HistoryEntryPayload | undefined>
            ),
          ])
          if (!meta || !payload) return null
          return {
            ...normalizeEntryMeta(meta),
            questions: payload.questions,
            attempts: payload.attempts,
          }
        }
      )
    } catch (error) {
      console.warn(`Failed to load attempt "${id}" from IndexedDB:`, error)
      return null
    }
  }

  const getFullDraft = async (id: string): Promise<InProgressDraft | null> => {
    await ensureHydrated()
    if (!storageAvailable.value) return null
    try {
      return await runIdbTransaction(
        [IDB_STORES.DRAFTS_META, IDB_STORES.DRAFTS_PAYLOAD],
        'readonly',
        async (tx) => {
          const [meta, payload] = await Promise.all([
            requestToPromise(
              tx.objectStore(IDB_STORES.DRAFTS_META).get(id) as IDBRequest<InProgressDraftMeta | undefined>
            ),
            requestToPromise(
              tx.objectStore(IDB_STORES.DRAFTS_PAYLOAD).get(id) as IDBRequest<InProgressDraftPayload | undefined>
            ),
          ])
          if (!meta || !payload) return null
          return {
            ...normalizeDraftMeta(meta),
            questions: payload.questions,
            attempts: payload.attempts,
          }
        }
      )
    } catch (error) {
      console.warn(`Failed to load draft "${id}" from IndexedDB:`, error)
      return null
    }
  }

  const deleteDraft = async (id: string): Promise<void> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) return
      try {
        await runIdbTransaction(
          [IDB_STORES.DRAFTS_META, IDB_STORES.DRAFTS_PAYLOAD],
          'readwrite',
          async (tx) => {
            tx.objectStore(IDB_STORES.DRAFTS_META).delete(id)
            tx.objectStore(IDB_STORES.DRAFTS_PAYLOAD).delete(id)
          }
        )
        drafts.value = drafts.value.filter((d) => d.id !== id)
        lastSaveError.value = null
      } catch (error) {
        console.warn(`Failed to delete draft "${id}":`, error)
        lastSaveError.value = activeMessages.value.errors.dbDeleteDraftError
      }
    })
  }

  const updateAttemptManualScores = async (
    id: string,
    attempts: Record<string | number, AttemptRecord>,
    markingConfig: MarkingConfig,
    questions: RawQuestion[]
  ): Promise<SaveHistoryResult> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) {
        return { saved: false, prunedCount: 0, error: unavailableDbMessage() }
      }
      const clonedAttempts = cloneValue(attempts)
      const clonedQuestions = cloneValue(questions)
      const clonedConfig = cloneValue(markingConfig)
      const summary = buildHistorySummary(clonedQuestions, clonedAttempts, clonedConfig)

      try {
        const updatedMeta = await runIdbTransaction(
          [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
          'readwrite',
          async (tx) => {
            const metaStore = tx.objectStore(IDB_STORES.ATTEMPTS_META)
            const payloadStore = tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD)
            const [existingMeta, existingPayload] = await Promise.all([
              requestToPromise(metaStore.get(id) as IDBRequest<HistoryEntryMeta | undefined>),
              requestToPromise(payloadStore.get(id) as IDBRequest<HistoryEntryPayload | undefined>),
            ])
            if (!existingMeta || !existingPayload) return null

            const nextMeta: HistoryEntryMeta = {
              ...existingMeta,
              summary,
            }
            const nextPayload: HistoryEntryPayload = {
              ...existingPayload,
              attempts: clonedAttempts,
            }
            metaStore.put(nextMeta)
            payloadStore.put(nextPayload)
            return nextMeta
          }
        )

        if (!updatedMeta) {
          return { saved: false, prunedCount: 0 }
        }
        const normalized = normalizeEntryMeta(updatedMeta)
        const idx = entries.value.findIndex((e) => e.id === id)
        if (idx !== -1) {
          const next = [...entries.value]
          next[idx] = normalized
          entries.value = next
        }
        lastSaveError.value = null
        return { saved: true, prunedCount: 0 }
      } catch (error) {
        console.warn(`Failed to update manual scores for attempt "${id}":`, error)
        const message = activeMessages.value.errors.dbUpdateGradeError
        lastSaveError.value = message
        return { saved: false, prunedCount: 0, error: message }
      }
    })
  }

  const toggleFavorite = async (id: string): Promise<void> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) return
      try {
        const updatedMeta = await runIdbTransaction(
          [IDB_STORES.ATTEMPTS_META],
          'readwrite',
          async (tx) => {
            const metaStore = tx.objectStore(IDB_STORES.ATTEMPTS_META)
            const existing = await requestToPromise(
              metaStore.get(id) as IDBRequest<HistoryEntryMeta | undefined>
            )
            if (!existing) return null
            const nextMeta: HistoryEntryMeta = {
              ...existing,
              isFavorite: !existing.isFavorite,
            }
            metaStore.put(nextMeta)
            return nextMeta
          }
        )
        if (!updatedMeta) return
        const idx = entries.value.findIndex((e) => e.id === id)
        if (idx !== -1) {
          const next = [...entries.value]
          next[idx] = normalizeEntryMeta(updatedMeta)
          entries.value = next
        }
        lastSaveError.value = null
      } catch (error) {
        console.warn(`Failed to toggle favorite for attempt "${id}":`, error)
        lastSaveError.value = activeMessages.value.errors.dbToggleFavError
      }
    })
  }

  const deleteEntry = async (id: string): Promise<void> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) return
      try {
        await runIdbTransaction(
          [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
          'readwrite',
          async (tx) => {
            tx.objectStore(IDB_STORES.ATTEMPTS_META).delete(id)
            tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD).delete(id)
          }
        )
        entries.value = entries.value.filter((e) => e.id !== id)
        lastSaveError.value = null
      } catch (error) {
        console.warn(`Failed to delete attempt "${id}":`, error)
        lastSaveError.value = activeMessages.value.errors.dbDeleteAttemptError
      }
    })
  }

  const clearNonFavorites = async (): Promise<void> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) return
      try {
        const remaining = await runIdbTransaction(
          [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
          'readwrite',
          async (tx) => {
            const metaStore = tx.objectStore(IDB_STORES.ATTEMPTS_META)
            const payloadStore = tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD)
            const allMeta = await requestToPromise(
              metaStore.getAll() as IDBRequest<HistoryEntryMeta[]>
            )
            const favorites: HistoryEntryMeta[] = []
            for (const item of allMeta) {
              if (item.isFavorite) {
                favorites.push(item)
              } else {
                metaStore.delete(item.id)
                payloadStore.delete(item.id)
              }
            }
            return favorites
          }
        )
        entries.value = remaining.map(normalizeEntryMeta)
        lastSaveError.value = null
      } catch (error) {
        console.warn('Failed to clear non-favorite attempts:', error)
        lastSaveError.value = activeMessages.value.errors.dbClearError
      }
    })
  }

  const clearAll = async (): Promise<void> => {
    return withWriteLock(async () => {
      await ensureHydrated()
      if (!storageAvailable.value) return
      try {
        await runIdbTransaction(
          [IDB_STORES.ATTEMPTS_META, IDB_STORES.ATTEMPTS_PAYLOAD],
          'readwrite',
          async (tx) => {
            tx.objectStore(IDB_STORES.ATTEMPTS_META).clear()
            tx.objectStore(IDB_STORES.ATTEMPTS_PAYLOAD).clear()
          }
        )
        entries.value = []
        lastSaveError.value = null
      } catch (error) {
        console.warn('Failed to clear all attempts:', error)
        lastSaveError.value = activeMessages.value.errors.dbClearError
      }
    })
  }

  return {
    entries,
    drafts,
    isHydrated,
    storageAvailable,
    sortedEntries,
    sortedDrafts,
    nonFavoriteCount,
    favoriteCount,
    lastSaveError,
    ensureHydrated,
    saveOrUpdateAttempt,
    saveDraft,
    getFullEntry,
    getFullDraft,
    deleteDraft,
    updateAttemptManualScores,
    toggleFavorite,
    deleteEntry,
    clearNonFavorites,
    clearAll,
    rehydrateFromStorage,
  }
})
