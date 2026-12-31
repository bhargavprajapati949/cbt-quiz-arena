<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import { buildResultFileBaseName } from '@/lib/resultFilename'
import { exportStandaloneUpdatedHtml } from '@/lib/exportInteractiveHtml'
import {
  buildQuestionReviews,
  computeScoringResult,
  computeTopicBreakdown,
  computeTotalTimeSpentSec,
  formatDurationSec,
  formatMark,
  getOutcomeCategory,
  resolveMarkingScheme,
} from '@/lib/resultAnalytics'
import {
  copyAiFeedbackMarkdown,
  downloadAiFeedbackMarkdown,
} from '@/lib/exportAiReport'
import { renderRichText, renderRichInline, hasVisualOptions } from '@/lib/renderRichContent'
import { useI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import PageHeader from '@/components/layout/PageHeader.vue'
import ExportResultMenu from '@/components/result/ExportResultMenu.vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Home,
  CheckCircle,
  XCircle,
  MinusCircle,
  Filter,
  PenLine,
  X,
  Flag,
  Clock,
  Lightbulb,
  RotateCcw,
  RefreshCw,
  Tag,
  PauseCircle,
  Timer,
} from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  standalone?: boolean
  isExportingHtml?: boolean
  exportedAt?: string
  pristineHtml?: string
}>(), {
  standalone: false,
  isExportingHtml: false,
  exportedAt: undefined,
  pristineHtml: undefined,
})

const emit = defineEmits<{
  downloadHtml: []
  exit: []
  retakeFull: []
  retryMissed: []
}>()

const store = useTestSessionStore()
const { locale, m, tf, formatDateTime } = useI18n()

const renderSafe = (text: string): string => renderRichText(text)
const renderSafeOption = (text: string): string => renderRichInline(text)

const proseScaleClass = computed(() => {
  switch (store.fontScale) {
    case 'sm':
      return 'prose-sm'
    case 'lg':
      return 'prose-base sm:prose-lg'
    case 'md':
    default:
      return 'prose-sm'
  }
})

// Local ref tracking manual scores separately (undefined = pending grading)
const manualScores = ref<Record<string | number, number | undefined>>({})

for (const q of store.questions) {
  const attempt = store.attempts[q.id]
  if (attempt && typeof attempt.manualScore === 'number') {
    manualScores.value[q.id] = attempt.manualScore
  }
}

const markingScheme = computed(() => resolveMarkingScheme(store.config))
const incorrectManualValue = computed(() =>
  markingScheme.value.negativePenalty > 0 ? -markingScheme.value.negativePenalty : 0
)

let manualSaveTimer: ReturnType<typeof setTimeout> | null = null
let hasPendingManualSave = false

const flushManualScoreSave = () => {
  if (manualSaveTimer !== null) {
    clearTimeout(manualSaveTimer)
    manualSaveTimer = null
  }
  if (!hasPendingManualSave) return
  hasPendingManualSave = false
  if (!props.standalone && store.currentAttemptId) {
    void useQuizHistoryStore().updateAttemptManualScores(
      store.currentAttemptId,
      store.attempts,
      store.config,
      store.questions
    )
  }
}

const scheduleManualScoreSave = (immediate: boolean) => {
  if (props.standalone || !store.currentAttemptId) return
  hasPendingManualSave = true
  if (immediate) {
    flushManualScoreSave()
    return
  }
  if (manualSaveTimer !== null) {
    clearTimeout(manualSaveTimer)
  }
  manualSaveTimer = setTimeout(() => {
    flushManualScoreSave()
  }, 250)
}

onBeforeUnmount(() => {
  flushManualScoreSave()
})

