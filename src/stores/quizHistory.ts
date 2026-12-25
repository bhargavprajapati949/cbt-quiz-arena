import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  QuestionStatus,
  type AttemptRecord,
  type HistoryEntry,
  type HistorySummary,
  type InProgressDraft,
  type RawQuestion,
  type SessionConfig,
} from '@/types'
import { computeScoringResult } from '@/lib/resultAnalytics'

export const HISTORY_STORAGE_KEY = 'quizHistory'
export const DRAFTS_STORAGE_KEY = 'quizDrafts'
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
  endsAt?: number
  savedAt?: string
}

const cloneValue = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const isQuotaError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false
  if (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true
  }
  return /quota/i.test(error.message)
}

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

const readStoredEntries = (): HistoryEntry[] => {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is HistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.completedAt === 'string' &&
        Array.isArray(item.questions) &&
        typeof item.attempts === 'object' &&
        item.attempts !== null &&
        typeof item.config === 'object' &&
        item.config !== null &&
        typeof item.summary === 'object' &&
        item.summary !== null
    ).map((item) => ({
      ...item,
      isFavorite: Boolean(item.isFavorite),
      wasPausedOrResumed: Boolean(item.wasPausedOrResumed),
      overtimeSec: typeof item.overtimeSec === 'number' && item.overtimeSec > 0 ? item.overtimeSec : 0,
      // Recompute summary on load so older saved attempts automatically reflect updated scoring rules
      // (e.g., blank subjective questions no longer showing as pending grading).
      summary: buildHistorySummary(
        item.questions,
        item.attempts,
        Boolean(item.config.enableNegativeMarking)
      ),
    }))
  } catch {
    return []
  }
}

const readStoredDrafts = (): InProgressDraft[] => {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is InProgressDraft =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.savedAt === 'string' &&
        Array.isArray(item.questions) &&
        typeof item.attempts === 'object' &&
        item.attempts !== null &&
        typeof item.config === 'object' &&
        item.config !== null
    ).map((item) => ({
      ...item,
      hasSeenInstructions: Boolean(item.hasSeenInstructions),
      wasPausedOrResumed: Boolean(item.wasPausedOrResumed),
      currentIndex: typeof item.currentIndex === 'number' ? item.currentIndex : 0,
      timeRemainingSec: typeof item.timeRemainingSec === 'number' ? item.timeRemainingSec : 0,
      overtimeSec: typeof item.overtimeSec === 'number' && item.overtimeSec > 0 ? item.overtimeSec : 0,
      overtimeAccepted: Boolean(item.overtimeAccepted),
      answeredCount: countAnswered(item.questions, item.attempts),
    }))
  } catch {
    return []
  }
}

