import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import StandaloneApp from './StandaloneApp.vue'
import { disablePreferencePersistence, useTestSessionStore } from '@/stores/testSession'
import { activeMessages, currentLocale, disableLocalePersistence, isSupportedLocale, setLocale, tf } from '@/i18n'
import type { ExportedResultPayload } from '@/types'
import '@/style.css'

// Standalone offline HTML files must never overwrite live app localStorage preferences.
disableLocalePersistence()
disablePreferencePersistence()

// Capture the pristine pre-mount HTML before Pinia/Vue mutates the DOM, so
// standalone re-export produces a clean offline file with updated manual grades.
const pristineHtml = `<!doctype html>\n${document.documentElement.outerHTML}`

let exportedAt: string | undefined

const pinia = createPinia()
// Intentionally omit pinia-plugin-persistedstate so opened HTML files stay
// isolated from each other and never overwrite live sessions in localStorage.

let initialPayload: Partial<ExportedResultPayload> | null = null
const dataEl = document.getElementById('quiz-result-data')
if (dataEl?.textContent) {
  try {
    initialPayload = JSON.parse(dataEl.textContent) as Partial<ExportedResultPayload>
    exportedAt = initialPayload.exportedAt
  } catch (error) {
    console.error('Failed to parse embedded quiz result data:', error)
  }
}

const app = createApp(StandaloneApp, { exportedAt, pristineHtml })
app.use(pinia)

if (initialPayload) {
  const store = useTestSessionStore()
  store.currentAttemptId = null
  store.isActive = true
  store.isCompleted = true
  store.config = initialPayload.config ?? { duration: 0, enableNegativeMarking: false }
  store.questions = initialPayload.questions ?? []
  store.attempts = initialPayload.attempts ?? {}
  store.timeRemainingSec =
    typeof initialPayload.timeRemainingSec === 'number' ? initialPayload.timeRemainingSec : -1
  store.overtimeSec =
    typeof initialPayload.overtimeSec === 'number' && initialPayload.overtimeSec > 0
      ? initialPayload.overtimeSec
      : 0
  store.overtimeAccepted = store.overtimeSec > 0
  store.wasPausedOrResumed = Boolean(initialPayload.wasPausedOrResumed)
  store.pauseCount =
    typeof initialPayload.pauseCount === 'number' && initialPayload.pauseCount > 0
      ? initialPayload.pauseCount
      : 0
  store.totalPausedSec =
    typeof initialPayload.totalPausedSec === 'number' && initialPayload.totalPausedSec > 0
      ? initialPayload.totalPausedSec
      : 0
  if (typeof initialPayload.isDarkMode === 'boolean') {
    store.isDarkMode = initialPayload.isDarkMode
  }
  setLocale(isSupportedLocale(initialPayload.locale) ? initialPayload.locale : 'en', { persist: false })
  const syncStandaloneTitle = () => {
    document.title = store.config.title
      ? tf(activeMessages.value.titles.savedResults, { title: store.config.title })
      : activeMessages.value.titles.savedResultsDefault
  }
  watch(currentLocale, syncStandaloneTitle, { immediate: true })
}

app.mount('#app')
