<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { exportInteractiveHtml } from '@/lib/exportInteractiveHtml'
import ResultReport from '@/components/result/ResultReport.vue'

const store = useTestSessionStore()
const router = useRouter()
const { discardTest } = useCbtEngine()

const isExportingHtml = ref(false)
const exportError = ref<string | null>(null)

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

const handleExit = () => {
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
    @exit="handleExit"
  />
</template>
