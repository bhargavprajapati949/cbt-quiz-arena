<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  MAX_NON_FAVORITE_HISTORY,
  MAX_SAVED_DRAFTS,
  createAttemptId,
  useQuizHistoryStore,
} from '@/stores/quizHistory'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
import type { HistoryEntryMeta, InProgressDraftMeta } from '@/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Eye,
  History,
  Loader2,
  PauseCircle,
  Play,
  RotateCcw,
  Star,
  Timer,
  Trash2,
} from 'lucide-vue-next'
import {
  formatDurationSec,
  formatMark,
  isDefaultMarkingScheme,
  resolveMarkingScheme,
} from '@/lib/resultAnalytics'

const historyStore = useQuizHistoryStore()
const sessionStore = useTestSessionStore()
const router = useRouter()
const { initializeTest } = useCbtEngine()

const showClearDialog = ref(false)
const pendingDeleteFavorite = ref<HistoryEntryMeta | null>(null)
const pendingDiscardDraft = ref<InProgressDraftMeta | null>(null)
const busyItemId = ref<string | null>(null)
const actionError = ref<string>('')

const entries = computed(() => historyStore.sortedEntries)
const drafts = computed(() => historyStore.sortedDrafts)
const hasMixedHistory = computed(
  () => historyStore.favoriteCount > 0 && historyStore.nonFavoriteCount > 0
)

// Run a lightweight 1-second ticker only while at least one strict-mode draft with a live deadline exists.
const nowMs = ref<number>(Date.now())
let draftTicker: number | null = null

const hasLiveStrictDraft = computed(() =>
  drafts.value.some((d) => Boolean(d.config.strictExamClock) && d.hasSeenInstructions && Boolean(d.endsAt))
)

const stopDraftTicker = () => {
  if (draftTicker !== null) {
    clearInterval(draftTicker)
    draftTicker = null
  }
}

watch(
  hasLiveStrictDraft,
  (needed) => {
    stopDraftTicker()
    if (needed) {
      nowMs.value = Date.now()
      draftTicker = window.setInterval(() => {
        nowMs.value = Date.now()
      }, 1000)
    }
  },
  { immediate: true }
)

onUnmounted(() => {
  stopDraftTicker()
})

const clone = <T>(val: T): T => JSON.parse(JSON.stringify(val)) as T

