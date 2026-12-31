<script setup lang="ts">
import { computed } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { useTimer } from '@/composables/useTimer'
import { useI18n } from '@/i18n'
import { formatDurationSec } from '@/lib/resultAnalytics'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { CheckCircle2, XCircle, Clock, HelpCircle, Send, ArrowLeft, Timer } from 'lucide-vue-next'

const store = useTestSessionStore()
const { submitTest } = useTimer()
const { m, tf, pluralUnit } = useI18n()

const overtimeLabel = computed(() => {
  if (store.config.strictExamClock || !store.overtimeAccepted || store.overtimeSec <= 0) return ''
  return formatDurationSec(store.overtimeSec)
})

const handleFinalSubmit = () => {
  store.isSubmitDialogOpen = false
  submitTest()
}

const handleReturn = () => {
  store.isSubmitDialogOpen = false
  // If flexible mode reached 00:00:00 while Submit Test? was open, now show Time's Up!.
  if (
    !store.config.strictExamClock &&
    store.hasSeenInstructions &&
    !store.isPaused &&
    store.timeRemainingSec <= 0 &&
    !store.overtimeAccepted
  ) {
    store.isTimeUpDialogOpen = true
  }
}
</script>

<template>
  <Dialog
    :open="store.isSubmitDialogOpen"
    @update:open="store.isSubmitDialogOpen = $event"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-lg">
          <Send class="h-5 w-5 text-primary" />
          {{ m.test.submitTitle }}
        </DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground">
          {{ tf(m.test.submitDesc, { total: store.questions.length }) }}
        </DialogDescription>
      </DialogHeader>

      <!-- Mutually exclusive counts that sum cleanly to total questions -->
      <div class="grid grid-cols-2 gap-2 sm:gap-3 py-2">
        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/30 p-2.5 sm:p-3 min-w-0">
          <CheckCircle2 class="h-5 w-5 sm:h-6 sm:w-6 text-green-600 dark:text-green-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-green-700 dark:text-green-300 leading-none">
              {{ store.sessionStats.answered }}
            </p>
            <p class="text-[11px] sm:text-xs text-green-700 dark:text-green-400 mt-0.5 leading-snug">
              {{ m.test.statusAnswered }}
            </p>
            <p
              v-if="store.sessionStats.answeredAndMarked > 0"
              class="text-[10px] text-green-700/80 dark:text-green-400/80 leading-snug"
            >
              {{ tf(m.test.inclMarked, { count: store.sessionStats.answeredAndMarked }) }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-2.5 sm:p-3 min-w-0">
          <XCircle class="h-5 w-5 sm:h-6 sm:w-6 text-red-500 dark:text-red-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-red-600 dark:text-red-300 leading-none">
              {{ store.sessionStats.notAnswered }}
            </p>
            <p class="text-[11px] sm:text-xs text-red-600 dark:text-red-400 mt-0.5 leading-snug">
              {{ m.test.statusNotAnswered }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 p-2.5 sm:p-3 min-w-0">
          <HelpCircle class="h-5 w-5 sm:h-6 sm:w-6 text-purple-600 dark:text-purple-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-purple-700 dark:text-purple-300 leading-none">
              {{ store.sessionStats.markedForReview }}
            </p>
            <p class="text-[11px] sm:text-xs text-purple-700 dark:text-purple-400 mt-0.5 leading-snug">
              <span class="sm:hidden">{{ m.test.markedOnlyShort }}</span>
              <span class="hidden sm:inline">{{ m.test.markedNoAnswerLong }}</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border bg-muted/50 p-2.5 sm:p-3 min-w-0">
          <Clock class="h-5 w-5 sm:h-6 sm:w-6 text-muted-foreground shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-foreground leading-none">
              {{ store.sessionStats.notVisited }}
            </p>
            <p class="text-[11px] sm:text-xs text-muted-foreground mt-0.5 leading-snug">
              {{ m.test.statusNotVisited }}
            </p>
          </div>
        </div>
      </div>

      <div
        v-if="overtimeLabel"
        class="flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200"
      >
        <Timer class="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-400" />
        <span>{{ tf(m.test.submitOvertimeLine, { time: overtimeLabel, duration: store.config.duration, unit: pluralUnit(store.config.duration, m.common.minuteOne, m.common.minuteMany) }) }}</span>
      </div>

      <DialogFooter class="flex-col sm:flex-row gap-2 pt-2">
        <Button
          variant="outline"
          class="w-full sm:w-auto gap-2"
          @click="handleReturn"
        >
          <ArrowLeft class="h-4 w-4" />
          Return to Test
        </Button>
        <Button
          class="w-full sm:w-auto gap-2 bg-blue-600 hover:bg-blue-700 text-white"
          @click="handleFinalSubmit"
        >
          <Send class="h-4 w-4" />
          Final Submit
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
