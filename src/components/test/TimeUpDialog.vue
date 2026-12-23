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
import { Clock, Send, Timer } from 'lucide-vue-next'

const store = useTestSessionStore()
const { submitTest, continueInOvertime } = useTimer()

const handleSubmit = () => {
  store.timeRemainingSec = 0
  store.overtimeSec = 0
  submitTest()
}

const handleContinueOvertime = () => {
  continueInOvertime()
}
</script>

<template>
  <Dialog
    :open="store.isTimeUpDialogOpen"
    @update:open="() => {}"
  >
    <DialogContent
      hide-close-button
      class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg"
      @escape-key-down.prevent
      @pointer-down-outside.prevent
      @interact-outside.prevent
    >
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-lg">
          <Clock class="h-5 w-5 text-orange-500 shrink-0" />
          Time&apos;s Up!
        </DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground">
          Your configured <strong>{{ store.config.duration }} minute</strong> limit has ended. Choose whether to submit now or keep practicing in overtime.
        </DialogDescription>
      </DialogHeader>

      <div class="rounded-lg border border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30 p-3 text-xs sm:text-sm text-orange-800 dark:text-orange-200 space-y-1">
        <p class="font-medium">
          Answered: {{ store.sessionStats.answered }} / {{ store.questions.length }} questions
        </p>
        <p class="text-xs opacity-90">
          Your timer is paused while you decide. Overtime starts from 00:00 if you choose to continue, and will be noted on your result and AI summary.
        </p>
      </div>

      <DialogFooter class="flex-col-reverse sm:flex-row gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          class="w-full sm:w-auto gap-1.5"
          @click="handleContinueOvertime"
        >
          <Timer class="h-4 w-4 shrink-0" />
          Continue in Overtime
        </Button>
        <Button
          type="button"
          class="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
          @click="handleSubmit"
        >
          <Send class="h-4 w-4 shrink-0" />
          Submit Test
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
