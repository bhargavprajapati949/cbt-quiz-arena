<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { buildQuestionReviews, getOutcomeCategory } from '@/lib/resultAnalytics'
import { exportInteractiveHtml } from '@/lib/exportInteractiveHtml'
import ResultReport from '@/components/result/ResultReport.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AlertTriangle, Home } from 'lucide-vue-next'

const store = useTestSessionStore()
const historyStore = useQuizHistoryStore()
const router = useRouter()
const { initializeTest, discardTest } = useCbtEngine()

const isExportingHtml = ref(false)
const exportError = ref<string | null>(null)
const showExitDialog = ref(false)

const stripRetrySuffix = (title?: string): string => {
  if (!title) return ''
  return title.trim().replace(/\s*[—-]\s*Retry$/i, '').trim()
}

const getSessionExtraConfig = () => ({
  marksPerQuestion: store.config.marksPerQuestion,
  negativeMarks: store.config.negativeMarks,
  allowOtherOption: store.config.allowOtherOption ?? true,
  enableKeyboardShortcuts: store.config.enableKeyboardShortcuts ?? false,
  shuffleQuestions: store.config.shuffleQuestions ?? false,
  shuffleOptions: store.config.shuffleOptions ?? false,
  strictExamClock: store.config.strictExamClock ?? false,
})

const handleRetakeFull = () => {
  const clonedQuestions = JSON.parse(JSON.stringify(store.questions))
  const cleanTitle = stripRetrySuffix(store.config.title)
  initializeTest(
    {
      ...(cleanTitle ? { title: cleanTitle } : {}),
      duration: Math.max(1, store.config.duration || clonedQuestions.length),
      questions: clonedQuestions,
    },
    store.config.enableNegativeMarking,
    getSessionExtraConfig()
  )
  router.push('/test')
}

const handleRetryMissed = () => {
  const reviews = buildQuestionReviews(store.questions, store.attempts)
  const missedIds = new Set(
    reviews
      .filter((r) => {
        const cat = getOutcomeCategory(r)
        return cat === 'incorrect' || cat === 'unattempted'
      })
      .map((r) => r.questionId)
  )

  const missedQuestions = JSON.parse(
    JSON.stringify(store.questions.filter((q) => missedIds.has(q.id)))
  )
  if (missedQuestions.length === 0) return

  const baseDuration = store.config.duration > 0 ? store.config.duration : store.questions.length
  const scaledDuration = Math.max(
    1,
    Math.round(baseDuration * (missedQuestions.length / Math.max(1, store.questions.length)))
  )
  const baseTitle = stripRetrySuffix(store.config.title) || 'Quiz'

  initializeTest(
    {
      title: `${baseTitle} — Retry`,
      duration: scaledDuration,
      questions: missedQuestions,
    },
    store.config.enableNegativeMarking,
    getSessionExtraConfig()
  )
  router.push('/test')
}

const handleDownloadHtml = async () => {
  if (isExportingHtml.value) return
  isExportingHtml.value = true
  exportError.value = null
  try {
    await exportInteractiveHtml({
      isDarkMode: store.isDarkMode,
      timeRemainingSec: store.timeRemainingSec,
      overtimeSec: store.overtimeSec,
      wasPausedOrResumed: store.wasPausedOrResumed,
      config: { ...store.config },
      questions: store.questions,
      attempts: store.attempts,
    })
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : 'Failed to export interactive HTML.'
  } finally {
    isExportingHtml.value = false
  }
}

const requestExit = () => {
  showExitDialog.value = true
}

const confirmExit = () => {
  showExitDialog.value = false
  discardTest()
  router.push('/')
}
</script>

<template>
  <div
    v-if="exportError"
    class="no-print bg-red-50 border-b border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300 px-4 py-2 text-sm text-center"
  >
    {{ exportError }}
  </div>
  <div
    v-if="historyStore.lastSaveError"
    class="no-print bg-amber-50 border-b border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200 px-4 py-2 text-sm text-center"
  >
    {{ historyStore.lastSaveError }}
  </div>
  <ResultReport
    :is-exporting-html="isExportingHtml"
    @download-html="handleDownloadHtml"
    @exit="requestExit"
    @retake-full="handleRetakeFull"
    @retry-missed="handleRetryMissed"
  />

  <Dialog
    :open="showExitDialog"
    @update:open="(val: boolean) => { showExitDialog = val }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Exit to Home?
        </DialogTitle>
        <DialogDescription>
          <template v-if="historyStore.lastSaveError">
            This attempt could not be saved to browser history. Use <strong>Export Result</strong> (HTML, PDF, or Text Summary) before exiting if you want to keep a copy.
          </template>
          <template v-else>
            This attempt is saved in <strong>Recent Attempts</strong> on the home page so you can view or retake it later. You can also use <strong>Export Result</strong> to keep an offline file.
          </template>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter class="flex-col sm:flex-row gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          class="w-full sm:w-auto"
          @click="showExitDialog = false"
        >
          Stay on Results
        </Button>
        <Button
          type="button"
          class="w-full sm:w-auto gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
          @click="confirmExit"
        >
          <Home class="h-4 w-4" />
          Exit to Home
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
