<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { createAttemptId, useQuizHistoryStore } from '@/stores/quizHistory'
import { useTimer } from '@/composables/useTimer'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { useI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Bookmark, Clock, Loader2, LogOut, PauseCircle, Play, Timer } from 'lucide-vue-next'

const store = useTestSessionStore()
const historyStore = useQuizHistoryStore()
const router = useRouter()
const { resumeTest } = useTimer()
const { discardTest } = useCbtEngine()
const { m, tf } = useI18n()

const isSavingDraft = ref(false)
const saveError = ref('')

const isOvertime = computed(
  () => Boolean(!store.config.strictExamClock && store.overtimeAccepted)
)

const formattedTime = computed(() => {
  const total = isOvertime.value ? store.overtimeSec : store.timeRemainingSec
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const clock =
    hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return isOvertime.value ? `+${clock}` : clock
})

const handleResume = () => {
  saveError.value = ''
  resumeTest()
}

const handleSaveForLater = async () => {
  if (isSavingDraft.value) return
  isSavingDraft.value = true
  saveError.value = ''
  try {
    const id = store.currentAttemptId || createAttemptId()
    const pauseDelta =
      typeof store.pausedAt === 'number'
        ? Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000))
        : 0
    const saved = await historyStore.saveDraft({
      id,
      config: store.config,
      questions: store.questions,
      attempts: store.attempts,
      currentIndex: store.currentIndex,
      timeRemainingSec: store.timeRemainingSec,
      overtimeSec: store.overtimeSec,
      overtimeAccepted: Boolean(store.overtimeAccepted),
      hasSeenInstructions: store.hasSeenInstructions,
      wasPausedOrResumed: true,
      pauseCount: store.pauseCount,
      totalPausedSec: (store.totalPausedSec ?? 0) + pauseDelta,
      endsAt: undefined,
    })
    if (!saved.saved) {
      saveError.value = saved.error || m.value.test.paused.saveDraftFailed
      return
    }
    discardTest()
    router.push('/')
  } finally {
    isSavingDraft.value = false
  }
}

const handleEndTest = () => {
  store.isSubmitDialogOpen = true
}
</script>

<template>
  <div
    data-testid="exam-paused-overlay"
    class="flex-1 flex items-center justify-center bg-background p-4 overflow-y-auto"
  >
    <Card class="w-full max-w-md shadow-sm">
      <CardHeader class="text-center space-y-2 pb-3">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <PauseCircle class="h-6 w-6" />
        </div>
        <CardTitle
          as="h2"
          class="text-xl"
        >
          {{ m.test.paused.title }}
        </CardTitle>
        <CardDescription class="leading-relaxed">
          {{ m.test.paused.desc }}
        </CardDescription>
      </CardHeader>

      <CardContent class="space-y-4">
        <div
          class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-lg border px-3 py-2.5 text-sm"
          :class="isOvertime
            ? 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200'
            : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200'"
        >
          <span class="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums">
            <Timer
              v-if="isOvertime"
              class="h-4 w-4 shrink-0"
            />
            <Clock
              v-else
              class="h-4 w-4 shrink-0"
            />
            {{ isOvertime
              ? tf(m.test.paused.overtimeElapsed, { time: formattedTime })
              : tf(m.test.paused.timeRemaining, { time: formattedTime }) }}
          </span>
          <span class="text-xs opacity-90">
            {{ tf(m.test.paused.answeredCount, { answered: store.sessionStats.answered, total: store.questions.length }) }}
          </span>
        </div>

        <p
          v-if="saveError"
          class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
        >
          {{ saveError }}
        </p>

        <div class="flex flex-col gap-2">
          <Button
            type="button"
            class="w-full min-h-[42px] bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
            :disabled="isSavingDraft"
            @click="handleResume"
          >
            <Play class="h-4 w-4 shrink-0" />
            {{ isOvertime ? 'Resume in Overtime' : 'Resume Test' }}
          </Button>
          <Button
            type="button"
            variant="outline"
            class="w-full min-h-[42px] gap-1.5"
            :disabled="isSavingDraft"
            @click="handleSaveForLater"
          >
            <Loader2
              v-if="isSavingDraft"
              class="h-4 w-4 shrink-0 animate-spin"
            />
            <Bookmark
              v-else
              class="h-4 w-4 shrink-0"
            />
            Save for Later
          </Button>
          <Button
            type="button"
            variant="ghost"
            class="w-full min-h-[40px] gap-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/30"
            :disabled="isSavingDraft"
            @click="handleEndTest"
          >
            <LogOut class="h-4 w-4 shrink-0" />
            End Test
          </Button>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
