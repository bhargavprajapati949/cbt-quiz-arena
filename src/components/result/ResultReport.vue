<script setup lang="ts">
import { computed, ref } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { buildResultFileBaseName } from '@/lib/resultFilename'
import {
  buildQuestionReviews,
  computeScoringResult,
  getOutcomeCategory,
} from '@/lib/resultAnalytics'
import {
  copyAiFeedbackMarkdown,
  downloadAiFeedbackMarkdown,
} from '@/lib/exportAiReport'
import { renderRichText, renderRichInline, hasVisualOptions } from '@/lib/renderRichContent'
import { Button } from '@/components/ui/button'
import PageHeader from '@/components/layout/PageHeader.vue'
import ExportResultMenu from '@/components/result/ExportResultMenu.vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Home, CheckCircle, XCircle, MinusCircle, Filter, PenLine, X } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  standalone?: boolean
  isExportingHtml?: boolean
  exportedAt?: string
}>(), {
  standalone: false,
  isExportingHtml: false,
  exportedAt: undefined,
})

const emit = defineEmits<{
  downloadHtml: []
  exit: []
}>()

const store = useTestSessionStore()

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

const updateManualScore = (qId: string | number, value: string) => {
  const minScore = store.config.enableNegativeMarking ? -0.25 : 0
  const maxScore = 1
  if (value.trim() === '') {
    delete manualScores.value[qId]
    const attempt = store.attempts[qId]
    if (attempt) {
      attempt.manualScore = undefined
    }
    return
  }
  const parsed = Math.min(maxScore, Math.max(minScore, parseFloat(value) || 0))
  manualScores.value[qId] = parsed
  const attempt = store.attempts[qId]
  if (attempt) {
    attempt.manualScore = parsed
  }
}

const scoringResult = computed(() => {
  return computeScoringResult(
    store.questions,
    store.attempts,
    store.config.enableNegativeMarking,
    manualScores.value
  )
})

const questionReviews = computed(() => {
  return buildQuestionReviews(store.questions, store.attempts, manualScores.value)
})

const quickGrade = (qId: string | number, score: number) => {
  updateManualScore(qId, String(score))
}

// --- Multi-select outcome filter ---
const activeFilters = ref<string[]>([])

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
}

const isFilterActive = (category: string): boolean => {
  return activeFilters.value.includes(category)
}

const filteredQuestions = computed(() => {
  if (activeFilters.value.length === 0) return questionReviews.value
  return questionReviews.value.filter((r) => activeFilters.value.includes(getOutcomeCategory(r)))
})

const printHeaderLabel = computed(() => {
  if (activeFilters.value.length === 0) return 'All Questions'
  const labels: Record<string, string> = {
    correct: 'Correct',
    incorrect: 'Incorrect',
    unattempted: 'Unattempted',
    subjective: 'Subjective',
  }
  const names = activeFilters.value.map((f) => labels[f] || f)
  return `Reviewing: ${names.join(', ')} Questions`
})

const formattedExportDate = computed(() => {
  if (!props.exportedAt) return ''
  const date = new Date(props.exportedAt)
  if (Number.isNaN(date.getTime())) return props.exportedAt
  return date.toLocaleString()
})

const aiCopied = ref<boolean>(false)
const copyError = ref<string | null>(null)

const getAiReportInput = () => ({
  config: { ...store.config },
  questions: store.questions,
  attempts: store.attempts,
  manualScores: manualScores.value,
  timeRemainingSec: store.timeRemainingSec,
})

const handleDownloadTextSummary = () => {
  copyError.value = null
  downloadAiFeedbackMarkdown(getAiReportInput())
}