const buildHistorySummary = (
  questions: RawQuestion[],
  attempts: Record<string | number, AttemptRecord>,
  enableNegativeMarking: boolean,
  manualScores?: Record<string | number, number | undefined>
): HistorySummary => {
  const scoring = computeScoringResult(questions, attempts, enableNegativeMarking, manualScores)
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

/**
 * Drops the oldest non-favorite entry in-place. Returns true if an entry was removed.
 */
const dropOldestNonFavorite = (list: HistoryEntry[]): boolean => {
  let oldestIdx = -1
  let oldestTime = Infinity

  for (let i = 0; i < list.length; i++) {
    if (list[i].isFavorite) continue
    const t = new Date(list[i].completedAt).getTime()
    const safeT = Number.isNaN(t) ? 0 : t
    if (safeT <= oldestTime) {
      oldestTime = safeT
      oldestIdx = i
    }
  }

  if (oldestIdx === -1) return false
  list.splice(oldestIdx, 1)
  return true
}

const enforceNonFavoriteCap = (list: HistoryEntry[]): number => {
  let pruned = 0
  while (list.filter((e) => !e.isFavorite).length > MAX_NON_FAVORITE_HISTORY) {
    if (!dropOldestNonFavorite(list)) break
    pruned++
  }
  return pruned
}

const dropOldestDraft = (list: InProgressDraft[], protectedId?: string): boolean => {
  let oldestIdx = -1
  let oldestTime = Infinity

  for (let i = 0; i < list.length; i++) {
    if (list[i].id === protectedId) continue
    const t = new Date(list[i].savedAt).getTime()
    const safeT = Number.isNaN(t) ? 0 : t
    if (safeT <= oldestTime) {
      oldestTime = safeT
      oldestIdx = i
    }
  }

  if (oldestIdx === -1) return false
  list.splice(oldestIdx, 1)
  return true
}

export const createAttemptId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `attempt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export const useQuizHistoryStore = defineStore('quizHistory', () => {
  const entries = ref<HistoryEntry[]>(readStoredEntries())
  const drafts = ref<InProgressDraft[]>(readStoredDrafts())
  const lastSaveError = ref<string | null>(null)

  const sortedEntries = computed<HistoryEntry[]>(() => {
    return [...entries.value].sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) {
        return a.isFavorite ? -1 : 1
      }
      const timeA = new Date(a.completedAt).getTime()
      const timeB = new Date(b.completedAt).getTime()
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
    })
  })

  const sortedDrafts = computed<InProgressDraft[]>(() => {
    return [...drafts.value].sort((a, b) => {
      const timeA = new Date(a.savedAt).getTime()
      const timeB = new Date(b.savedAt).getTime()
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA)
    })
  })

  const nonFavoriteCount = computed(() => entries.value.filter((e) => !e.isFavorite).length)
  const favoriteCount = computed(() => entries.value.filter((e) => e.isFavorite).length)

  const persistList = (candidate: HistoryEntry[], protectedId?: string): SaveHistoryResult => {
    let prunedCount = enforceNonFavoriteCap(candidate)

    while (true) {
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(candidate))
        entries.value = candidate
        lastSaveError.value = null
        return { saved: true, prunedCount }
      } catch (error) {
        if (!isQuotaError(error)) {
          const message = 'Unable to save test history in this browser.'
          lastSaveError.value = message
          return { saved: false, prunedCount, error: message }
        }

        // Only auto-prune oldest non-favorite entries (never auto-delete favorites).
        let oldestIdx = -1
        let oldestTime = Infinity
        for (let i = 0; i < candidate.length; i++) {
          const item = candidate[i]
          if (item.isFavorite || item.id === protectedId) continue
          const t = new Date(item.completedAt).getTime()
          const safeT = Number.isNaN(t) ? 0 : t
          if (safeT <= oldestTime) {
            oldestTime = safeT
            oldestIdx = i
          }
        }

        if (oldestIdx === -1) {
          const message =
            'Browser storage is full, so this attempt could not be saved to Recent Attempts. Delete older attempts or export HTML to keep a copy.'
          lastSaveError.value = message
          return { saved: false, prunedCount, error: message }
        }

        candidate.splice(oldestIdx, 1)
        prunedCount++
      }
    }
  }

  const persistDrafts = (candidate: InProgressDraft[], protectedId?: string): SaveHistoryResult => {
    let prunedCount = 0
    while (candidate.length > MAX_SAVED_DRAFTS) {
      if (!dropOldestDraft(candidate, protectedId)) break
      prunedCount++
    }

    while (true) {
      try {
        localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(candidate))
        drafts.value = candidate
        lastSaveError.value = null
        return { saved: true, prunedCount }
      } catch (error) {
        if (!isQuotaError(error)) {
          const message = 'Unable to save in-progress test in this browser.'
          lastSaveError.value = message
          return { saved: false, prunedCount, error: message }
        }
        if (!dropOldestDraft(candidate, protectedId)) {
          const message =
            'Browser storage is full, so this test could not be saved for later. Delete older saved attempts or finish this test now.'
          lastSaveError.value = message
          return { saved: false, prunedCount, error: message }
        }
        prunedCount++
      }
    }
  }

  const saveOrUpdateAttempt = (input: SaveAttemptInput): SaveHistoryResult => {
    const candidate = cloneValue(entries.value)
    const clonedConfig = cloneValue(input.config)
    const clonedQuestions = cloneValue(input.questions)
    const clonedAttempts = cloneValue(input.attempts)
    const summary = buildHistorySummary(
      clonedQuestions,
      clonedAttempts,
      clonedConfig.enableNegativeMarking,
      input.manualScores
    )

    const existingIdx = candidate.findIndex((e) => e.id === input.id)
    const safeOvertime = typeof input.overtimeSec === 'number' && input.overtimeSec > 0 ? input.overtimeSec : 0
    if (existingIdx !== -1) {
      const existing = candidate[existingIdx]
      candidate[existingIdx] = {
        ...existing,
        wasPausedOrResumed: Boolean(input.wasPausedOrResumed ?? existing.wasPausedOrResumed),
        config: clonedConfig,
        questions: clonedQuestions,
        attempts: clonedAttempts,
        timeRemainingSec: input.timeRemainingSec,
        overtimeSec: safeOvertime,
        summary,
      }
    } else {
      const newEntry: HistoryEntry = {
        id: input.id,
        completedAt: input.completedAt ?? new Date().toISOString(),
        isFavorite: false,
        wasPausedOrResumed: Boolean(input.wasPausedOrResumed),
        config: clonedConfig,
        questions: clonedQuestions,
        attempts: clonedAttempts,
        timeRemainingSec: input.timeRemainingSec,
        overtimeSec: safeOvertime,
        summary,
      }
      candidate.unshift(newEntry)
    }

    return persistList(candidate, input.id)
  }

  const saveDraft = (input: SaveDraftInput): SaveHistoryResult => {
    const candidate = cloneValue(drafts.value)
    const clonedConfig = cloneValue(input.config)
    const clonedQuestions = cloneValue(input.questions)
    const clonedAttempts = cloneValue(input.attempts)
    const isStrict = Boolean(clonedConfig.strictExamClock)
    const safeOvertime =
      !isStrict && typeof input.overtimeSec === 'number' && input.overtimeSec > 0
        ? input.overtimeSec
        : 0
    const isPaused = !isStrict && input.hasSeenInstructions

    const draft: InProgressDraft = {
      id: input.id,
      savedAt: input.savedAt ?? new Date().toISOString(),
      hasSeenInstructions: input.hasSeenInstructions,
      wasPausedOrResumed: Boolean(input.wasPausedOrResumed || (isPaused && (input.timeRemainingSec > 0 || Boolean(input.overtimeAccepted)))),
      config: clonedConfig,
      questions: clonedQuestions,
      attempts: clonedAttempts,
      currentIndex: Math.min(Math.max(0, input.currentIndex), Math.max(0, clonedQuestions.length - 1)),
      timeRemainingSec: Math.max(0, input.timeRemainingSec),
      overtimeSec: safeOvertime,
      overtimeAccepted: !isStrict && Boolean(input.overtimeAccepted),
      // Only keep wall-clock deadline when strictExamClock is enabled.
      endsAt: isStrict ? input.endsAt : undefined,
      answeredCount: countAnswered(clonedQuestions, clonedAttempts),
    }

    const existingIdx = candidate.findIndex((d) => d.id === input.id)
    if (existingIdx !== -1) {
      candidate[existingIdx] = draft
    } else {
      candidate.unshift(draft)
    }

    return persistDrafts(candidate, input.id)
  }

  const deleteDraft = (id: string): void => {
    const candidate = cloneValue(drafts.value).filter((d) => d.id !== id)
    persistDrafts(candidate)
  }

  const getDraftById = (id: string): InProgressDraft | undefined => {
    return drafts.value.find((d) => d.id === id)
  }

  const updateAttemptManualScores = (
    id: string,
    attempts: Record<string | number, AttemptRecord>,
    enableNegativeMarking: boolean,
    questions: RawQuestion[]
  ): SaveHistoryResult => {
    const candidate = cloneValue(entries.value)
    const idx = candidate.findIndex((e) => e.id === id)
    if (idx === -1) {
      return { saved: false, prunedCount: 0 }
    }
    const clonedAttempts = cloneValue(attempts)
    candidate[idx] = {
      ...candidate[idx],
      attempts: clonedAttempts,
      summary: buildHistorySummary(questions, clonedAttempts, enableNegativeMarking),
    }
    return persistList(candidate, id)
  }

  const toggleFavorite = (id: string): void => {
    const candidate = cloneValue(entries.value)
    const idx = candidate.findIndex((e) => e.id === id)
    if (idx === -1) return
    candidate[idx] = {
      ...candidate[idx],
      isFavorite: !candidate[idx].isFavorite,
    }
    // Persist directly without pruning when toggling off so un-starred items don't vanish abruptly.
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(candidate))
      entries.value = candidate
      lastSaveError.value = null
    } catch {
      lastSaveError.value = 'Unable to update favorite status in browser storage.'
    }
  }

  const deleteEntry = (id: string): void => {
    const candidate = cloneValue(entries.value).filter((e) => e.id !== id)
    persistList(candidate)
  }

  const clearNonFavorites = (): void => {
    const candidate = cloneValue(entries.value).filter((e) => e.isFavorite)
    persistList(candidate)
  }

  const clearAll = (): void => {
    entries.value = []
    lastSaveError.value = null
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY)
    } catch {
      // Ignore storage removal errors
    }
  }

  const getEntryById = (id: string): HistoryEntry | undefined => {
    return entries.value.find((e) => e.id === id)
  }

  const rehydrateFromStorage = (): void => {
    entries.value = readStoredEntries()
    drafts.value = readStoredDrafts()
    lastSaveError.value = null
  }

  return {
    entries,
    drafts,
    sortedEntries,
    sortedDrafts,
    nonFavoriteCount,
    favoriteCount,
    lastSaveError,
    saveOrUpdateAttempt,
    saveDraft,
    deleteDraft,
    getDraftById,
    updateAttemptManualScores,
    toggleFavorite,
    deleteEntry,
    clearNonFavorites,
    clearAll,
    getEntryById,
    rehydrateFromStorage,
  }
})
