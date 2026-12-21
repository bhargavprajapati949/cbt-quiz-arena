<script setup lang="ts">
import { computed, ref } from 'vue'
import { normalizeQuizUrl } from '@/composables/useRemoteQuiz'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertTriangle, Check, Copy, Link, Loader2, X, Info } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  url: string
  isLoading?: boolean
  errorMessage?: string
}>(), {
  isLoading: false,
  errorMessage: '',
})

const emit = defineEmits<{
  'update:url': [value: string]
  loadUrl: [url: string]
  dismissError: []
}>()

const shareCopied = ref<boolean>(false)
const copyError = ref<string>('')

const urlMeta = computed(() => normalizeQuizUrl(props.url))
const trimmedUrl = computed(() => urlMeta.value.normalized)
const isValidHttpUrl = computed(() => /^https?:\/\/\S+$/i.test(trimmedUrl.value))

const shareableUrl = computed(() => {
  if (!isValidHttpUrl.value) return ''
  return `${window.location.origin}${window.location.pathname}#/?test=${encodeURIComponent(trimmedUrl.value)}`
})

const handleLoad = () => {
  if (!trimmedUrl.value || props.isLoading) return
  emit('loadUrl', trimmedUrl.value)
}

const copyShareLink = async () => {
  if (!shareableUrl.value) return
  copyError.value = ''
  try {
    await navigator.clipboard.writeText(shareableUrl.value)
    shareCopied.value = true
    setTimeout(() => {
      shareCopied.value = false
    }, 2000)
  } catch {
    copyError.value = 'Clipboard unavailable. Please select and copy the link manually.'
  }
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <Label
        for="quiz-link-input"
        class="mb-2 block text-sm"
      >
        Quiz JSON URL
      </Label>
      <div class="flex flex-col sm:flex-row gap-2">
        <Input
          id="quiz-link-input"
          :model-value="url"
          type="url"
          placeholder="https://raw.githubusercontent.com/.../quiz.json"
          :disabled="isLoading"
          @update:model-value="(val: string | number) => emit('update:url', String(val))"
          @keydown.enter.prevent="handleLoad"
        />
        <Button
          type="button"
          class="shrink-0 min-h-[40px] gap-1.5 disabled:opacity-60"
          :disabled="!trimmedUrl || isLoading"
          @click="handleLoad"
        >
          <Loader2
            v-if="isLoading"
            class="h-4 w-4 animate-spin"
          />
          <Link
            v-else
            class="h-4 w-4"
          />
          {{ isLoading ? 'Loading...' : 'Load Quiz' }}
        </Button>
      </div>

      <p
        v-if="!trimmedUrl"
        class="mt-2 text-xs text-muted-foreground flex items-center gap-1.5"
      >
        <Info class="h-3.5 w-3.5 shrink-0" />
        <span>Paste any public JSON link (or a GitHub file URL) to load it and generate a shareable direct test link.</span>
      </p>

      <p
        v-else-if="urlMeta.wasConverted"
        class="mt-2 text-xs text-blue-700 dark:text-blue-300 flex items-start gap-1.5"
      >
        <Info class="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>GitHub page link detected — automatically converted to Raw JSON URL for loading &amp; sharing.</span>
      </p>
    </div>

    <!-- Shareable link generator for non-technical users -->
    <div
      v-if="shareableUrl"
      class="rounded-lg border bg-muted/40 p-3 space-y-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-xs font-medium text-muted-foreground">
          Shareable direct test link (opens &amp; loads automatically):
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="h-8 text-xs gap-1.5"
          @click="copyShareLink"
        >
          <Check
            v-if="shareCopied"
            class="h-3.5 w-3.5 text-green-600 dark:text-green-400"
          />
          <Copy
            v-else
            class="h-3.5 w-3.5"
          />
          {{ shareCopied ? 'Copied!' : 'Copy Share Link' }}
        </Button>
      </div>
      <p class="text-xs font-mono text-foreground/80 break-all bg-background rounded border px-2.5 py-1.5">
        {{ shareableUrl }}
      </p>
      <p
        v-if="copyError"
        class="text-xs text-amber-700 dark:text-amber-300"
      >
        {{ copyError }}
      </p>
    </div>

    <!-- Remote fetch / validation error -->
    <div
      v-if="errorMessage && !isLoading"
      class="rounded-lg border border-destructive/50 bg-destructive/10 p-3.5 text-destructive"
    >
      <div class="flex items-start gap-2.5">
        <AlertTriangle class="h-4 w-4 shrink-0 mt-0.5" />
        <p class="flex-1 text-sm">
          {{ errorMessage }}
        </p>
        <button
          type="button"
          class="text-destructive/70 hover:text-destructive transition-colors"
          aria-label="Dismiss error"
          @click="emit('dismissError')"
        >
          <X class="h-4 w-4" />
        </button>
      </div>
    </div>
  </div>
</template>
