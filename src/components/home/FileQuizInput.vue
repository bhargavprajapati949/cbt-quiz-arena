<script setup lang="ts">
import { ref } from 'vue'
import { Upload, AlertTriangle } from 'lucide-vue-next'
import { parseJsonSyntax, validateQuizSchema } from '@/lib/quizValidator'
import { useI18n } from '@/i18n'
import type { LoadedQuizPayload } from './quizInputMethods'

const { m } = useI18n()

const emit = defineEmits<{
  loaded: [payload: LoadedQuizPayload]
}>()

const fileInput = ref<HTMLInputElement | null>(null)
const fileError = ref<string>('')
const isDragging = ref<boolean>(false)

const processFile = (file: File) => {
  fileError.value = ''
  if (!file.name.toLowerCase().endsWith('.json')) {
    fileError.value = m.value.home.fileInput.invalidExt
    return
  }

  const reader = new FileReader()
  reader.onload = (e) => {
    const raw = typeof e.target?.result === 'string' ? e.target.result : ''
    const parsed = parseJsonSyntax(raw)
    if (!parsed.ok) {
      fileError.value = parsed.error
      return
    }

    const validation = validateQuizSchema(parsed.data)
    if (!validation.ok) {
      fileError.value = validation.error
      return
    }

    emit('loaded', {
      methodId: 'file',
      config: validation.config,
      sourceLabel: file.name,
    })
  }
  reader.readAsText(file)
}

const handleFileInput = (event: Event) => {
  const input = event.target as HTMLInputElement
  if (input.files?.[0]) {
    processFile(input.files[0])
    input.value = ''
  }
}

const handleDrop = (event: DragEvent) => {
  isDragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) {
    processFile(file)
  }
}
</script>

<template>
  <div>
    <div
      class="relative border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer"
      :class="isDragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'"
      @dragover.prevent="isDragging = true"
      @dragleave="isDragging = false"
      @drop.prevent="handleDrop"
      @click="fileInput?.click()"
    >
      <input
        id="quiz-file-input"
        ref="fileInput"
        name="quiz-file"
        type="file"
        accept=".json"
        :aria-label="m.home.fileInput.uploadAria"
        class="hidden"
        @change="handleFileInput"
      >
      <Upload class="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
      <p class="text-sm text-muted-foreground">
        <span class="font-semibold text-foreground">{{ m.home.fileInput.clickToUpload }}</span>
        {{ m.home.fileInput.dragAndDrop }}
      </p>
      <p class="text-xs text-muted-foreground mt-1">
        {{ m.home.fileInput.jsonOnly }}
      </p>
    </div>

    <p
      v-if="fileError"
      class="mt-3 text-sm text-red-600 dark:text-red-400 flex items-start gap-1.5"
    >
      <AlertTriangle class="h-4 w-4 shrink-0 mt-0.5" />
      <span>{{ fileError }}</span>
    </p>
  </div>
</template>
