<script setup lang="ts">
import { computed } from 'vue'
import { useTestSessionStore } from '@/stores/testSession'
import { useI18n } from '@/i18n'
import { renderRichText, renderRichInline, hasVisualOptions } from '@/lib/renderRichContent'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { LayoutGrid, Timer } from 'lucide-vue-next'

const emit = defineEmits<{
  openPalette: []
}>()

const store = useTestSessionStore()
const { m, tf, pluralUnit } = useI18n()

const currentQuestion = computed(() => {
  return store.questions[store.currentIndex] ?? null
})

const currentAttempt = computed(() => {
  if (!currentQuestion.value) return null
  return store.attempts[currentQuestion.value.id] ?? null
})

const allowOtherOption = computed(() => store.config.allowOtherOption !== false)

const fontScaleClass = computed(() => {
  switch (store.fontScale) {
    case 'sm':
      return 'text-xs sm:text-sm'
    case 'lg':
      return 'text-base sm:text-lg'
    case 'md':
    default:
      return 'text-sm sm:text-base'
  }
})

const proseScaleClass = computed(() => {
  switch (store.fontScale) {
    case 'sm':
      return 'prose-sm'
    case 'lg':
      return 'prose-base sm:prose-lg'
    case 'md':
    default:
      return 'prose-sm sm:prose-base'
  }
})

const renderedQuestion = computed(() => {
  if (!currentQuestion.value) return ''
  return renderRichText(currentQuestion.value.question)
})

const optionEntries = computed(() => {
  if (!currentQuestion.value) return []
  const entries = Object.entries(currentQuestion.value.options)
  if (entries.length > 0 && allowOtherOption.value) {
    entries.push(['OTHER', m.value.test.otherOptionLabel])
  }
  return entries
})

const isVisualOptions = computed(() => {
  if (!currentQuestion.value) return false
  return hasVisualOptions(currentQuestion.value.options)
})

const isSubjective = computed(() => {
  return currentQuestion.value ? Object.keys(currentQuestion.value.options).length === 0 : false
})

const showTextarea = computed(() => {
  if (!currentAttempt.value) return false
  return isSubjective.value || currentAttempt.value.selectedOption === 'OTHER'
})

const selectedOption = computed({
  get: () => currentAttempt.value?.selectedOption ?? '',
  set: (val: string) => {
    if (currentAttempt.value) {
      currentAttempt.value.selectedOption = val || null
      if (val !== 'OTHER' && !isSubjective.value) {
        currentAttempt.value.textResponse = null
      }
    }
  }
})

const textResponse = computed({
  get: () => currentAttempt.value?.textResponse ?? '',
  set: (val: string) => {
    if (currentAttempt.value) {
      currentAttempt.value.textResponse = val || null
    }
  }
})

const renderOptionText = (text: string): string => {
  return renderRichInline(text)
}

const getOptionAriaLabel = (key: string, value: string): string => {
  if (key === 'OTHER') return m.value.test.otherOptionAria
  const stripped = value
    .replace(/<svg[\s\S]*?<\/svg>/gi, ` ${m.value.test.diagramWord} `)
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return stripped ? `${key}. ${stripped}` : tf(m.value.test.optionAriaFallback, { key })
}
</script>

