<script setup lang="ts">
import { computed } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { useTimer } from '@/composables/useTimer'
import { useI18n } from '@/i18n'
import type { FontScale } from '@/types'
import { Button } from '@/components/ui/button'
import { Timer, FileText, Moon, Sun, LogOut, Info, Pause, PauseCircle } from 'lucide-vue-next'

const store = useTestSessionStore()
const { pauseTest } = useTimer()
const { m, tf } = useI18n()

const isOvertime = computed(
  () => Boolean(!store.config.strictExamClock && store.overtimeAccepted)
)

const canPause = computed(
  () =>
    store.isActive &&
    !store.isCompleted &&
    !store.config.strictExamClock &&
    store.hasSeenInstructions &&
    !store.isTimeUpDialogOpen &&
    !store.isPaused
)

const formattedTime = computed(() => {
  const total = isOvertime.value ? store.overtimeSec : store.timeRemainingSec
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const clock = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return isOvertime.value ? `+${clock}` : clock
})

const isLowTime = computed(() => !isOvertime.value && store.timeRemainingSec <= 300)

const toggleDarkMode = () => {
  store.isDarkMode = !store.isDarkMode
}

const openSubmitDialog = () => {
  store.isSubmitDialogOpen = true
}

const openInstructions = () => {
  store.isInstructionsOpen = true
}

const setFontScale = (scale: FontScale) => {
  store.fontScale = scale
}

const cycleFontScale = () => {
  const order: FontScale[] = ['sm', 'md', 'lg']
  const nextIdx = (order.indexOf(store.fontScale) + 1) % order.length
  store.fontScale = order[nextIdx]
}

const fontLabelMap: Record<FontScale, string> = {
  sm: 'A-',
  md: 'A',
  lg: 'A+',
}
</script>

