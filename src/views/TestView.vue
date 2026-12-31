<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useTimer } from '@/composables/useTimer'
import { useCbtEngine } from '@/composables/useCbtEngine'
import HeaderBar from '@/components/layout/HeaderBar.vue'
import ActionBar from '@/components/layout/ActionBar.vue'
import QuestionDisplay from '@/components/test/QuestionDisplay.vue'
import PaletteDrawer from '@/components/test/PaletteDrawer.vue'
import InstructionsDialog from '@/components/test/InstructionsDialog.vue'
import SubmitConfirmationDialog from '@/components/test/SubmitConfirmationDialog.vue'
import TimeUpDialog from '@/components/test/TimeUpDialog.vue'
import ExamPausedOverlay from '@/components/test/ExamPausedOverlay.vue'

const store = useTestSessionStore()
const router = useRouter()
const { startTimer, pauseTest, resumeTest } = useTimer()
const {
  startQuestionTimer,
  pauseQuestionTimer,
  saveAndNext,
  markForReviewAndNext,
  clearResponse,
  previousQuestion,
} = useCbtEngine()

const isPaletteOpen = ref(false)
const isInitialInstructions = ref(false)

watch(
  () => store.isTimeUpDialogOpen,
  (open) => {
    if (open) {
      isPaletteOpen.value = false
    }
  }
)

watch(
  () => store.isPaused,
  (paused) => {
    if (paused) {
      isPaletteOpen.value = false
    }
  }
)

const handleBeginFromInstructions = () => {
  store.hasSeenInstructions = true
  store.isInstructionsOpen = false
  isInitialInstructions.value = false
  startTimer()
  startQuestionTimer()
}

const handleVisibilityChange = () => {
  if (!store.hasSeenInstructions || store.isCompleted || store.isTimeUpDialogOpen || store.isPaused) {
    return
  }
  if (document.hidden) {
    pauseQuestionTimer()
  } else {
    startQuestionTimer()
  }
}

const handleKeyDown = (event: KeyboardEvent) => {
  if (!store.config.enableKeyboardShortcuts) return
  if (
    store.isInstructionsOpen ||
    store.isSubmitDialogOpen ||
    store.isTimeUpDialogOpen ||
    store.isCompleted
  ) {
    return
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return

  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return
  }

  const key = event.key
  if (
    key.toLowerCase() === 'p' &&
    !store.config.strictExamClock &&
    store.hasSeenInstructions
  ) {
    event.preventDefault()
    if (store.isPaused) {
      resumeTest()
    } else {
      pauseTest()
    }
    return
  }

  if (store.isPaused) return

  const q = store.questions[store.currentIndex]
  if (!q) return
  const attempt = store.attempts[q.id]
  const optionKeys = Object.keys(q.options)
  if (key === '?') {
    event.preventDefault()
    store.isInstructionsOpen = true
    return
  }
  if (key === 'Enter' && target?.tagName !== 'BUTTON') {
    event.preventDefault()
    saveAndNext()
    return
  }
  if (key === 'ArrowLeft') {
    event.preventDefault()
    previousQuestion()
    return
  }
  if (key.toLowerCase() === 'm') {
    event.preventDefault()
    markForReviewAndNext()
    return
  }
  if (key.toLowerCase() === 'c') {
    event.preventDefault()
    clearResponse()
    return
  }

  // Select MCQ option by letter (A-Z matching keys) or digit (1-9)
  if (optionKeys.length > 0 && attempt) {
    if (/^[1-9]$/.test(key)) {
      const idx = Number(key) - 1
      if (idx >= 0 && idx < optionKeys.length) {
        event.preventDefault()
        attempt.selectedOption = optionKeys[idx]
      }
    } else if (/^[a-zA-Z]$/.test(key)) {
      const matched = optionKeys.find((k) => k.toLowerCase() === key.toLowerCase())
      if (matched) {
        event.preventDefault()
        attempt.selectedOption = matched
      }
    }
  }
}

onMounted(() => {
  if (!store.isActive) {
    router.push('/')
    return
  }
  if (store.isCompleted) {
    router.push('/result')
    return
  }

  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('keydown', handleKeyDown)

  // Show instructions once when starting a new test; timer waits until dismissed.
  if (!store.hasSeenInstructions) {
    isInitialInstructions.value = true
    store.isInstructionsOpen = true
  } else if (!store.isPaused) {
    startTimer()
    if (!store.isTimeUpDialogOpen && !store.isCompleted) {
      startQuestionTimer()
    }
  }
})

onUnmounted(() => {
  pauseQuestionTimer()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <div class="flex flex-col h-[100dvh] bg-background">
    <HeaderBar />
    <InstructionsDialog
      :is-initial="isInitialInstructions"
      @begin="handleBeginFromInstructions"
    />
    <SubmitConfirmationDialog />
    <TimeUpDialog />

    <div class="flex flex-1 overflow-hidden">
      <!-- Main Question Area (unmounted while paused for anti-peek, a11y, and print safety) -->
      <main class="flex-1 flex flex-col overflow-hidden">
        <ExamPausedOverlay v-if="store.isPaused" />
        <template v-else>
          <QuestionDisplay @open-palette="isPaletteOpen = true" />
          <ActionBar />
        </template>
      </main>

      <!-- Desktop Palette Sidebar & Mobile Bottom Sheet -->
      <PaletteDrawer
        v-if="!store.isPaused"
        v-model:open="isPaletteOpen"
      />
    </div>
  </div>
</template>
