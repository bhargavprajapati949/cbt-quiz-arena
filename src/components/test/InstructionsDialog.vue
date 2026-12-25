<script setup lang="ts">
import { computed } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { formatMark, resolveMarkingScheme } from '@/lib/resultAnalytics'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Info, Play } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  isInitial?: boolean
}>(), {
  isInitial: false,
})

const emit = defineEmits<{
  begin: []
}>()

const store = useTestSessionStore()

const markingScheme = computed(() => resolveMarkingScheme(store.config))

const handleOpenChange = (open: boolean) => {
  if (!open) {
    if (props.isInitial) {
      emit('begin')
    } else {
      store.isInstructionsOpen = false
    }
  }
}

const handleAction = () => {
  if (props.isInitial) {
    emit('begin')
  } else {
    store.isInstructionsOpen = false
  }
}
</script>

<template>
  <Dialog
    :open="store.isInstructionsOpen"
    @update:open="handleOpenChange"
  >
    <DialogContent class="sm:max-w-2xl max-w-[calc(100vw-2rem)] max-h-[85vh] flex flex-col rounded-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2 text-lg">
          <Info class="h-5 w-5 text-primary shrink-0" />
          Test Instructions
        </DialogTitle>
        <DialogDescription>
          Please read these instructions carefully before {{ isInitial ? 'starting' : 'continuing' }} the test.
        </DialogDescription>
      </DialogHeader>

      <div class="flex-1 overflow-y-auto pr-1 space-y-4 text-sm text-foreground">
        <!-- General -->
        <section class="space-y-1.5">
          <h3 class="font-semibold text-sm text-foreground">
            General Instructions
          </h3>
          <ol class="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>
              Total duration of this test is <strong class="text-foreground">{{ store.config.duration }} {{ store.config.duration === 1 ? 'minute' : 'minutes' }}</strong> ({{ store.questions.length }} {{ store.questions.length === 1 ? 'question' : 'questions' }}).
            </li>
            <li>
              <template v-if="store.config.strictExamClock">
                The countdown timer in the top bar shows the remaining time. When it reaches <strong class="text-foreground">00:00:00</strong>, your test will be submitted automatically. Closing the tab or choosing Resume Later does <strong class="text-foreground">not</strong> pause the timer.
              </template>
              <template v-else>
                The countdown timer in the top bar shows the remaining time. When it reaches <strong class="text-foreground">00:00:00</strong>, you can choose to <strong class="text-foreground">Submit Test</strong> or <strong class="text-foreground">Continue in Overtime</strong>. Closing the tab or choosing Resume Later pauses your timer.
              </template>
              <span v-if="isInitial"> The timer starts only after you click <strong>I Understand — Begin Test</strong>.</span>
            </li>
            <li>
              <template v-if="markingScheme.negativePenalty > 0">
                Marking scheme: <strong class="text-green-600 dark:text-green-400">+{{ formatMark(markingScheme.marksPerQuestion) }}</strong> for each correct MCQ, <strong class="text-red-600 dark:text-red-400">-{{ formatMark(markingScheme.negativePenalty) }}</strong> for each incorrect MCQ, and <strong class="text-foreground">0</strong> for unattempted questions.
              </template>
              <template v-else>
                Marking scheme: <strong class="text-green-600 dark:text-green-400">+{{ formatMark(markingScheme.marksPerQuestion) }}</strong> for each correct MCQ. <strong class="text-foreground">No negative marking</strong> for incorrect or unattempted questions.
              </template>
            </li>
          </ol>
        </section>

        <!-- Palette Symbols Table -->
        <section class="space-y-2">
          <h3 class="font-semibold text-sm text-foreground">
            Question Palette Symbols
          </h3>
          <div class="overflow-x-auto rounded-lg border">
            <table class="w-full text-xs sm:text-sm">
              <thead class="bg-muted/60">
                <tr class="border-b text-left">
                  <th class="px-3 py-2 font-medium w-16">
                    Symbol
                  </th>
                  <th class="px-3 py-2 font-medium">
                    Meaning
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y">
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded border border-gray-300 dark:border-slate-500 bg-white dark:bg-slate-700 text-[10px] font-semibold text-gray-700 dark:text-slate-200">
                      1
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    You have <strong class="text-foreground">not visited</strong> the question yet.
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-red-500 text-[10px] font-semibold text-white">
                      2
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    You have <strong class="text-foreground">not answered</strong> the question.
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-green-500 text-[10px] font-semibold text-white">
                      3
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    You have <strong class="text-foreground">answered</strong> the question.
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-purple-500 text-[10px] font-semibold text-white">
                      4
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    You have <strong class="text-foreground">not answered</strong>, but marked the question for review.
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="relative inline-flex h-6 w-6 items-center justify-center rounded bg-purple-500 text-[10px] font-semibold text-white">
                      5
                      <span class="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-400 border border-white" />
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    You have <strong class="text-foreground">answered and marked for review</strong>. This answer <strong class="text-foreground">will be considered for evaluation</strong>.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Answering Steps -->
        <section class="space-y-1.5">
          <h3 class="font-semibold text-sm text-foreground">
            Navigating &amp; Answering Questions
          </h3>
          <ol class="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>
              Click an option to select your answer. To remove it, click <strong class="text-foreground">Clear Response</strong>.
            </li>
            <li>
              Click <strong class="text-foreground">Save &amp; Next</strong> to save your answer and move forward (on the last question, it opens the submit summary).
            </li>
            <li>
              Click <strong class="text-foreground">Mark for Review &amp; Next</strong> to flag a question for later review. If an option is selected, your answer <strong class="text-foreground">is saved and will be evaluated</strong>; if unanswered, it is flagged without an answer.
            </li>
            <li class="text-amber-700 dark:text-amber-300">
              <strong>Important:</strong> Clicking <strong>Previous</strong> or jumping to another question in the Question Palette <strong>without</strong> clicking Save &amp; Next or Mark for Review &amp; Next will discard any unsaved selection on the current question (matching official CBT exam behavior).
            </li>
          </ol>
        </section>

        <!-- Optional Keyboard Shortcuts -->
        <section
          v-if="store.config.enableKeyboardShortcuts"
          class="rounded-lg border bg-muted/40 p-3 space-y-1.5"
        >
          <h3 class="font-semibold text-sm text-foreground">
            Keyboard Shortcuts (Enabled)
          </h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-muted-foreground">
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">A–D</kbd> / <kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">1–4</kbd> Select option</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">Enter</kbd> Save &amp; Next</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">←</kbd> Previous</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">M</kbd> Mark &amp; Next</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">C</kbd> Clear Response</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">?</kbd> Instructions</span>
          </div>
        </section>
      </div>

      <DialogFooter class="pt-3 border-t">
        <Button
          class="w-full sm:w-auto gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
          @click="handleAction"
        >
          <Play
            v-if="isInitial"
            class="h-4 w-4"
          />
          {{ isInitial ? 'I Understand — Begin Test' : 'Close Instructions' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
