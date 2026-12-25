<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { AlertTriangle, Trash2 } from 'lucide-vue-next'
import { parseJsonSyntax, validateQuizSchema } from '@/lib/quizValidator'
import { useI18n } from '@/i18n'
import type { LoadedQuizPayload, QuizInputMethodId } from './quizInputMethods'

const { m } = useI18n()

const props = defineProps<{
  activeSourceMethod: QuizInputMethodId | null
}>()

const emit = defineEmits<{
  loaded: [payload: LoadedQuizPayload]
  clearIfActive: [methodId: QuizInputMethodId]
}>()

const rawJson = ref<string>('')
const jsonError = ref<string>('')
let debounceTimer: ReturnType<typeof setTimeout> | null = null

const validateAndApply = (input: string) => {
  if (input.trim() === '') {
    jsonError.value = ''
    if (props.activeSourceMethod === 'json') {
      emit('clearIfActive', 'json')
    }
    return
  }

  // Stage 1: General JSON syntax verification
  const parsed = parseJsonSyntax(input)
  if (!parsed.ok) {
    jsonError.value = parsed.error
    if (props.activeSourceMethod === 'json') {
      emit('clearIfActive', 'json')
    }
    return
  }

  // Stage 2: Automatic quiz schema verification once JSON syntax is valid
  const validation = validateQuizSchema(parsed.data)
  if (!validation.ok) {
    jsonError.value = validation.error
    if (props.activeSourceMethod === 'json') {
      emit('clearIfActive', 'json')
    }
    return
  }

  jsonError.value = ''
  emit('loaded', {
    methodId: 'json',
    config: validation.config,
    sourceLabel: 'Pasted JSON',
  })
}

watch(rawJson, (newValue) => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
  debounceTimer = setTimeout(() => {
    validateAndApply(newValue)
  }, 200)
})

const clearJson = () => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  rawJson.value = ''
  jsonError.value = ''
  if (props.activeSourceMethod === 'json') {
    emit('clearIfActive', 'json')
  }
}

onUnmounted(() => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
})
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <Label
        for="quiz-json-textarea"
        class="text-sm"
      >
        {{ m.home.jsonInput.label }}
      </Label>
      <Button
        v-if="rawJson.length > 0"
        type="button"
        variant="ghost"
        size="sm"
        class="h-7 text-xs gap-1 text-muted-foreground"
        @click="clearJson"
      >
        <Trash2 class="h-3.5 w-3.5" />
        {{ m.common.clear }}
      </Button>
    </div>

    <Textarea
      id="quiz-json-textarea"
      v-model="rawJson"
      class="min-h-[210px] font-mono text-xs leading-relaxed"
      placeholder="{
  &quot;title&quot;: &quot;Sample Quiz&quot;,
  &quot;duration&quot;: 30,
  &quot;marksPerQuestion&quot;: 1,
  &quot;negativeMarks&quot;: 0.25,
  &quot;questions&quot;: [
    {
      &quot;id&quot;: 1,
      &quot;topic&quot;: &quot;Algebra&quot;,
      &quot;question&quot;: &quot;What is $2+2$?&quot;,
      &quot;options&quot;: { &quot;A&quot;: &quot;3&quot;, &quot;B&quot;: &quot;4&quot;, &quot;C&quot;: &quot;5&quot;, &quot;D&quot;: &quot;6&quot; },
      &quot;answer&quot;: &quot;B&quot;,
      &quot;explanation&quot;: &quot;2 plus 2 equals 4.&quot;
    },
    {
      &quot;id&quot;: 2,
      &quot;topic&quot;: &quot;Writing&quot;,
      &quot;question&quot;: &quot;Explain the **water cycle** (use {} for subjective or inline <svg> for diagrams).&quot;,
      &quot;options&quot;: {},
      &quot;answer&quot;: &quot;&quot;
    }
  ]
}"
    />

    <p
      v-if="jsonError"
      class="text-sm text-red-600 dark:text-red-400 flex items-start gap-1.5"
    >
      <AlertTriangle class="h-4 w-4 shrink-0 mt-0.5" />
      <span>{{ jsonError }}</span>
    </p>
  </div>
</template>
