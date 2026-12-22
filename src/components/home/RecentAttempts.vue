<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuizHistoryStore, MAX_NON_FAVORITE_HISTORY } from '@/stores/quizHistory'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
import type { HistoryEntry } from '@/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AlertTriangle, Eye, History, RotateCcw, Star, Trash2 } from 'lucide-vue-next'

const historyStore = useQuizHistoryStore()
const sessionStore = useTestSessionStore()
const router = useRouter()
const { initializeTest } = useCbtEngine()

const showClearDialog = ref(false)
const pendingDeleteFavorite = ref<HistoryEntry | null>(null)
const entries = computed(() => historyStore.sortedEntries)
const hasMixedHistory = computed(
  () => historyStore.favoriteCount > 0 && historyStore.nonFavoriteCount > 0
)

const clone = <T>(val: T): T => JSON.parse(JSON.stringify(val)) as T

const formatAttemptDate = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const stripRetrySuffix = (title?: string): string => {
  if (!title) return ''
  return title.trim().replace(/\s*[—-]\s*Retry$/i, '').trim()
}

const viewResult = (entry: HistoryEntry) => {
  sessionStore.currentAttemptId = entry.id
  sessionStore.isActive = true
  sessionStore.isCompleted = true
  sessionStore.hasSeenInstructions = true
  sessionStore.endsAt = undefined
  sessionStore.config = clone(entry.config)
  sessionStore.questions = clone(entry.questions)
  sessionStore.attempts = clone(entry.attempts)
  sessionStore.currentIndex = 0
  sessionStore.timeRemainingSec = entry.timeRemainingSec
  sessionStore.isSubmitDialogOpen = false
  sessionStore.isInstructionsOpen = false
  router.push('/result')
}

const retakeAttempt = (entry: HistoryEntry) => {
  const clonedQuestions = clone(entry.questions)
  const cleanTitle = stripRetrySuffix(entry.config.title)
  initializeTest(
    {
      ...(cleanTitle ? { title: cleanTitle } : {}),
      duration: Math.max(1, entry.config.duration || clonedQuestions.length),
      questions: clonedQuestions,
    },
    entry.config.enableNegativeMarking,
    {
      allowOtherOption: entry.config.allowOtherOption ?? true,
      enableKeyboardShortcuts: entry.config.enableKeyboardShortcuts ?? false,
      shuffleQuestions: entry.config.shuffleQuestions ?? false,
      shuffleOptions: entry.config.shuffleOptions ?? false,
    }
  )
  router.push('/test')
}

const handleClearNonFavorites = () => {
  historyStore.clearNonFavorites()
  showClearDialog.value = false
}

const handleClearAll = () => {
  historyStore.clearAll()
  showClearDialog.value = false
}

const requestDelete = (entry: HistoryEntry) => {
  if (entry.isFavorite) {
    pendingDeleteFavorite.value = entry
    return
  }
  historyStore.deleteEntry(entry.id)
}

const confirmDeleteFavorite = () => {
  if (pendingDeleteFavorite.value) {
    historyStore.deleteEntry(pendingDeleteFavorite.value.id)
  }
  pendingDeleteFavorite.value = null
}
</script>

