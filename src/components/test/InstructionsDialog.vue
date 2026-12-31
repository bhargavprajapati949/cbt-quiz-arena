<script setup lang="ts">
import { computed } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { useI18n } from '@/i18n'
import { formatMark, resolveMarkingScheme } from '@/lib/resultAnalytics'
import LanguageSwitcher from '@/components/layout/LanguageSwitcher.vue'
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
const { m, tf, pluralUnit } = useI18n()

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
      <DialogHeader class="pr-6">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle class="flex items-center gap-2 text-lg">
            <Info class="h-5 w-5 text-primary shrink-0" />
            {{ m.test.instructions.title }}
          </DialogTitle>
          <LanguageSwitcher compact />
        </div>
        <DialogDescription>
          {{ isInitial ? m.test.instructions.subtitleInitial : m.test.instructions.subtitleLater }}
        </DialogDescription>
      </DialogHeader>

      <div class="flex-1 overflow-y-auto pr-1 space-y-4 text-sm text-foreground">
        <!-- General -->
        <section class="space-y-1.5">
          <h3 class="font-semibold text-sm text-foreground">
            {{ m.test.instructions.generalHeading }}
          </h3>
          <ol class="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>
              {{ tf(m.test.instructions.durationRule, {
                duration: store.config.duration,
                durationUnit: pluralUnit(store.config.duration, m.common.minuteOne, m.common.minuteMany),
                count: store.questions.length,
                questionUnit: pluralUnit(store.questions.length, m.common.questionOne, m.common.questionMany),
              }) }}
            </li>
            <li>
              <template v-if="store.config.strictExamClock">
                {{ m.test.instructions.timerStrict }}
              </template>
              <template v-else>
                {{ m.test.instructions.timerFlexible }}
              </template>
              <span v-if="isInitial">{{ ' ' + m.test.instructions.timerStartNote }}</span>
            </li>
            <li>
              <template v-if="markingScheme.negativePenalty > 0">
                {{ tf(m.test.instructions.markingWithNeg, {
                  marks: formatMark(markingScheme.marksPerQuestion),
                  neg: formatMark(markingScheme.negativePenalty),
                }) }}
              </template>
              <template v-else>
                {{ tf(m.test.instructions.markingNoNeg, {
                  marks: formatMark(markingScheme.marksPerQuestion),
                }) }}
              </template>
            </li>
          </ol>
        </section>

        <!-- Palette Symbols Table -->
        <section class="space-y-2">
          <h3 class="font-semibold text-sm text-foreground">
            {{ m.test.instructions.symbolsHeading }}
          </h3>
          <div class="overflow-x-auto rounded-lg border">
            <table class="w-full text-xs sm:text-sm">
              <thead class="bg-muted/60">
                <tr class="border-b text-left">
                  <th class="px-3 py-2 font-medium w-16">
                    {{ m.test.instructions.colSymbol }}
                  </th>
                  <th class="px-3 py-2 font-medium">
                    {{ m.test.instructions.colMeaning }}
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
                    {{ m.test.instructions.sym1 }}
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-red-500 text-[10px] font-semibold text-white">
                      2
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    {{ m.test.instructions.sym2 }}
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-green-500 text-[10px] font-semibold text-white">
                      3
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    {{ m.test.instructions.sym3 }}
                  </td>
                </tr>
                <tr>
                  <td class="px-3 py-2">
                    <span class="inline-flex h-6 w-6 items-center justify-center rounded bg-purple-500 text-[10px] font-semibold text-white">
                      4
                    </span>
                  </td>
                  <td class="px-3 py-2 text-muted-foreground">
                    {{ m.test.instructions.sym4 }}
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
                    {{ m.test.instructions.sym5 }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Answering Steps -->
        <section class="space-y-1.5">
          <h3 class="font-semibold text-sm text-foreground">
            {{ m.test.instructions.navHeading }}
          </h3>
          <ol class="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>{{ m.test.instructions.nav1 }}</li>
            <li>{{ m.test.instructions.nav2 }}</li>
            <li>{{ m.test.instructions.nav3 }}</li>
            <li class="text-amber-700 dark:text-amber-300 font-medium">
              {{ m.test.instructions.navWarning }}
            </li>
          </ol>
        </section>

        <!-- Optional Keyboard Shortcuts -->
        <section
          v-if="store.config.enableKeyboardShortcuts"
          class="rounded-lg border bg-muted/40 p-3 space-y-1.5"
        >
          <h3 class="font-semibold text-sm text-foreground">
            {{ m.test.instructions.shortcutsHeading }}
          </h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-muted-foreground">
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">A–D</kbd> / <kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">1–4</kbd> {{ m.test.instructions.scSelect }}</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">Enter</kbd> {{ m.test.instructions.scSaveNext }}</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">←</kbd> {{ m.test.instructions.scPrev }}</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">M</kbd> {{ m.test.instructions.scMark }}</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">C</kbd> {{ m.test.instructions.scClear }}</span>
            <span v-if="!store.config.strictExamClock"><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">P</kbd> {{ m.test.instructions.scPause }}</span>
            <span><kbd class="px-1.5 py-0.5 rounded border bg-background text-foreground font-mono">?</kbd> {{ m.test.instructions.scInstructions }}</span>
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
          {{ isInitial ? m.test.instructions.beginBtn : m.test.instructions.closeBtn }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
