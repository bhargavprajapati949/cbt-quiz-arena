<script setup lang="ts">
import { useTestSessionStore } from '@/stores/testSession'
import { useTimer } from '@/composables/useTimer'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { CheckCircle2, XCircle, Clock, HelpCircle, Send, ArrowLeft } from 'lucide-vue-next'

const store = useTestSessionStore()
const { submitTest } = useTimer()

const handleFinalSubmit = () => {
  store.isSubmitDialogOpen = false
  submitTest()
}

const handleReturn = () => {
  store.isSubmitDialogOpen = false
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
          Submit Test?
        </DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground">
          Please review your progress before final submission ({{ store.questions.length }} total questions). This action cannot be undone.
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
            <p class="text-[11px] sm:text-xs text-green-700 dark:text-green-400 mt-0.5 whitespace-nowrap">
              Answered
            </p>
            <p
              v-if="store.sessionStats.answeredAndMarked > 0"
              class="text-[10px] text-green-700/80 dark:text-green-400/80 whitespace-nowrap"
            >
              incl. {{ store.sessionStats.answeredAndMarked }} marked
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-2.5 sm:p-3 min-w-0">
          <XCircle class="h-5 w-5 sm:h-6 sm:w-6 text-red-500 dark:text-red-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-red-600 dark:text-red-300 leading-none">
              {{ store.sessionStats.notAnswered }}
            </p>
            <p class="text-[11px] sm:text-xs text-red-600 dark:text-red-400 mt-0.5 whitespace-nowrap">
              Not Answered
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 p-2.5 sm:p-3 min-w-0">
          <HelpCircle class="h-5 w-5 sm:h-6 sm:w-6 text-purple-600 dark:text-purple-400 shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-purple-700 dark:text-purple-300 leading-none">
              {{ store.sessionStats.markedForReview }}
            </p>
            <p class="text-[11px] sm:text-xs text-purple-700 dark:text-purple-400 mt-0.5 whitespace-nowrap">
              <span class="sm:hidden">Marked Only</span>
              <span class="hidden sm:inline">Marked (No Answer)</span>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 sm:gap-3 rounded-lg border bg-muted/50 p-2.5 sm:p-3 min-w-0">
          <Clock class="h-5 w-5 sm:h-6 sm:w-6 text-muted-foreground shrink-0" />
          <div class="min-w-0">
            <p class="text-xl sm:text-2xl font-bold text-foreground leading-none">
              {{ store.sessionStats.notVisited }}
            </p>
            <p class="text-[11px] sm:text-xs text-muted-foreground mt-0.5 whitespace-nowrap">
              Not Visited
            </p>
          </div>
        </div>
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