<template>
  <Card
    v-if="entries.length > 0"
    class="mb-6"
  >
    <CardHeader class="pb-3">
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div class="min-w-0 flex-1">
          <CardTitle
            as="h2"
            class="flex items-center gap-2 text-xl"
          >
            <History class="h-5 w-5" />
            Recent Attempts
          </CardTitle>
          <CardDescription class="mt-1">
            Last {{ MAX_NON_FAVORITE_HISTORY }} non-favorite attempts are kept automatically on this device. Star important tests to keep them pinned.
          </CardDescription>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="min-h-[36px] shrink-0 self-start text-xs text-muted-foreground hover:text-destructive gap-1.5"
          @click="showClearDialog = true"
        >
          <Trash2 class="h-3.5 w-3.5" />
          Clear History
        </Button>
      </div>
    </CardHeader>

    <CardContent class="space-y-2.5">
      <div
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-lg border bg-background p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors"
        :class="entry.isFavorite ? 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50/30 dark:bg-amber-950/15' : ''"
      >
        <div class="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            class="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-pressed="entry.isFavorite"
            :aria-label="entry.isFavorite ? `Remove ${entry.config.title || 'Quiz'} from favorites` : `Favorite ${entry.config.title || 'Quiz'}`"
            @click="historyStore.toggleFavorite(entry.id)"
          >
            <Star
              class="h-4 w-4"
              :class="entry.isFavorite
                ? 'fill-amber-400 text-amber-500 dark:text-amber-400'
                : 'text-muted-foreground'"
            />
          </button>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <p class="text-sm font-semibold text-foreground truncate max-w-full">
                {{ entry.config.title || 'Quiz' }}
              </p>
              <span
                v-if="entry.summary.pendingGrading > 0"
                class="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
              >
                {{ entry.summary.pendingGrading }} pending
              </span>
            </div>
            <div class="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span class="whitespace-nowrap">{{ formatAttemptDate(entry.completedAt) }} · {{ entry.questions.length }} Qs</span>
              <span class="whitespace-nowrap">
                <strong class="font-medium text-foreground">
                  {{ entry.summary.total.toFixed(2) }} / {{ entry.summary.maxMarks }} ({{ entry.summary.scorePct.toFixed(1) }}%)
                </strong>
                <template v-if="entry.summary.accuracyPct !== null">
                  · {{ entry.summary.accuracyPct.toFixed(1) }}% accuracy
                </template>
              </span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:pl-0 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1"
            @click="viewResult(entry)"
          >
            <Eye class="h-3.5 w-3.5" />
            View Result
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-9 sm:h-8 text-xs gap-1"
            @click="retakeAttempt(entry)"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            Retake
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-destructive ml-auto sm:ml-0"
            :aria-label="`Delete ${entry.config.title || 'Quiz'} attempt`"
            @click="requestDelete(entry)"
          >
            <Trash2 class="h-4 w-4" />
          </Button>
        </div>
      </div>
    </CardContent>
  </Card>

  <Dialog
    :open="showClearDialog"
    @update:open="(val: boolean) => { showClearDialog = val }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Clear Recent Attempts?
        </DialogTitle>
        <DialogDescription>
          <template v-if="historyStore.favoriteCount > 0 && historyStore.nonFavoriteCount > 0">
            You have <strong>{{ historyStore.favoriteCount }}</strong> starred attempt(s) and <strong>{{ historyStore.nonFavoriteCount }}</strong> regular attempt(s). Starred attempts are kept safe unless you choose to delete everything.
          </template>
          <template v-else-if="historyStore.favoriteCount > 0">
            All <strong>{{ historyStore.favoriteCount }}</strong> saved attempt(s) are starred. Deleting all will permanently remove your favorites from this browser.
          </template>
          <template v-else>
            This will permanently delete all <strong>{{ historyStore.nonFavoriteCount }}</strong> saved attempt(s) from this browser.
          </template>
        </DialogDescription>
      </DialogHeader>

      <DialogFooter
        class="pt-2"
        :class="hasMixedHistory ? 'flex-col sm:flex-col gap-2 sm:gap-x-0' : 'flex-col-reverse sm:flex-row gap-2'"
      >
        <template v-if="hasMixedHistory">
          <Button
            type="button"
            class="w-full bg-blue-600 hover:bg-blue-700 text-white"
            @click="handleClearNonFavorites"
          >
            Clear Non-Favorites ({{ historyStore.nonFavoriteCount }})
          </Button>
          <Button
            type="button"
            variant="destructive"
            class="w-full"
            @click="handleClearAll"
          >
            Delete All (incl. Favorites)
          </Button>
          <Button
            type="button"
            variant="outline"
            class="w-full"
            @click="showClearDialog = false"
          >
            Cancel
          </Button>
        </template>

        <template v-else>
          <Button
            type="button"
            variant="outline"
            class="w-full sm:w-auto"
            @click="showClearDialog = false"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            class="w-full sm:w-auto"
            @click="handleClearAll"
          >
            Delete All ({{ entries.length }})
          </Button>
        </template>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  <Dialog
    :open="Boolean(pendingDeleteFavorite)"
    @update:open="(val: boolean) => { if (!val) pendingDeleteFavorite = null }"
  >
    <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <AlertTriangle class="h-5 w-5 text-amber-500 shrink-0" />
          Delete Starred Attempt?
        </DialogTitle>
        <DialogDescription>
          <strong>{{ pendingDeleteFavorite?.config.title || 'Quiz' }}</strong> is starred as a favorite. Are you sure you want to permanently remove it from this browser?
        </DialogDescription>
      </DialogHeader>
      <DialogFooter class="flex-col sm:flex-row gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          class="w-full sm:w-auto"
          @click="pendingDeleteFavorite = null"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          class="w-full sm:w-auto"
          @click="confirmDeleteFavorite"
        >
          Delete Attempt
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