const updateManualScore = (qId: string | number, value: string, immediate = false) => {
  const minScore = incorrectManualValue.value
  const maxScore = markingScheme.value.marksPerQuestion
  if (value.trim() === '') {
    delete manualScores.value[qId]
    const attempt = store.attempts[qId]
    if (attempt) {
      attempt.manualScore = undefined
    }
  } else {
    const parsed = Math.min(maxScore, Math.max(minScore, parseFloat(value) || 0))
    manualScores.value[qId] = parsed
    const attempt = store.attempts[qId]
    if (attempt) {
      attempt.manualScore = parsed
    }
  }

  // Keep IndexedDB history summary synchronized when grading live attempts (never touch storage in standalone HTML).
  scheduleManualScoreSave(immediate)
}

const scoringResult = computed(() => {
  return computeScoringResult(
    store.questions,
    store.attempts,
    store.config,
    manualScores.value
  )
})

const questionReviews = computed(() => {
  return buildQuestionReviews(store.questions, store.attempts, manualScores.value)
})

const topicBreakdown = computed(() => computeTopicBreakdown(questionReviews.value))

const overtimeLabel = computed<string | null>(() => {
  const sec = store.overtimeSec ?? 0
  return sec > 0 ? formatDurationSec(sec) : null
})

const pausePillLabel = computed<string | null>(() => {
  const count = store.pauseCount ?? 0
  const sec = store.totalPausedSec ?? 0
  if (count > 0) {
    if (sec > 0) {
      return tf(m.value.result.pausedTelemetryPill, {
        count,
        time: formatDurationSec(sec),
      })
    }
    return tf(m.value.result.pausedCountOnlyPill, { count })
  }
  return store.wasPausedOrResumed ? m.value.result.resumedPill : null
})

const totalTimeSpentLabel = computed<string | null>(() => {
  const usedSec = computeTotalTimeSpentSec(
    store.config.duration,
    store.timeRemainingSec,
    store.overtimeSec
  )
  return usedSec !== null ? formatDurationSec(usedSec) : null
})

const markedCount = computed(() => questionReviews.value.filter((r) => r.isMarkedForReview).length)
const missedCount = computed(() => scoringResult.value.incorrect + scoringResult.value.unattempted)

const getTopicBarColor = (pct: number | null): string => {
  if (pct === null) return 'bg-slate-400 dark:bg-slate-500'
  if (pct >= 75) return 'bg-green-500 dark:bg-green-400'
  if (pct >= 40) return 'bg-amber-500 dark:bg-amber-400'
  return 'bg-red-500 dark:bg-red-400'
}

const quickGrade = (qId: string | number, score: number) => {
  updateManualScore(qId, String(score), true)
}

// --- Multi-select outcome filter + composable Marked for Review toggle ---
const activeFilters = ref<string[]>([])
const filterMarkedOnly = ref<boolean>(false)

const toggleFilter = (category: string) => {
  const idx = activeFilters.value.indexOf(category)
  if (idx === -1) {
    activeFilters.value.push(category)
  } else {
    activeFilters.value.splice(idx, 1)
  }
}

const clearFilters = () => {
  activeFilters.value = []
  filterMarkedOnly.value = false
}

const isFilterActive = (category: string): boolean => {
  return activeFilters.value.includes(category)
}

const hasActiveFilters = computed(() => activeFilters.value.length > 0 || filterMarkedOnly.value)

const filteredQuestions = computed(() => {
  if (!hasActiveFilters.value) return questionReviews.value
  return questionReviews.value.filter((r) => {
    const matchesOutcome =
      activeFilters.value.length === 0 || activeFilters.value.includes(getOutcomeCategory(r))
    const matchesMarked = !filterMarkedOnly.value || r.isMarkedForReview
    return matchesOutcome && matchesMarked
  })
})

const printHeaderLabel = computed(() => {
  if (!hasActiveFilters.value) return m.value.result.printAll
  const labels: Record<string, string> = {
    correct: m.value.result.correct,
    incorrect: m.value.result.incorrect,
    unattempted: m.value.result.unattempted,
    subjective: m.value.result.filterSubjective.replace(/\s*\(\{count\}\)/, ''),
  }
  const names = activeFilters.value.map((f) => labels[f] || f)
  if (filterMarkedOnly.value) {
    names.push(m.value.result.markedBadge)
  }
  return tf(m.value.result.printFiltered, { names: names.join(', ') })
})