const formatAttemptDate = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatClock = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const formatDeadline = (endsAt: number): string => {
  return new Date(endsAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
}

const getDraftRemainingSec = (draft: InProgressDraftMeta): number => {
  if (!draft.hasSeenInstructions || !draft.config.strictExamClock || !draft.endsAt) {
    return Math.max(0, draft.timeRemainingSec)
  }
  return Math.max(0, Math.round((draft.endsAt - nowMs.value) / 1000))
}

const isDraftExpired = (draft: InProgressDraftMeta): boolean => {
  return (
    draft.hasSeenInstructions &&
    Boolean(draft.config.strictExamClock) &&
    Boolean(draft.endsAt) &&
    getDraftRemainingSec(draft) <= 0
  )
}

const isDraftTimeUpUndecided = (draft: InProgressDraftMeta): boolean => {
  return (
    draft.hasSeenInstructions &&
    !draft.config.strictExamClock &&
    draft.timeRemainingSec <= 0 &&
    !draft.overtimeAccepted
  )
}

const isDraftOvertime = (draft: InProgressDraftMeta): boolean => {
  return (
    draft.hasSeenInstructions &&
    !draft.config.strictExamClock &&
    Boolean(draft.overtimeAccepted)
  )
}

const stripRetrySuffix = (title?: string): string => {
  if (!title) return ''
  return title.trim().replace(/\s*[—-]\s*Retry$/i, '').trim()
}

// Protect an active unsaved test session if the user clicks an item here while an active test exists.
const stashActiveSessionIfAny = async (): Promise<boolean> => {
  if (!sessionStore.isActive || sessionStore.isCompleted) return true
  const id = sessionStore.currentAttemptId || createAttemptId()
  const isStrict = Boolean(sessionStore.config.strictExamClock)
  const isPaused =
    !isStrict &&
    sessionStore.hasSeenInstructions &&
    (sessionStore.timeRemainingSec > 0 || Boolean(sessionStore.overtimeAccepted))
  const remaining =
    isStrict && sessionStore.hasSeenInstructions && sessionStore.endsAt
      ? Math.max(0, Math.round((sessionStore.endsAt - Date.now()) / 1000))
      : sessionStore.timeRemainingSec
  const saved = await historyStore.saveDraft({
    id,
    config: sessionStore.config,
    questions: sessionStore.questions,
    attempts: sessionStore.attempts,
    currentIndex: sessionStore.currentIndex,
    timeRemainingSec: remaining,
    overtimeSec: isStrict ? 0 : sessionStore.overtimeSec,
    overtimeAccepted: !isStrict && Boolean(sessionStore.overtimeAccepted),
    hasSeenInstructions: sessionStore.hasSeenInstructions,
    wasPausedOrResumed: sessionStore.wasPausedOrResumed || isPaused,
    endsAt: isStrict ? sessionStore.endsAt : undefined,
  })
  if (!saved.saved) {
    actionError.value = saved.error || 'Could not save your current active test before switching.'
    return false
  }
  return true
}

const resumeDraft = async (draft: InProgressDraftMeta) => {
  if (busyItemId.value) return
  if (isDraftExpired(draft)) {
    await submitExpiredDraft(draft)
    return
  }
  actionError.value = ''
  busyItemId.value = draft.id
  try {
    const fullDraft = await historyStore.getFullDraft(draft.id)
    if (!fullDraft) {
      actionError.value = 'Unable to load this saved draft from browser storage.'
      return
    }
    const stashed = await stashActiveSessionIfAny()
    if (!stashed) return

    const isStrict = Boolean(fullDraft.config.strictExamClock)
    const remaining = getDraftRemainingSec(fullDraft)
    const shouldMarkPaused = Boolean(
      fullDraft.wasPausedOrResumed ||
      (!isStrict && fullDraft.hasSeenInstructions && (remaining > 0 || Boolean(fullDraft.overtimeAccepted)))
    )

    sessionStore.currentAttemptId = fullDraft.id
    sessionStore.isActive = true
    sessionStore.isCompleted = false
    sessionStore.hasSeenInstructions = fullDraft.hasSeenInstructions
    sessionStore.wasPausedOrResumed = shouldMarkPaused
    // Leave endsAt undefined in flexible mode so TestView restores exact remaining/overtime seconds.
    sessionStore.endsAt = isStrict ? fullDraft.endsAt : undefined
    sessionStore.config = clone(fullDraft.config)
    sessionStore.questions = clone(fullDraft.questions)
    sessionStore.attempts = clone(fullDraft.attempts)
    sessionStore.currentIndex = Math.min(fullDraft.currentIndex, Math.max(0, fullDraft.questions.length - 1))
    sessionStore.timeRemainingSec = remaining
    sessionStore.overtimeSec = !isStrict ? (fullDraft.overtimeSec ?? 0) : 0
    sessionStore.overtimeAccepted = !isStrict && Boolean(fullDraft.overtimeAccepted)
    sessionStore.isSubmitDialogOpen = false
    sessionStore.isInstructionsOpen = false
    sessionStore.isTimeUpDialogOpen = false
    await historyStore.deleteDraft(fullDraft.id)
    router.push('/test')
  } finally {
    busyItemId.value = null
  }
}

const submitExpiredDraft = async (draft: InProgressDraftMeta) => {
  if (busyItemId.value) return
  actionError.value = ''
  busyItemId.value = draft.id
  try {
    const fullDraft = await historyStore.getFullDraft(draft.id)
    if (!fullDraft) {
      actionError.value = 'Unable to load this saved draft from browser storage.'
      return
    }
    const stashed = await stashActiveSessionIfAny()
    if (!stashed) return

    const saved = await historyStore.saveOrUpdateAttempt({
      id: fullDraft.id,
      config: fullDraft.config,
      questions: fullDraft.questions,
      attempts: fullDraft.attempts,
      timeRemainingSec: 0,
      overtimeSec: 0,
      wasPausedOrResumed: fullDraft.wasPausedOrResumed,
    })
    if (!saved.saved) {
      actionError.value = saved.error || 'Could not save completed result to browser storage.'
      return
    }

    sessionStore.currentAttemptId = fullDraft.id
    sessionStore.isActive = true
    sessionStore.isCompleted = true
    sessionStore.hasSeenInstructions = true
    sessionStore.wasPausedOrResumed = Boolean(fullDraft.wasPausedOrResumed)
    sessionStore.endsAt = undefined
    sessionStore.config = clone(fullDraft.config)
    sessionStore.questions = clone(fullDraft.questions)
    sessionStore.attempts = clone(fullDraft.attempts)
    sessionStore.currentIndex = 0
    sessionStore.timeRemainingSec = 0
    sessionStore.overtimeSec = 0
    sessionStore.overtimeAccepted = false
    sessionStore.isSubmitDialogOpen = false
    sessionStore.isInstructionsOpen = false
    sessionStore.isTimeUpDialogOpen = false

    await historyStore.deleteDraft(fullDraft.id)
    router.push('/result')
  } finally {
    busyItemId.value = null
  }
}

const requestDiscardDraft = async (draft: InProgressDraftMeta) => {
  if (draft.answeredCount > 0) {
    pendingDiscardDraft.value = draft
    return
  }
  await historyStore.deleteDraft(draft.id)
}

const confirmDiscardDraft = async () => {
  if (pendingDiscardDraft.value) {
    await historyStore.deleteDraft(pendingDiscardDraft.value.id)
  }
  pendingDiscardDraft.value = null
}

const viewResult = async (entry: HistoryEntryMeta) => {
  if (busyItemId.value) return
  actionError.value = ''
  busyItemId.value = entry.id
  try {
    const fullEntry = await historyStore.getFullEntry(entry.id)
    if (!fullEntry) {
      actionError.value = 'Unable to load this attempt from browser storage.'
      return
    }
    const stashed = await stashActiveSessionIfAny()
    if (!stashed) return

    sessionStore.currentAttemptId = fullEntry.id
    sessionStore.isActive = true
    sessionStore.isCompleted = true
    sessionStore.hasSeenInstructions = true
    sessionStore.wasPausedOrResumed = Boolean(fullEntry.wasPausedOrResumed)
    sessionStore.endsAt = undefined
    sessionStore.config = clone(fullEntry.config)
    sessionStore.questions = clone(fullEntry.questions)
    sessionStore.attempts = clone(fullEntry.attempts)
    sessionStore.currentIndex = 0
    sessionStore.timeRemainingSec = fullEntry.timeRemainingSec
    sessionStore.overtimeSec = fullEntry.overtimeSec ?? 0
    sessionStore.overtimeAccepted = (fullEntry.overtimeSec ?? 0) > 0
    sessionStore.isSubmitDialogOpen = false
    sessionStore.isInstructionsOpen = false
    sessionStore.isTimeUpDialogOpen = false
    router.push('/result')
  } finally {
    busyItemId.value = null
  }
}

const retakeAttempt = async (entry: HistoryEntryMeta) => {
  if (busyItemId.value) return
  actionError.value = ''
  busyItemId.value = entry.id
  try {
    const fullEntry = await historyStore.getFullEntry(entry.id)
    if (!fullEntry) {
      actionError.value = 'Unable to load this attempt from browser storage.'
      return
    }
    const stashed = await stashActiveSessionIfAny()
    if (!stashed) return

    const clonedQuestions = clone(fullEntry.questions)
    const cleanTitle = stripRetrySuffix(fullEntry.config.title)
    initializeTest(
      {
        ...(cleanTitle ? { title: cleanTitle } : {}),
        duration: Math.max(1, fullEntry.config.duration || clonedQuestions.length),
        questions: clonedQuestions,
      },
      fullEntry.config.enableNegativeMarking,
      {
        marksPerQuestion: fullEntry.config.marksPerQuestion,
        negativeMarks: fullEntry.config.negativeMarks,
        allowOtherOption: fullEntry.config.allowOtherOption ?? true,
        enableKeyboardShortcuts: fullEntry.config.enableKeyboardShortcuts ?? false,
        shuffleQuestions: fullEntry.config.shuffleQuestions ?? false,
        shuffleOptions: fullEntry.config.shuffleOptions ?? false,
        strictExamClock: fullEntry.config.strictExamClock ?? false,
      }
    )
    router.push('/test')
  } finally {
    busyItemId.value = null
  }
}

const handleClearNonFavorites = async () => {
  await historyStore.clearNonFavorites()
  showClearDialog.value = false
}

const handleClearAll = async () => {
  await historyStore.clearAll()
  showClearDialog.value = false
}

const requestDelete = async (entry: HistoryEntryMeta) => {
  if (entry.isFavorite) {
    pendingDeleteFavorite.value = entry
    return
  }
  await historyStore.deleteEntry(entry.id)
}

const confirmDeleteFavorite = async () => {
  if (pendingDeleteFavorite.value) {
    await historyStore.deleteEntry(pendingDeleteFavorite.value.id)
  }
  pendingDeleteFavorite.value = null
}
</script>

<template>
  <Card
    v-if="drafts.length > 0 || entries.length > 0"
    class="mb-6"
  >
    <CardHeader class="pb-3">
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div class="min-w-0 flex-1">
          <CardTitle
            as="h2"
            class="flex items-center gap-2 text-xl"
          >
            <History class="h-5 w-5" />
            Recent Attempts
          </CardTitle>
          <CardDescription class="mt-1">
            <template v-if="drafts.length > 0">
              Saved in-progress tests are kept separately (up to {{ MAX_SAVED_DRAFTS }}).
            </template>
            Last {{ MAX_NON_FAVORITE_HISTORY }} non-favorite completed attempts are kept automatically on this device. Star important tests to keep them pinned.
          </CardDescription>
        </div>

        <Button
          v-if="entries.length > 0"
          type="button"
          variant="ghost"
          size="sm"
          class="min-h-[36px] shrink-0 self-start text-xs text-muted-foreground hover:text-destructive gap-1.5"
          @click="showClearDialog = true"
        >
          <Trash2 class="h-3.5 w-3.5" />
          Clear History
        </Button>
      </div>
    </CardHeader>

    <CardContent class="space-y-2.5">
      <p
        v-if="actionError || historyStore.lastSaveError"
        class="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
      >
        {{ actionError || historyStore.lastSaveError }}
      </p>

      <!-- Saved In-Progress Drafts -->
      <div
        v-for="draft in drafts"
        :key="`draft-${draft.id}`"
        class="rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors"
        :class="isDraftExpired(draft)
          ? 'border-red-300/80 bg-red-50/40 dark:border-red-800/80 dark:bg-red-950/20'
          : (isDraftTimeUpUndecided(draft) || isDraftOvertime(draft))
            ? 'border-orange-300/80 bg-orange-50/40 dark:border-orange-800/80 dark:bg-orange-950/20'
            : 'border-blue-300/80 bg-blue-50/40 dark:border-blue-800/70 dark:bg-blue-950/20'"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
              :class="isDraftExpired(draft)
                ? 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
                : isDraftTimeUpUndecided(draft)
                  ? 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300'
                  : isDraftOvertime(draft)
                    ? 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300'
                    : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'"
            >
              <Timer
                v-if="isDraftOvertime(draft) || isDraftTimeUpUndecided(draft)"
                class="h-2.5 w-2.5"
              />
              <Clock
                v-else
                class="h-2.5 w-2.5"
              />
              <template v-if="isDraftExpired(draft)">
                Time Expired
              </template>
              <template v-else-if="isDraftTimeUpUndecided(draft)">
                Time Up
              </template>
              <template v-else-if="isDraftOvertime(draft)">
                Overtime
              </template>
              <template v-else>
                In Progress
              </template>
            </span>
            <p class="text-sm font-semibold text-foreground truncate max-w-full">
              {{ draft.config.title || 'Quiz' }}
            </p>
            <span
              v-if="!draft.config.strictExamClock && draft.hasSeenInstructions && !isDraftTimeUpUndecided(draft)"
              class="inline-flex items-center gap-1 rounded-full bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300 px-2 py-0.5 text-[10px] font-medium"
            >
              <PauseCircle class="h-2.5 w-2.5" />
              Paused
            </span>
          </div>
          <div class="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span class="whitespace-nowrap">Saved {{ formatAttemptDate(draft.savedAt) }} · {{ draft.answeredCount }}/{{ draft.questionCount }} answered</span>
            <span
              v-if="isDraftExpired(draft)"
              class="whitespace-nowrap font-medium text-red-700 dark:text-red-300"
            >
              Ended at {{ draft.endsAt ? formatDeadline(draft.endsAt) : '00:00' }}
            </span>
            <span
              v-else-if="isDraftTimeUpUndecided(draft)"
              class="whitespace-nowrap font-medium text-orange-700 dark:text-orange-300"
            >
              Choose Submit or Overtime
            </span>
            <span
              v-else-if="isDraftOvertime(draft)"
              class="whitespace-nowrap font-medium text-orange-700 dark:text-orange-300"
            >
              <strong class="font-mono">+{{ formatClock(draft.overtimeSec ?? 0) }}</strong> overtime
            </span>
            <span
              v-else-if="!draft.hasSeenInstructions"
              class="whitespace-nowrap font-medium text-foreground"
            >
              Not started · {{ formatClock(draft.timeRemainingSec) }}
            </span>
            <span
              v-else
              class="whitespace-nowrap"
            >
              <strong class="font-mono font-medium text-foreground">{{ formatClock(getDraftRemainingSec(draft)) }}</strong> left
              <template v-if="draft.config.strictExamClock && draft.endsAt">
                (until {{ formatDeadline(draft.endsAt) }})
              </template>
            </span>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <Button
            v-if="isDraftExpired(draft)"
            type="button"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1 bg-blue-600 hover:bg-blue-700 text-white"
            :disabled="busyItemId === draft.id"
            @click="submitExpiredDraft(draft)"
          >
            <Loader2
              v-if="busyItemId === draft.id"
              class="h-3.5 w-3.5 animate-spin"
            />
            <BarChart3
              v-else
              class="h-3.5 w-3.5"
            />
            Submit &amp; View Result
          </Button>
          <template v-else-if="isDraftTimeUpUndecided(draft)">
            <Button
              type="button"
              size="sm"
              class="h-9 sm:h-8 text-xs gap-1 bg-blue-600 hover:bg-blue-700 text-white"
              :disabled="busyItemId === draft.id"
              @click="submitExpiredDraft(draft)"
            >
              <Loader2
                v-if="busyItemId === draft.id"
                class="h-3.5 w-3.5 animate-spin"
              />
              <BarChart3
                v-else
                class="h-3.5 w-3.5"
              />
              Submit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="h-9 sm:h-8 text-xs gap-1"
              :disabled="busyItemId === draft.id"
              @click="resumeDraft(draft)"
            >
              <Timer class="h-3.5 w-3.5" />
              Overtime
            </Button>
          </template>
          <Button
            v-else
            type="button"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1 bg-blue-600 hover:bg-blue-700 text-white"
            :disabled="busyItemId === draft.id"
            @click="resumeDraft(draft)"
          >
            <Loader2
              v-if="busyItemId === draft.id"
              class="h-3.5 w-3.5 animate-spin"
            />
            <Play
              v-else
              class="h-3.5 w-3.5"
            />
            {{ isDraftOvertime(draft) ? 'Resume Overtime' : 'Resume' }}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-destructive ml-auto sm:ml-0"
            :disabled="busyItemId === draft.id"
            :aria-label="`Discard ${draft.config.title || 'Quiz'} draft`"
            @click="requestDiscardDraft(draft)"
          >
            <Trash2 class="h-4 w-4" />
          </Button>
        </div>
      </div>

      <!-- Completed Attempts -->
      <div
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border bg-background p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors"
        :class="entry.isFavorite ? 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50/30 dark:bg-amber-950/15' : ''"
      >
        <div class="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            class="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-pressed="entry.isFavorite"
            :aria-label="entry.isFavorite ? `Remove ${entry.config.title || 'Quiz'} from favorites` : `Favorite ${entry.config.title || 'Quiz'}`"
            @click="historyStore.toggleFavorite(entry.id)"
          >
            <Star
              class="h-4 w-4"
              :class="entry.isFavorite
                ? 'fill-amber-400 text-amber-500 dark:text-amber-400'
                : 'text-muted-foreground'"
            />
          </button>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <p class="text-sm font-semibold text-foreground truncate max-w-full">
                {{ entry.config.title || 'Quiz' }}
              </p>
              <span
                v-if="!isDefaultMarkingScheme(entry.config)"
                class="inline-flex items-center rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-medium text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                +{{ formatMark(resolveMarkingScheme(entry.config).marksPerQuestion) }} / {{ resolveMarkingScheme(entry.config).negativePenalty > 0 ? `-${formatMark(resolveMarkingScheme(entry.config).negativePenalty)}` : '0' }}
              </span>
              <span
                v-if="entry.summary.pendingGrading > 0"
                class="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                :title="`${entry.summary.pendingGrading} written/custom answer${entry.summary.pendingGrading === 1 ? '' : 's'} waiting for manual grading in View Result`"
              >
                {{ entry.summary.pendingGrading }} to grade
              </span>
              <span
                v-if="(entry.overtimeSec ?? 0) > 0"
                class="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-medium text-orange-800 dark:bg-orange-950/60 dark:text-orange-300"
              >
                <Timer class="h-2.5 w-2.5" />
                +{{ formatDurationSec(entry.overtimeSec ?? 0) }} overtime
              </span>
              <span
                v-if="entry.wasPausedOrResumed"
                class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <PauseCircle class="h-2.5 w-2.5" />
                Resumed
              </span>
            </div>
            <div class="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span class="whitespace-nowrap">{{ formatAttemptDate(entry.completedAt) }} · {{ entry.questionCount }} Qs</span>
              <span class="whitespace-nowrap">
                <strong class="font-medium text-foreground">
                  {{ entry.summary.total.toFixed(2) }} / {{ entry.summary.maxMarks }} ({{ entry.summary.scorePct.toFixed(1) }}%)
                </strong>
                <template v-if="entry.summary.accuracyPct !== null">
                  · {{ entry.summary.accuracyPct.toFixed(1) }}% accuracy
                </template>
              </span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:pl-0 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1"
            :disabled="busyItemId === entry.id"
            @click="viewResult(entry)"
          >
            <Loader2
              v-if="busyItemId === entry.id"
              class="h-3.5 w-3.5 animate-spin"
            />
            <Eye
              v-else
              class="h-3.5 w-3.5"
            />
            View Result
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1"
            :disabled="busyItemId === entry.id"
            @click="retakeAttempt(entry)"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            Retake
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-destructive ml-auto sm:ml-0"
            :disabled="busyItemId === entry.id"
            :aria-label="`Delete ${entry.config.title || 'Quiz'} attempt`"
            @click="requestDelete(entry)"
          >
            <Trash2 class="h-4 w-4" />
          </Button>
        </div>
      </div>
    </CardContent>
  </Card>

  <Dialog
    :open="showClearDialog"
    @update:open="(val: boolean) => { showClearDialog = val }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Clear Recent Attempts?
        </DialogTitle>
        <DialogDescription>
          <template v-if="historyStore.favoriteCount > 0 && historyStore.nonFavoriteCount > 0">
            You have <strong>{{ historyStore.favoriteCount }}</strong> starred attempt(s) and <strong>{{ historyStore.nonFavoriteCount }}</strong> regular attempt(s). Starred attempts are kept safe unless you choose to delete everything.
          </template>
          <template v-else-if="historyStore.favoriteCount > 0">
            All <strong>{{ historyStore.favoriteCount }}</strong> saved attempt(s) are starred. Deleting all will permanently remove your favorites from this browser.
          </template>
          <template v-else>
            This will permanently delete all <strong>{{ historyStore.nonFavoriteCount }}</strong> completed attempt(s) from this browser.
          </template>
          <template v-if="drafts.length > 0">
            Your in-progress draft(s) will not be deleted.
          </template>
        </DialogDescription>
      </DialogHeader>

      <DialogFooter
        class="pt-2"
        :class="hasMixedHistory ? 'flex-col sm:flex-col gap-2 sm:gap-x-0' : 'flex-col-reverse sm:flex-row gap-2'"
      >
        <template v-if="hasMixedHistory">
          <Button
            type="button"
            class="w-full bg-blue-600 hover:bg-blue-700 text-white"
            @click="handleClearNonFavorites"
          >
            Clear Non-Favorites ({{ historyStore.nonFavoriteCount }})
          </Button>
          <Button
            type="button"
            variant="destructive"
            class="w-full"
            @click="handleClearAll"
          >
            Delete All (incl. Favorites)
          </Button>
          <Button
            type="button"
            variant="outline"
            class="w-full"
            @click="showClearDialog = false"
          >
            Cancel
          </Button>
        </template>

        <template v-else>
          <Button
            type="button"
            variant="outline"
            class="w-full sm:w-auto"
            @click="showClearDialog = false"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            class="w-full sm:w-auto"
            @click="handleClearAll"
          >
            Delete All ({{ entries.length }})
          </Button>
        </template>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <Dialog
    :open="Boolean(pendingDeleteFavorite)"
    @update:open="(val: boolean) => { if (!val) pendingDeleteFavorite = null }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Delete Starred Attempt?
        </DialogTitle>
        <DialogDescription>
          <strong>{{ pendingDeleteFavorite?.config.title || 'Quiz' }}</strong> is starred as a favorite. Are you sure you want to permanently remove it from this browser?
        </DialogDescription>
      </DialogHeader>
      <DialogFooter class="flex-col sm:flex-row gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          class="w-full sm:w-auto"
          @click="pendingDeleteFavorite = null"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          class="w-full sm:w-auto"
          @click="confirmDeleteFavorite"
        >
          Delete Attempt
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <Dialog
    :open="Boolean(pendingDiscardDraft)"
    @update:open="(val: boolean) => { if (!val) pendingDiscardDraft = null }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Discard In-Progress Test?
        </DialogTitle>
        <DialogDescription>
          You have answered <strong>{{ pendingDiscardDraft?.answeredCount }}</strong> question(s) in <strong>{{ pendingDiscardDraft?.config.title || 'Quiz' }}</strong>. Discarding will permanently remove this saved progress.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter class="flex-col sm:flex-row gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          class="w-full sm:w-auto"
          @click="pendingDiscardDraft = null"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          class="w-full sm:w-auto"
          @click="confirmDiscardDraft"
        >
          Discard Draft
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