<template>
  <div
    v-if="currentQuestion"
    class="flex-1 overflow-y-auto p-4 sm:p-6"
  >
    <!-- Accessible page heading -->
    <h1 class="sr-only">
      {{ tf(m.test.accessibleHeading, {
        title: store.config.title || m.common.quizDefault,
        current: store.currentIndex + 1,
        total: store.questions.length,
      }) }}
    </h1>

    <!-- Non-blocking overtime strip -->
    <div
      v-if="!store.config.strictExamClock && store.overtimeAccepted"
      class="mb-4 flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs sm:text-sm text-orange-800 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200"
    >
      <Timer class="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
      <span>
        <strong>{{ m.test.overtimeBannerTitle }}</strong> —
        {{ tf(m.test.overtimeBannerBody, {
          duration: store.config.duration,
          unit: pluralUnit(store.config.duration, m.common.minuteOne, m.common.minuteMany),
        }) }}
      </span>
    </div>

    <!-- Question Header -->
    <div class="mb-4">
      <div class="flex items-center justify-between gap-2 mb-3">
        <div class="flex items-center gap-2">
          <span class="inline-flex items-center justify-center h-7 w-auto min-w-[28px] px-2 rounded-md bg-primary text-primary-foreground text-sm font-bold">
            Q{{ store.currentIndex + 1 }}
          </span>
          <span class="text-xs text-muted-foreground">
            {{ tf(m.test.ofTotal, { total: store.questions.length }) }}
          </span>
        </div>

        <!-- Mobile Palette trigger (replaces overlapping floating FAB) -->
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="lg:hidden h-9 gap-1.5"
          :aria-label="m.test.openPaletteAria"
          @click="emit('openPalette')"
        >
          <LayoutGrid class="h-4 w-4" />
          <span class="text-xs font-medium">{{ tf(m.test.paletteShort, { current: store.currentIndex + 1, total: store.questions.length }) }}</span>
        </Button>
      </div>

      <!-- eslint-disable-next-line vue/no-v-html -->
      <div
        class="prose dark:prose-invert max-w-none quiz-rich-content"
        :class="proseScaleClass"
        v-html="renderedQuestion"
      />
    </div>

    <!-- MCQ Options (keyed by question ID to prevent stale aria-label reuse) -->
    <div
      v-if="!isSubjective"
      class="mt-6"
    >
      <RadioGroup
        :key="currentQuestion.id"
        v-model="selectedOption"
        :class="isVisualOptions ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'"
      >
        <Label
          v-for="[key, value] in optionEntries"
          :key="`${currentQuestion.id}-${key}`"
          :for="`option-${currentQuestion.id}-${key}`"
          class="flex rounded-lg border p-3 transition-colors hover:bg-accent/50 cursor-pointer font-normal leading-relaxed"
          :class="[
            fontScaleClass,
            selectedOption === key ? 'border-primary bg-primary/5' : 'border-border',
            isVisualOptions && key === 'OTHER' ? 'sm:col-span-2 items-center gap-3' : '',
            isVisualOptions && key !== 'OTHER' ? 'quiz-option-visual flex-col items-stretch gap-2' : 'items-start gap-3',
          ]"
        >
          <template v-if="isVisualOptions && key !== 'OTHER'">
            <div class="flex items-center gap-2">
              <RadioGroupItem
                :id="`option-${currentQuestion.id}-${key}`"
                :value="key"
                :aria-label="getOptionAriaLabel(key, value)"
              />
              <span class="font-semibold text-sm">{{ key }}.</span>
            </div>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div
              class="flex-1 flex items-center justify-center quiz-rich-content min-w-0"
              v-html="renderOptionText(value)"
            />
          </template>

          <template v-else>
            <RadioGroupItem
              :id="`option-${currentQuestion.id}-${key}`"
              :value="key"
              :aria-label="getOptionAriaLabel(key, value)"
              class="mt-0.5 shrink-0"
            />
            <span class="flex-1 min-w-0 quiz-rich-content">
              <span
                v-if="key !== 'OTHER'"
                class="font-semibold mr-2"
              >{{ key }}.</span>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span v-html="renderOptionText(value)" />
            </span>
          </template>
        </Label>
      </RadioGroup>
    </div>

    <!-- Textarea for Subjective or OTHER -->
    <div
      v-if="showTextarea"
      class="mt-4"
    >
      <Label
        :for="`response-${currentQuestion.id}`"
        class="text-sm font-medium text-muted-foreground mb-2 block"
      >
        {{ isSubjective ? m.test.subjectivePrompt : m.test.otherPrompt }}
      </Label>
      <Textarea
        :id="`response-${currentQuestion.id}`"
        v-model="textResponse"
        :placeholder="isSubjective ? m.test.subjectivePlaceholder : m.test.otherPlaceholder"
        class="w-full h-32 resize-y"
        :class="fontScaleClass"
      />
    </div>
  </div>
</template>