const formattedExportDate = computed(() => {
  if (!props.exportedAt) return ''
  return formatDateTime(props.exportedAt)
})

const aiCopied = ref<boolean>(false)
const actionError = ref<string | null>(null)

const getAiReportInput = () => ({
  config: { ...store.config },
  questions: store.questions,
  attempts: store.attempts,
  manualScores: manualScores.value,
  timeRemainingSec: store.timeRemainingSec,
  overtimeSec: store.overtimeSec,
  wasPausedOrResumed: store.wasPausedOrResumed,
  pauseCount: store.pauseCount,
  totalPausedSec: store.totalPausedSec,
})

const handleDownloadHtml = () => {
  actionError.value = null
  if (props.standalone) {
    if (!props.pristineHtml) {
      actionError.value = m.value.result.htmlReexportMissing
      return
    }
    try {
      exportStandaloneUpdatedHtml(props.pristineHtml, {
        locale: locale.value,
        isDarkMode: store.isDarkMode,
        timeRemainingSec: store.timeRemainingSec,
        overtimeSec: store.overtimeSec,
        wasPausedOrResumed: store.wasPausedOrResumed,
        pauseCount: store.pauseCount,
        totalPausedSec: store.totalPausedSec,
        config: { ...store.config },
        questions: store.questions,
        attempts: store.attempts,
      })
    } catch (error) {
      actionError.value = error instanceof Error ? error.message : m.value.result.htmlSaveError
    }
    return
  }
  emit('downloadHtml')
}

const handleDownloadTextSummary = () => {
  actionError.value = null
  downloadAiFeedbackMarkdown(getAiReportInput())
}

const handleCopyForAi = async () => {
  actionError.value = null
  try {
    await copyAiFeedbackMarkdown(getAiReportInput())
    aiCopied.value = true
    setTimeout(() => {
      aiCopied.value = false
    }, 2000)
  } catch {
    actionError.value = m.value.result.copyAiError
  }
}

const handlePrint = () => {
  const previousTitle = document.title
  let restored = false
  const restoreTitle = () => {
    if (restored) return
    restored = true
    document.title = previousTitle
    window.removeEventListener('afterprint', restoreTitle)
  }

  document.title = buildResultFileBaseName(store.config.title)
  window.addEventListener('afterprint', restoreTitle)
  window.print()
  setTimeout(restoreTitle, 1000)
}
</script>