const handleCopyForAi = async () => {
  copyError.value = null
  try {
    await copyAiFeedbackMarkdown(getAiReportInput())
    aiCopied.value = true
    setTimeout(() => {
      aiCopied.value = false
    }, 2000)
  } catch {
    copyError.value = 'Could not copy to clipboard. Use "Download text summary" instead.'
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
    <PageHeader title="CBT Quiz Arena">
      <template #actions>
        <ExportResultMenu
          :standalone="standalone"
          :is-exporting-html="isExportingHtml"
          :ai-copied="aiCopied"
          @download-pdf="handlePrint"
          @download-html="emit('downloadHtml')"
          @download-text-summary="handleDownloadTextSummary"
          @copy-for-ai="handleCopyForAi"
        />
        <Button
          v-if="!standalone"
          type="button"
          variant="outline"
          class="h-9 sm:h-10 gap-1.5"
          aria-label="Exit to Home"
          @click="emit('exit')"
        >
          <Home class="h-4 w-4" />
          <span class="hidden sm:inline">Exit to Home</span>
        </Button>
      </template>
    </PageHeader>

    <div
      v-if="copyError"
      class="no-print bg-amber-50 border-b border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200 px-4 py-2 text-sm text-center"
    >
      {{ copyError }}
    </div>

    <div class="container max-w-5xl mx-auto py-6 px-4">
      <div class="mb-6">
        <h1 class="text-2xl font-bold text-foreground tracking-tight">
          {{ store.config.title || 'Quiz' }} - Result
        </h1>
        <p
          v-if="standalone && formattedExportDate"
          class="text-xs text-muted-foreground mt-1"
        >
          Saved interactive result exported on {{ formattedExportDate }}
        </p>
      </div>

      <!-- Score Summary Cards -->
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {{ scoringResult.total.toFixed(2) }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              Total Score
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-foreground">
              {{ store.questions.length }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              Total Questions
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-green-600 dark:text-green-400">
              {{ scoringResult.correct }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              Correct
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-red-600 dark:text-red-400">
              {{ scoringResult.incorrect }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              Incorrect
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-muted-foreground">
              {{ scoringResult.unattempted }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              Unattempted
            </p>
          </CardContent>
        </Card>
        <Card class="text-center">
          <CardContent class="pt-4 pb-3">
            <p class="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {{ scoringResult.pendingGrading }}
            </p>
            <p class="text-xs text-muted-foreground mt-1">
              {{ scoringResult.subjective > 0 && scoringResult.pendingGrading === 0 ? 'All Graded' : 'Pending Grading' }}
            </p>
          </CardContent>
        </Card>
      </div>

      <!-- Negative Marking Note -->
      <div
        v-if="store.config.enableNegativeMarking"
        class="mb-6 p-3 bg-amber-50 border border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 rounded-lg text-sm text-amber-800 dark:text-amber-200"
      >
        ⚠️ Negative marking is enabled: -0.25 per incorrect answer.
      </div>

      <!-- Question-wise Review -->
      <h2 class="text-xl font-bold mb-4">
        Question-wise Review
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
          Correct ({{ scoringResult.correct }})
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
          Incorrect ({{ scoringResult.incorrect }})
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
          Unattempted ({{ scoringResult.unattempted }})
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
          Subjective ({{ scoringResult.subjective }})
        </button>
        <button
          v-if="activeFilters.length > 0"
          type="button"
          class="inline-flex items-center gap-1 rounded-full px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          @click="clearFilters"
        >
          <X class="h-3.5 w-3.5" />
          Clear Filters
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
            No questions match the selected filter(s).
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            @click="clearFilters"
          >
            Show All Questions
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
          <CardHeader class="pb-3">
            <CardTitle class="text-base flex items-start gap-2">
              <span class="inline-flex items-center justify-center h-6 min-w-[24px] px-1.5 rounded bg-primary text-primary-foreground text-xs font-bold shrink-0 mt-0.5">
                Q{{ review.index + 1 }}
              </span>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span
                class="prose dark:prose-invert max-w-none flex-1 quiz-rich-content"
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
              Unattempted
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
                Your Response:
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
                No response provided.
              </p>
            </div>

            <!-- Quick-Grade UI for Subjective / OTHER -->
            <div
              v-if="review.isSubjective || review.isOther"
              class="no-print flex flex-wrap items-center gap-2 pt-3 border-t mt-3"
            >
              <span class="text-xs font-medium text-muted-foreground mr-1">Quick Grade:</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                class="h-9 sm:h-8 text-xs gap-1"
                :class="manualScores[review.questionId] === (store.config.enableNegativeMarking ? -0.25 : 0)
                  ? 'border-red-400 bg-red-50 text-red-700 dark:border-red-600 dark:bg-red-950/50 dark:text-red-300'
                  : ''"
                @click="quickGrade(review.questionId, store.config.enableNegativeMarking ? -0.25 : 0)"
              >
                <XCircle class="h-3.5 w-3.5" />
                Incorrect
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                class="h-9 sm:h-8 text-xs gap-1"
                :class="manualScores[review.questionId] === 1
                  ? 'border-green-400 bg-green-50 text-green-700 dark:border-green-600 dark:bg-green-950/50 dark:text-green-300'
                  : ''"
                @click="quickGrade(review.questionId, 1)"
              >
                <CheckCircle class="h-3.5 w-3.5" />
                Correct
              </Button>
              <div class="flex items-center gap-1.5">
                <Label
                  :for="`manual-${review.questionId}`"
                  class="text-xs text-muted-foreground whitespace-nowrap"
                >
                  Partial:
                </Label>
                <Input
                  :id="`manual-${review.questionId}`"
                  type="number"
                  step="0.25"
                  :min="store.config.enableNegativeMarking ? -0.25 : 0"
                  max="1"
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