<template>
  <header class="no-print sticky top-0 z-50 w-full border-b bg-background shadow-sm">
    <!-- Mobile (< sm): 2-row compact layout so long quiz titles are readable instead of truncated -->
    <div class="sm:hidden">
      <div class="flex h-11 items-center justify-between gap-2 px-3">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <FileText class="h-3.5 w-3.5" />
          </div>
          <span
            class="text-sm font-semibold truncate"
            :title="store.config.title || m.common.quizDefault"
          >
            {{ store.config.title || m.common.quizDefault }}
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-8 w-8 shrink-0 rounded-md"
          :aria-label="store.isDarkMode ? m.common.switchToLight : m.common.switchToDark"
          @click="toggleDarkMode"
        >
          <Sun
            v-if="store.isDarkMode"
            class="h-4 w-4"
          />
          <Moon
            v-else
            class="h-4 w-4"
          />
        </Button>
      </div>

      <div class="flex h-10 items-center justify-between gap-2 px-3 border-t bg-muted/20">
        <div
          v-if="store.isActive && !store.isCompleted"
          class="flex items-center gap-1 rounded-md border px-2 py-1 transition-colors"
          :class="store.isPaused
            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-600 dark:text-amber-300'
            : isOvertime
              ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:border-orange-600 dark:text-orange-300'
              : isLowTime
                ? 'border-red-500 bg-red-50 text-red-600 dark:bg-red-950/40 dark:border-red-600 dark:text-red-400'
                : 'border-border bg-background'"
          :aria-label="store.isPaused ? m.test.timerPausedAria : isOvertime ? m.test.overtimeElapsedAria : m.test.timeRemainingAria"
        >
          <PauseCircle
            v-if="store.isPaused"
            class="h-3.5 w-3.5 shrink-0"
          />
          <Timer
            v-else
            class="h-3.5 w-3.5 shrink-0"
          />
          <span class="text-xs font-mono font-bold tabular-nums">{{ formattedTime }}</span>
        </div>

        <div class="flex items-center gap-1 ml-auto">
          <Button
            v-if="canPause"
            type="button"
            variant="ghost"
            size="icon"
            class="h-8 w-8 rounded-md text-amber-700 hover:bg-amber-100/80 dark:text-amber-300 dark:hover:bg-amber-950/50"
            :aria-label="m.test.pauseBtnAria"
            @click="pauseTest"
          >
            <Pause class="h-4 w-4" />
          </Button>
          <Button
            v-if="!store.isPaused"
            type="button"
            variant="ghost"
            size="icon"
            class="h-8 w-8 rounded-md text-xs font-bold"
            :aria-label="tf(m.test.changeFontSizeAria, { scale: store.fontScale })"
            @click="cycleFontScale"
          >
            {{ fontLabelMap[store.fontScale] }}
          </Button>
          <Button
            v-if="!store.isPaused"
            type="button"
            variant="ghost"
            size="icon"
            class="h-8 w-8 rounded-md"
            :aria-label="m.test.viewInstructionsAria"
            @click="openInstructions"
          >
            <Info class="h-4 w-4" />
          </Button>
          <Button
            v-if="store.isActive && !store.isCompleted && !store.isPaused"
            type="button"
            variant="outline"
            size="sm"
            aria-label="End Test"
            class="h-8 px-2.5 gap-1 text-xs border-red-300 text-red-600 hover:bg-red-50 hover:border-red-400 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
            @click="openSubmitDialog"
          >
            <LogOut class="h-3.5 w-3.5" />
            <span>End Test</span>
          </Button>
        </div>
      </div>
    </div>

    <!-- Tablet & Desktop (sm+): single-row header -->
    <div class="hidden sm:flex h-14 items-center justify-between px-4 gap-2">
      <!-- Left: App Brand -->
      <div class="flex items-center gap-2 shrink-0">
        <div class="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <FileText class="h-4 w-4" />
        </div>
        <span class="text-sm font-semibold hidden md:inline">CBT Quiz Arena</span>
      </div>

      <!-- Center: Quiz Name -->
      <div class="flex items-center justify-center min-w-0 flex-1">
        <span
          class="text-base font-semibold truncate"
          :title="store.config.title || m.common.quizDefault"
        >
          {{ store.config.title || m.common.quizDefault }}
        </span>
      </div>

      <!-- Right: Controls -->
      <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <!-- Font size toggle: segmented on md+, compact cycle button on smaller screens -->
        <div
          v-if="!store.isPaused"
          class="hidden md:inline-flex items-center rounded-md border bg-muted/40 p-0.5"
          role="group"
          :aria-label="m.test.questionTextSizeAria"
        >
          <button
            v-for="scale in (['sm', 'md', 'lg'] as FontScale[])"
            :key="scale"
            type="button"
            class="px-2 py-1 text-xs font-semibold rounded transition-colors"
            :class="store.fontScale === scale
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'"
            :aria-pressed="store.fontScale === scale"
            :aria-label="tf(m.test.fontSizeAria, { label: scale === 'sm' ? m.test.fontSmall : scale === 'md' ? m.test.fontMedium : m.test.fontLarge })"
            @click="setFontScale(scale)"
          >
            {{ fontLabelMap[scale] }}
          </button>
        </div>
        <Button
          v-if="!store.isPaused"
          type="button"
          variant="ghost"
          size="icon"
          class="md:hidden h-9 w-9 rounded-md text-xs font-bold"
          :aria-label="tf(m.test.changeFontSizeAria, { scale: store.fontScale })"
          @click="cycleFontScale"
        >
          {{ fontLabelMap[store.fontScale] }}
        </Button>

        <!-- Instructions -->
        <Button
          v-if="!store.isPaused"
          type="button"
          variant="ghost"
          size="sm"
          class="h-9 px-2 lg:px-2.5 gap-1.5"
          :aria-label="m.test.viewInstructionsAria"
          @click="openInstructions"
        >
          <Info class="h-4 w-4" />
          <span class="hidden lg:inline">{{ m.test.instructionsLabel }}</span>
        </Button>

        <!-- Pause (Flexible Practice Mode only) -->
        <Button
          v-if="canPause"
          type="button"
          variant="outline"
          size="sm"
          aria-label="Pause"
          class="h-9 px-2.5 lg:px-3 gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 hover:border-amber-400 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/30"
          @click="pauseTest"
        >
          <Pause class="h-4 w-4" />
          <span class="hidden lg:inline">Pause</span>
        </Button>

        <!-- Timer (only shown during active test) -->
        <div
          v-if="store.isActive && !store.isCompleted"
          class="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 transition-colors"
          :class="store.isPaused
            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-600 dark:text-amber-300'
            : isOvertime
              ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:border-orange-600 dark:text-orange-300'
              : isLowTime
                ? 'border-red-500 bg-red-50 text-red-600 dark:bg-red-950/40 dark:border-red-600 dark:text-red-400'
                : 'border-border'"
          :aria-label="store.isPaused ? m.test.timerPausedAria : isOvertime ? m.test.overtimeElapsedAria : m.test.timeRemainingAria"
        >
          <PauseCircle
            v-if="store.isPaused"
            class="h-4 w-4 shrink-0"
          />
          <Timer
            v-else
            class="h-4 w-4 shrink-0"
          />
          <span class="text-sm font-mono font-bold tabular-nums">{{ formattedTime }}</span>
        </div>

        <!-- End Test button -->
        <Button
          v-if="store.isActive && !store.isCompleted && !store.isPaused"
          type="button"
          variant="outline"
          size="sm"
          aria-label="End Test"
          class="h-9 px-3 gap-1.5 border-red-300 text-red-600 hover:bg-red-50 hover:border-red-400 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
          @click="openSubmitDialog"
        >
          <LogOut class="h-4 w-4" />
          <span>End Test</span>
        </Button>

        <!-- Dark Mode Toggle -->
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-9 w-9 rounded-md"
          :aria-label="store.isDarkMode ? m.common.switchToLight : m.common.switchToDark"
          @click="toggleDarkMode"
        >
          <Sun
            v-if="store.isDarkMode"
            class="h-4 w-4"
          />
          <Moon
            v-else
            class="h-4 w-4"
          />
        </Button>
      </div>
    </div>
  </header>
</template>