<template>
  <div class="min-h-screen bg-background">
    <!-- Sticky header with dark mode toggle and result actions -->
    <PageHeader :title="m.common.brand">
      <template #actions>
        <ExportResultMenu
          :standalone="standalone"
          :is-exporting-html="isExportingHtml"
          :ai-copied="aiCopied"
          @download-pdf="handlePrint"
          @download-html="handleDownloadHtml"
          @download-text-summary="handleDownloadTextSummary"
          @copy-for-ai="handleCopyForAi"
        />
        <Button
          v-if="!standalone"
          type="button"
          variant="outline"
          class="h-9 sm:h-10 gap-1.5"
          :aria-label="m.result.exitToHome"
          @click="emit('exit')"
        >
          <Home class="h-4 w-4" />
          <span class="hidden sm:inline">{{ m.result.exitToHome }}</span>
        </Button>
      </template>
    </PageHeader>

    <div
      v-if="actionError"
      class="no-print bg-amber-50 border-b border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200 px-4 py-2 text-sm text-center"
    >
      {{ actionError }}
    </div>

    <div class="container max-w-5xl mx-auto py-6 px-4">
      <!-- Title & Live Retake Actions -->
      <div class="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold text-foreground tracking-tight">
            {{ store.config.title || m.common.quizDefault }} - {{ m.result.pageTitleSuffix }}
          </h1>
          <div class="mt-1 flex flex-wrap items-center gap-2">
            <span
              v-if="overtimeLabel"
              class="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-[11px] font-medium text-orange-800 dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-300"
            >
              <Timer class="h-3 w-3 shrink-0" />
              {{ tf(m.result.overtimePill, { time: overtimeLabel }) }}
            </span>
            <span
              v-if="pausePillLabel"
              class="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <PauseCircle class="h-3 w-3 shrink-0" />
              {{ pausePillLabel }}
            </span>
            <p
              v-if="standalone && formattedExportDate"
              class="text-xs text-muted-foreground"
            >
              {{ tf(m.result.savedExportedOn, { date: formattedExportDate }) }}
            </p>
          </div>
        </div>

        <div
          v-if="!standalone"
          class="no-print flex flex-wrap items-center gap-2"
        >
          <Button
            v-if="missedCount > 0"
            type="button"
            size="sm"
            class="min-h-[38px] bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
            @click="emit('retryMissed')"
          >
            <RefreshCw class="h-3.5 w-3.5" />
            {{ tf(m.result.retryMissed, { count: missedCount }) }}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="min-h-[38px] gap-1.5"
            @click="emit('retakeFull')"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            {{ m.result.retakeFull }}
          </Button>
        </div>
      </div>

      <!-- Primary KPI Summary Row -->
      <div
        class="grid gap-3 mb-3 grid-cols-2"
        :class="totalTimeSpentLabel ? 'md:grid-cols-4' : 'md:grid-cols-3'"
      >
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {{ scoringResult.total.toFixed(2) }}
              <span class="text-sm font-medium text-muted-foreground">/ {{ scoringResult.maxMarks }}</span>
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ m.result.totalScore }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
              {{ scoringResult.scorePct.toFixed(1) }}%
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ m.result.scorePct }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {{ scoringResult.accuracyPct !== null ? `${scoringResult.accuracyPct.toFixed(1)}%` : m.result.notAvailable }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ m.result.mcqAccuracy }}
              <span v-if="scoringResult.correct + scoringResult.incorrect > 0">
                ({{ scoringResult.correct }}/{{ scoringResult.correct + scoringResult.incorrect }})
              </span>
            </p>
          </CardContent>
        </Card>
        <Card
          v-if="totalTimeSpentLabel"
          class="text-center"
        >
          <CardContent class="pt-4 pb-3">
            <p
              class="text-2xl font-bold"
              :class="overtimeLabel ? 'text-orange-600 dark:text-orange-400' : 'text-foreground'"
            >
              {{ totalTimeSpentLabel }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ tf(m.result.timeSpentOf, { duration: store.config.duration }) }}<span
                v-if="overtimeLabel"
                class="text-orange-600 dark:text-orange-400 font-medium"
              >{{ tf(m.result.timeSpentOvertime, { time: overtimeLabel }) }}</span>{{ ')' }}
            </p>
          </CardContent>
        </Card>
      </div>

      <!-- Outcome Breakdown Strip -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <Card class="text-center">
          <CardContent class="py-3">
            <p class="text-xl font-bold text-foreground">
              {{ store.questions.length }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              {{ m.result.totalQuestions }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="py-3">
            <p class="text-xl font-bold text-green-600 dark:text-green-400">
              {{ scoringResult.correct }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              {{ m.result.correct }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="py-3">
            <p class="text-xl font-bold text-red-600 dark:text-red-400">
              {{ scoringResult.incorrect }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              {{ m.result.incorrect }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="py-3">
            <p class="text-xl font-bold text-muted-foreground">
              {{ scoringResult.unattempted }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              {{ m.result.unattempted }}
            </p>
          </CardContent>
        </Card>
        <Card class="text-center col-span-2 sm:col-span-1">
          <CardContent class="py-3">
            <p
              class="text-xl font-bold"
              :class="scoringResult.pendingGrading > 0
                ? 'text-amber-600 dark:text-amber-400'
                : scoringResult.subjective > 0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-muted-foreground'"
            >
              {{ scoringResult.pendingGrading }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5">
              {{ scoringResult.subjective > 0 && scoringResult.pendingGrading === 0 ? m.result.allGraded : m.result.pendingGrading }}
            </p>
          </CardContent>
        </Card>
      </div>

      <!-- Marking Scheme Note -->
      <div
        v-if="markingScheme.negativePenalty > 0"
        class="mb-6 flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 rounded-lg text-sm text-amber-800 dark:text-amber-200"
      >
        <span
          aria-hidden="true"
          class="shrink-0"
        >⚠️</span>
        <span>{{ tf(m.result.schemeWithNeg, {
          neg: formatMark(markingScheme.negativePenalty),
          marks: formatMark(markingScheme.marksPerQuestion),
        }) }}</span>
      </div>
      <div
        v-else-if="markingScheme.marksPerQuestion !== 1"
        class="mb-6 p-3 bg-blue-50 border border-blue-200 dark:bg-blue-950/30 dark:border-blue-800 rounded-lg text-sm text-blue-800 dark:text-blue-200"
      >
        {{ tf(m.result.schemeNoNeg, { marks: formatMark(markingScheme.marksPerQuestion) }) }}
      </div>

      <!-- Topic-wise Accuracy Breakdown -->
      <Card
        v-if="topicBreakdown.length > 0"
        class="mb-8 print-break-avoid"
      >
        <CardHeader class="pb-3">
          <CardTitle
            as="h2"
            class="text-base font-semibold flex items-center gap-2"
          >
            <Tag class="h-4 w-4 text-muted-foreground" />
            {{ m.result.topicBreakdownTitle }}
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-3">
          <div
            v-for="item in topicBreakdown"
            :key="item.topic"
            class="space-y-1.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span class="font-medium text-foreground">{{ item.topic }}</span>
              <span class="text-muted-foreground">
                <template v-if="item.accuracyPct !== null">
                  <strong class="text-foreground">{{ item.accuracyPct.toFixed(1) }}%</strong>
                  {{ tf(m.result.topicMcqs, { correct: item.correct, total: item.correct + item.incorrect }) }}
                </template>
                <template v-else>
                  {{ m.result.topicNoMcqs }}
                </template>
                <span v-if="item.unattempted > 0"> · {{ tf(m.result.topicSkipped, { count: item.unattempted }) }}</span>
                <span v-if="item.subjective > 0"> · {{ tf(m.result.topicSubjective, { count: item.subjective }) }}</span>
              </span>
            </div>
            <div class="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="getTopicBarColor(item.accuracyPct)"
                :style="{ width: `${item.accuracyPct !== null ? Math.max(0, Math.min(100, item.accuracyPct)) : 0}%` }"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Question-wise Review -->
      <h2 class="text-xl font-bold mb-4">
        {{ m.result.reviewHeading }}
      </h2>

      <!-- Multi-Select Outcome Filter Bar -->
      <div class="flex flex-wrap items-center gap-2 mb-5 print:hidden">
        <Filter class="h-4 w-4 text-muted-foreground shrink-0" />
        <button
          type="button"
          :aria-pressed="isFilterActive('correct')"
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors min-h-[36px]"
          :class="isFilterActive('correct')
            ? 'bg-green-100 border-green-400 text-green-800 dark:bg-green-950/50 dark:border-green-600 dark:text-green-300'
            : 'bg-background border-border text-muted-foreground hover:bg-accent'"
          @click="toggleFilter('correct')"
        >
          <CheckCircle class="h-3.5 w-3.5" />
          {{ tf(m.result.filterCorrect, { count: scoringResult.correct }) }}
        </button>
        <button
          type="button"
          :aria-pressed="isFilterActive('incorrect')"
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors min-h-[36px]"
          :class="isFilterActive('incorrect')
            ? 'bg-red-100 border-red-400 text-red-800 dark:bg-red-950/50 dark:border-red-600 dark:text-red-300'
            : 'bg-background border-border text-muted-foreground hover:bg-accent'"
          @click="toggleFilter('incorrect')"
        >
          <XCircle class="h-3.5 w-3.5" />
          {{ tf(m.result.filterIncorrect, { count: scoringResult.incorrect }) }}
        </button>
        <button
          type="button"
          :aria-pressed="isFilterActive('unattempted')"
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors min-h-[36px]"
          :class="isFilterActive('unattempted')
            ? 'bg-gray-200 border-gray-400 text-gray-800 dark:bg-slate-800 dark:border-slate-500 dark:text-slate-200'
            : 'bg-background border-border text-muted-foreground hover:bg-accent'"
          @click="toggleFilter('unattempted')"
        >
          <MinusCircle class="h-3.5 w-3.5" />
          {{ tf(m.result.filterUnattempted, { count: scoringResult.unattempted }) }}
        </button>
        <button
          v-if="scoringResult.subjective > 0"
          type="button"
          :aria-pressed="isFilterActive('subjective')"
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors min-h-[36px]"
          :class="isFilterActive('subjective')
            ? 'bg-amber-100 border-amber-400 text-amber-800 dark:bg-amber-950/50 dark:border-amber-600 dark:text-amber-300'
            : 'bg-background border-border text-muted-foreground hover:bg-accent'"
          @click="toggleFilter('subjective')"
        >
          <PenLine class="h-3.5 w-3.5" />
          {{ tf(m.result.filterSubjective, { count: scoringResult.subjective }) }}
        </button>
        <button
          v-if="markedCount > 0"
          type="button"
          :aria-pressed="filterMarkedOnly"
          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors min-h-[36px]"
          :class="filterMarkedOnly
            ? 'bg-purple-100 border-purple-400 text-purple-800 dark:bg-purple-950/50 dark:border-purple-600 dark:text-purple-300'
            : 'bg-background border-border text-muted-foreground hover:bg-accent'"
          @click="filterMarkedOnly = !filterMarkedOnly"
        >
          <Flag class="h-3.5 w-3.5" />
          {{ tf(m.result.filterMarked, { count: markedCount }) }}
        </button>
        <button
          v-if="hasActiveFilters"
          type="button"
          class="inline-flex items-center gap-1 rounded-full px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          @click="clearFilters"
        >
          <X class="h-3.5 w-3.5" />
          {{ m.result.clearFilters }}
        </button>
      </div>

      <!-- Print-only filter header -->
      <div class="hidden print:block text-lg font-bold mb-4">
        {{ printHeaderLabel }}
      </div>

      <!-- Empty Filter State -->
      <Card
        v-if="filteredQuestions.length === 0"
        class="text-center py-10"
      >
        <CardContent class="space-y-3">
          <p class="text-sm text-muted-foreground">
            {{ m.result.emptyFilter }}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            @click="clearFilters"
          >
            {{ m.result.showAll }}
          </Button>
        </CardContent>
      </Card>

      <div
        v-else
        class="space-y-4"
      >
        <Card
          v-for="review in filteredQuestions"
          :key="review.questionId"
          class="print-break-avoid"
        >
          <CardHeader class="pb-3 space-y-2">
            <!-- Metadata Pill Row (Q#, topic, marked flag, per-question time) -->
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="inline-flex items-center justify-center h-6 min-w-[28px] px-1.5 rounded bg-primary text-primary-foreground text-xs font-bold shrink-0">
                  Q{{ review.index + 1 }}
                </span>
                <span
                  v-if="review.topic?.trim()"
                  class="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground"
                >
                  <Tag class="h-3 w-3 opacity-70" />
                  {{ review.topic.trim() }}
                </span>
                <span
                  v-if="review.isMarkedForReview"
                  class="inline-flex items-center gap-1 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300 px-2 py-0.5 text-[11px] font-medium"
                >
                  <Flag class="h-3 w-3" />
                  {{ m.result.markedBadge }}
                </span>
              </div>

              <span
                v-if="review.timeSpentSec >= 0.5"
                class="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                :title="tf(m.result.timeSpentTitle, { num: review.index + 1 })"
              >
                <Clock class="h-3 w-3" />
                {{ formatDurationSec(review.timeSpentSec) }}
              </span>
            </div>

            <CardTitle
              as="h3"
              class="text-base font-medium leading-relaxed"
            >
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span
                class="prose dark:prose-invert max-w-none block quiz-rich-content"
                :class="proseScaleClass"
                v-html="renderSafe(review.questionText)"
              />
            </CardTitle>
          </CardHeader>
          <CardContent class="pt-0 space-y-3">
            <!-- Unattempted Badge -->
            <div
              v-if="review.isUnattempted"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-300 text-xs font-medium"
            >
              <MinusCircle class="h-3.5 w-3.5" />
              {{ m.result.unattemptedBadge }}
            </div>

            <!-- MCQ Options with State Highlighting -->
            <div
              v-if="Object.keys(review.options).length > 0"
              :class="hasVisualOptions(review.options) ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'space-y-2'"
            >
              <div
                v-for="[key, value] in Object.entries(review.options)"
                :key="key"
                class="flex rounded-lg border px-3 py-2.5 text-sm transition-colors"
                :class="[
                  hasVisualOptions(review.options) ? 'quiz-option-visual flex-col items-stretch gap-2' : 'items-start gap-2.5',
                  // User selected this AND it's correct → solid green
                  review.selectedOptionKey === key && key === review.correctAnswerKey
                    ? 'bg-green-50 border-green-400 text-green-900 dark:bg-green-950/45 dark:border-green-600 dark:text-green-200'
                    // User selected this AND it's wrong → solid red
                    : review.selectedOptionKey === key && key !== review.correctAnswerKey
                      ? 'bg-red-50 border-red-400 text-red-900 dark:bg-red-950/45 dark:border-red-600 dark:text-red-200'
                      // This is the correct answer but user picked something else or skipped → dashed green
                      : key === review.correctAnswerKey && (review.isUnattempted || (!review.isCorrect && !review.isSubjective && !review.isOther))
                        ? 'border-dashed border-green-500 bg-green-50/40 text-green-900 dark:border-green-500/80 dark:bg-green-950/25 dark:text-green-200'
                        // Default
                        : 'border-border bg-background text-foreground'
                ]"
              >
                <template v-if="hasVisualOptions(review.options)">
                  <div class="flex items-center gap-2">
                    <CheckCircle
                      v-if="review.selectedOptionKey === key && key === review.correctAnswerKey"
                      class="h-4 w-4 text-green-600 dark:text-green-400 shrink-0"
                    />
                    <XCircle
                      v-else-if="review.selectedOptionKey === key && key !== review.correctAnswerKey"
                      class="h-4 w-4 text-red-600 dark:text-red-400 shrink-0"
                    />
                    <CheckCircle
                      v-else-if="key === review.correctAnswerKey && (review.isUnattempted || (!review.isCorrect && !review.isSubjective && !review.isOther))"
                      class="h-4 w-4 text-green-600 dark:text-green-400 shrink-0"
                    />
                    <span
                      v-else
                      class="h-4 w-4 shrink-0 inline-block"
                      aria-hidden="true"
                    />
                    <span class="font-semibold">{{ key }}.</span>
                  </div>
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <div
                    class="flex-1 flex items-center justify-center quiz-rich-content min-w-0"
                    v-html="renderSafeOption(value)"
                  />
                </template>

                <template v-else>
                  <CheckCircle
                    v-if="review.selectedOptionKey === key && key === review.correctAnswerKey"
                    class="h-4 w-4 text-green-600 dark:text-green-400 shrink-0 mt-0.5"
                  />
                  <XCircle
                    v-else-if="review.selectedOptionKey === key && key !== review.correctAnswerKey"
                    class="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                  />
                  <CheckCircle
                    v-else-if="key === review.correctAnswerKey && (review.isUnattempted || (!review.isCorrect && !review.isSubjective && !review.isOther))"
                    class="h-4 w-4 text-green-600 dark:text-green-400 shrink-0 mt-0.5"
                  />
                  <span
                    v-else
                    class="h-4 w-4 shrink-0 mt-0.5 inline-block"
                    aria-hidden="true"
                  />
                  <span class="flex-1 min-w-0 quiz-rich-content">
                    <span class="font-semibold mr-1.5">{{ key }}.</span>
                    <!-- eslint-disable-next-line vue/no-v-html -->
                    <span v-html="renderSafeOption(value)" />
                  </span>
                </template>
              </div>
            </div>

            <!-- Subjective / "Other" text response in styled blockquote -->
            <div
              v-if="(review.isSubjective || review.isOther) && review.textResponse"
              class="mt-2"
            >
              <p class="text-xs font-medium text-muted-foreground mb-1.5">
                {{ m.result.yourResponse }}
              </p>
              <blockquote class="border-l-4 border-amber-400 dark:border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 rounded-r-lg px-4 py-3 text-sm text-foreground italic">
                {{ review.textResponse }}
              </blockquote>
            </div>
            <div
              v-else-if="(review.isSubjective || review.isOther) && !review.textResponse"
              class="mt-2"
            >
              <p class="text-xs text-muted-foreground italic">
                {{ m.result.noResponse }}
              </p>
            </div>

            <!-- Optional Explanation Block -->
            <div
              v-if="review.explanation?.trim()"
              class="rounded-lg border border-blue-200 bg-blue-50/60 dark:border-blue-800/80 dark:bg-blue-950/30 px-3.5 py-2.5 text-sm"
            >
              <div class="flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300 mb-1">
                <Lightbulb class="h-3.5 w-3.5 shrink-0" />
                {{ m.result.explanation }}
              </div>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div
                class="prose dark:prose-invert max-w-none quiz-rich-content text-foreground"
                :class="proseScaleClass"
                v-html="renderSafe(review.explanation)"
              />
            </div>

            <!-- Quick-Grade UI for answered Subjective / OTHER -->
            <div
              v-if="(review.isSubjective || review.isOther) && !review.isUnattempted"
              class="no-print flex flex-wrap items-center gap-2 pt-3 border-t mt-3"
            >
              <span class="text-xs font-medium text-muted-foreground mr-1">{{ m.result.quickGrade }}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                class="h-9 sm:h-8 text-xs gap-1"
                :class="manualScores[review.questionId] === incorrectManualValue
                  ? 'border-red-400 bg-red-50 text-red-700 dark:border-red-600 dark:bg-red-950/50 dark:text-red-300'
                  : ''"
                @click="quickGrade(review.questionId, incorrectManualValue)"
              >
                <XCircle class="h-3.5 w-3.5" />
                {{ tf(m.result.incorrectGrade, { value: markingScheme.negativePenalty > 0 ? `-${formatMark(markingScheme.negativePenalty)}` : '0' }) }}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                class="h-9 sm:h-8 text-xs gap-1"
                :class="manualScores[review.questionId] === markingScheme.marksPerQuestion
                  ? 'border-green-400 bg-green-50 text-green-700 dark:border-green-600 dark:bg-green-950/50 dark:text-green-300'
                  : ''"
                @click="quickGrade(review.questionId, markingScheme.marksPerQuestion)"
              >
                <CheckCircle class="h-3.5 w-3.5" />
                {{ tf(m.result.correctGrade, { value: formatMark(markingScheme.marksPerQuestion) }) }}
              </Button>
              <div class="flex items-center gap-1.5">
                <Label
                  :for="`manual-${review.questionId}`"
                  class="text-xs text-muted-foreground whitespace-nowrap"
                >
                  {{ m.result.partialLabel }}
                </Label>
                <Input
                  :id="`manual-${review.questionId}`"
                  type="number"
                  step="any"
                  :min="incorrectManualValue"
                  :max="markingScheme.marksPerQuestion"
                  class="w-20 h-9 sm:h-8 text-xs"
                  :model-value="manualScores[review.questionId] ?? ''"
                  placeholder="0"
                  @update:model-value="(val: string | number) => updateManualScore(review.questionId, String(val))"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  </div>
</template>

<style scoped>
@media print {
  .container {
    max-width: 100% !important;
    padding: 0 !important;
  }
}
</style>
