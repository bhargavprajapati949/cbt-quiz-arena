<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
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
const router = useRouter()
const { discardTest } = useCbtEngine()

const isExportingHtml = ref(false)
const exportError = ref<string | null>(null)
const showExitDialog = ref(false)

const handleDownloadHtml = async () => {
  if (isExportingHtml.value) return
  isExportingHtml.value = true
  exportError.value = null
  try {
    await exportInteractiveHtml({
      isDarkMode: store.isDarkMode,
      timeRemainingSec: store.timeRemainingSec,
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
    class="bg-red-50 border-b border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300 px-4 py-2 text-sm text-center"
  >
    {{ exportError }}
  </div>
  <ResultReport
    :is-exporting-html="isExportingHtml"
    @download-html="handleDownloadHtml"
    @exit="requestExit"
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
          Leaving this page clears your current result session. If you want to keep a copy, use <strong>Export Result</strong> (HTML, PDF, or Text Summary) before exiting.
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
          variant="destructive"
          class="w-full sm:w-auto gap-1.5"
          @click="confirmExit"
        >
          <Home class="h-4 w-4" />
          Exit &amp; Clear Result
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
