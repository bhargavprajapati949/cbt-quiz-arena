<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { useRemoteQuiz } from '@/composables/useRemoteQuiz'
import type { QuizConfig } from '@/types'
import { Button } from '@/components/ui/button'
import PageHeader from '@/components/layout/PageHeader.vue'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  QUIZ_INPUT_METHODS,
  type LoadedQuizPayload,
  type QuizInputMethodId,
} from '@/components/home/quizInputMethods'
import { Play, Trash2, AlertTriangle, Clock, Copy, Check, X, FileInput, Sparkles, Loader2 } from 'lucide-vue-next'

const DEMO_QUIZ_URL =
  'https://raw.githubusercontent.com/bhargavprajapati949/cbt-quiz-arena/refs/heads/main/quiz.json'

const router = useRouter()
const route = useRoute()
const store = useTestSessionStore()
const { initializeTest, discardTest } = useCbtEngine()
const { isLoading: isRemoteLoading, fetchError: remoteFetchError, loadFromUrl } = useRemoteQuiz()
const {
  isLoading: isDemoLoading,
  fetchError: demoFetchError,
  loadFromUrl: loadDemoFromUrl,
} = useRemoteQuiz()

const activeMethodId = ref<QuizInputMethodId>('file')
const quizData = ref<QuizConfig | null>(null)
const activeSourceMethod = ref<QuizInputMethodId | null>(null)
const sourceLabel = ref<string>('')
const loadedRemoteUrl = ref<string>('')
const remoteUrlInput = ref<string>('')

const testName = ref<string>('')
const duration = ref<number>(60)
const enableNegativeMarking = ref<boolean>(false)
const showResumeDialog = ref<boolean>(false)
const promptCopied = ref<boolean>(false)
const includeVisualPrompt = ref<boolean>(false)

const activeMethod = computed(
  () => QUIZ_INPUT_METHODS.find((m) => m.id === activeMethodId.value) ?? QUIZ_INPUT_METHODS[0]
)

const activeMethodProps = computed(() => {
  switch (activeMethodId.value) {
    case 'link':
      return {
        url: remoteUrlInput.value,
        isLoading: isRemoteLoading.value,
        errorMessage: remoteFetchError.value,
      }
    case 'json':
      return {
        activeSourceMethod: activeSourceMethod.value,
      }
    case 'file':
    default:
      return {}
  }
})

const hasActiveSession = computed(() => store.isActive && !store.isCompleted)

const resumeTimeFormatted = computed(() => {
  const total = store.timeRemainingSec
  const min = Math.floor(total / 60)
  const sec = total % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
})

onMounted(async () => {
  // If the user has an active session, show the resume dialog immediately
  // before attempting any remote fetch.
  if (hasActiveSession.value) {
    showResumeDialog.value = true
    return
  }

  await checkAndLoadRemoteQuiz()
})

const applyLoadedQuiz = (payload: LoadedQuizPayload) => {
  quizData.value = payload.config
  activeSourceMethod.value = payload.methodId
  sourceLabel.value = payload.sourceLabel
  loadedRemoteUrl.value = payload.sourceUrl ?? ''
  demoFetchError.value = ''

  if (payload.methodId !== 'link') {
    remoteFetchError.value = ''
  }

  testName.value = payload.config.title ?? ''
  if (payload.config.duration) {
    duration.value = payload.config.duration
  }
}

const handleLoadDemoQuiz = async () => {
  if (isDemoLoading.value) return
  const config = await loadDemoFromUrl(DEMO_QUIZ_URL)
  if (config) {
    quizData.value = config
    activeSourceMethod.value = null
    sourceLabel.value = 'Demo Quiz'
    loadedRemoteUrl.value = ''
    remoteFetchError.value = ''
    testName.value = config.title ?? 'Demo Quiz'
    if (config.duration) {
      duration.value = config.duration
    }
  }
}

const clearLoadedQuiz = () => {
  quizData.value = null
  activeSourceMethod.value = null
  sourceLabel.value = ''
  loadedRemoteUrl.value = ''
  testName.value = ''
}

const handleClearIfActive = (methodId: QuizInputMethodId) => {
  if (activeSourceMethod.value === methodId) {
    clearLoadedQuiz()
  }
}

const extractUrlLabel = (url: string): string => {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean)
    return parts[parts.length - 1] || 'Remote Quiz'
  } catch {
    return 'Remote Quiz'
  }
}

const handleLoadUrl = async (url: string) => {
  remoteUrlInput.value = url
  const config = await loadFromUrl(url)
  if (config) {
    applyLoadedQuiz({
      methodId: 'link',
      config,
      sourceLabel: extractUrlLabel(url),
      sourceUrl: url,
    })
  }
}

const checkAndLoadRemoteQuiz = async () => {
  // Check for ?test= query parameter (supports both /#/?test=... and /?test=...#/)
  let testUrl = route.query.test as string | undefined
  if (!testUrl) {
    const searchParams = new URLSearchParams(window.location.search)
    testUrl = searchParams.get('test') || undefined
  }

  if (typeof testUrl === 'string' && testUrl.trim() !== '') {
    activeMethodId.value = 'link'
    remoteUrlInput.value = testUrl
    await handleLoadUrl(testUrl)
  }
}

const dismissRemoteError = () => {
  remoteFetchError.value = ''
}

const aiPrompt = computed(() => {
  const baseLines = [
    'Generate a valid raw JSON quiz (do NOT wrap in markdown code fences). The JSON should have an optional "title" field (a short test name or subject, e.g., "Mathematics", "Science"), a "duration" field (test duration in minutes), and a "questions" array. Each question object should have:',
    '- "id": a unique number',
    '- "question": the question text (supports Markdown and LaTeX math with $..$ for inline and $$...$$ for display)',
    '- "options": an object with keys like "A", "B", "C", "D" and their text values. Use an empty object {} for subjective questions.',
    '- "answer": the correct option key (e.g., "B"), or an empty string "" for subjective questions.',
  ]

  if (includeVisualPrompt.value) {
    baseLines.push(
      '',
      'For visual questions (Venn diagrams, mirror/water images, paper folding, geometry, patterns):',
      '- Embed clean inline <svg> directly inside "question" and/or "options" strings (do NOT use external image URLs).',
      "- Always include viewBox, width, and height on <svg> (around 240x160 for questions, 120x120 for options), and use single quotes (') for all SVG attributes so the JSON stays valid without quote escaping.",
      '- Set explicit stroke, fill, and font-size attributes directly on SVG shapes/text (do not use <style> or <script> tags). Use dark strokes like #1e293b on shapes so diagrams stay clear.'
    )
  }

  const exampleJson = includeVisualPrompt.value
    ? `{
  "title": "Visual Reasoning & Venn Diagrams",
  "duration": 30,
  "questions": [
    {
      "id": 1,
      "question": "Which Venn diagram best represents **Doctors, Teachers, and Humans**?",
      "options": {
        "A": "<svg viewBox='0 0 120 90' width='120' height='90'><circle cx='60' cy='45' r='36' fill='none' stroke='#1e293b' stroke-width='2'/><circle cx='46' cy='48' r='14' fill='none' stroke='#2563eb' stroke-width='2'/><circle cx='74' cy='48' r='14' fill='none' stroke='#16a34a' stroke-width='2'/></svg>",
        "B": "<svg viewBox='0 0 120 90' width='120' height='90'><circle cx='35' cy='45' r='20' fill='none' stroke='#1e293b' stroke-width='2'/><circle cx='60' cy='45' r='20' fill='none' stroke='#2563eb' stroke-width='2'/><circle cx='85' cy='45' r='20' fill='none' stroke='#16a34a' stroke-width='2'/></svg>",
        "C": "<svg viewBox='0 0 120 90' width='120' height='90'><circle cx='60' cy='45' r='34' fill='none' stroke='#1e293b' stroke-width='2'/><circle cx='60' cy='45' r='22' fill='none' stroke='#2563eb' stroke-width='2'/><circle cx='60' cy='45' r='10' fill='none' stroke='#16a34a' stroke-width='2'/></svg>",
        "D": "<svg viewBox='0 0 120 90' width='120' height='90'><circle cx='28' cy='45' r='16' fill='none' stroke='#1e293b' stroke-width='2'/><circle cx='60' cy='45' r='16' fill='none' stroke='#2563eb' stroke-width='2'/><circle cx='92' cy='45' r='16' fill='none' stroke='#16a34a' stroke-width='2'/></svg>"
      },
      "answer": "A"
    }
  ]
}`
    : `{
  "title": "Basic Arithmetic",
  "duration": 60,
  "questions": [
    {
      "id": 1,
      "question": "What is $2+2$?",
      "options": { "A": "3", "B": "4", "C": "5", "D": "6" },
      "answer": "B"
    }
  ]
}`

  return `${baseLines.join('\n')}\n\nExample:\n${exampleJson}`
})

const startTest = () => {
  if (!quizData.value) return
  quizData.value.title = testName.value.trim() || undefined
  quizData.value.duration = duration.value
  initializeTest(quizData.value, enableNegativeMarking.value)
  router.push('/test')
}

const resumeTest = () => {
  showResumeDialog.value = false
  router.push('/test')
}

const discardAndRestart = async () => {
  discardTest()
  showResumeDialog.value = false
  await checkAndLoadRemoteQuiz()
}

const copyPrompt = async () => {
  await navigator.clipboard.writeText(aiPrompt.value)
  promptCopied.value = true
  setTimeout(() => { promptCopied.value = false }, 2000)
}
</script>

<template>
  <div class="min-h-screen bg-background">
    <PageHeader />
    <div class="container max-w-3xl mx-auto py-8 px-4">
      <!-- Title -->
      <div class="text-center mb-8">
        <h1 class="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
          CBT Quiz Arena
        </h1>
        <p class="mt-2 text-muted-foreground">
          Upload a JSON file, load from a link, or paste quiz JSON directly to begin.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span class="text-xs sm:text-sm text-muted-foreground">
            Just exploring?
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="gap-1.5"
            :disabled="isDemoLoading"
            @click="handleLoadDemoQuiz"
          >
            <Loader2
              v-if="isDemoLoading"
              class="h-3.5 w-3.5 animate-spin"
            />
            <Sparkles
              v-else
              class="h-3.5 w-3.5 text-amber-500"
            />
            {{ isDemoLoading ? 'Loading Demo Quiz...' : 'Load Demo Quiz' }}
          </Button>
        </div>
        <p
          v-if="demoFetchError && !isDemoLoading"
          class="mt-2 text-xs text-red-600 dark:text-red-400 flex items-center justify-center gap-1"
        >
          <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
          <span>{{ demoFetchError }}</span>
        </p>
      </div>

      <!-- Import Quiz Card with Extensible Input Method Tabs -->
      <Card class="mb-6">
        <CardHeader class="pb-4">
          <CardTitle class="flex items-center gap-2">
            <FileInput class="h-5 w-5" />
            Import Quiz
          </CardTitle>
          <CardDescription>
            {{ activeMethod.description }}
          </CardDescription>

          <!-- Method Selector -->
          <div
            class="flex flex-wrap gap-1.5 rounded-lg bg-muted p-1 mt-3"
            role="tablist"
            aria-label="Quiz input methods"
          >
            <button
              v-for="method in QUIZ_INPUT_METHODS"
              :key="method.id"
              type="button"
              role="tab"
              :aria-selected="activeMethodId === method.id"
              class="flex-1 min-w-[105px] flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition-all"
              :class="activeMethodId === method.id
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'"
              @click="activeMethodId = method.id"
            >
              <component
                :is="method.icon"
                class="h-4 w-4 shrink-0"
              />
              <span class="truncate">{{ method.label }}</span>
            </button>
          </div>
        </CardHeader>

        <CardContent class="space-y-4">
          <KeepAlive>
            <component
              :is="activeMethod.component"
              v-bind="activeMethodProps"
              @loaded="applyLoadedQuiz"
              @clear-if-active="handleClearIfActive"
              @update:url="(val: string) => { remoteUrlInput = val }"
              @load-url="handleLoadUrl"
              @dismiss-error="dismissRemoteError"
            />
          </KeepAlive>

          <!-- Loaded Quiz Summary Banner -->
          <div
            v-if="quizData"
            class="flex items-start justify-between gap-2 p-3 bg-green-50 border border-green-200 dark:bg-green-950/30 dark:border-green-800 rounded-lg"
          >
            <div class="min-w-0">
              <p class="text-sm text-green-800 dark:text-green-300 font-medium">
                ✓ Loaded "{{ sourceLabel }}" — {{ quizData.questions.length }} questions
              </p>
              <p
                v-if="loadedRemoteUrl"
                class="text-xs text-green-700/80 dark:text-green-400/80 break-all mt-0.5"
              >
                Source: {{ loadedRemoteUrl }}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              class="h-6 w-6 shrink-0 rounded-full text-green-700 hover:bg-green-100 dark:text-green-300 dark:hover:bg-green-900/50"
              aria-label="Clear loaded quiz"
              @click="clearLoadedQuiz"
            >
              <X class="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <!-- Configuration Card -->
      <Card
        class="mb-6"
        :class="!quizData ? 'opacity-50 pointer-events-none' : ''"
      >
        <CardHeader>
          <CardTitle>Test Configuration</CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <div>
            <Label
              for="test-name"
              class="mb-2 block"
            >Test Name (optional)</Label>
            <Input
              id="test-name"
              v-model="testName"
              type="text"
              maxlength="100"
              placeholder="e.g. Mathematics Mock Test"
            />
          </div>

          <div class="grid sm:grid-cols-2 gap-4">
            <div>
              <Label
                for="duration"
                class="mb-2 block"
              >Duration (minutes)</Label>
              <Input
                id="duration"
                v-model.number="duration"
                type="number"
                min="1"
                max="300"
                placeholder="60"
              />
            </div>
            <div class="flex items-end">
              <label class="flex items-center gap-2 cursor-pointer select-none">
                <input
                  v-model="enableNegativeMarking"
                  type="checkbox"
                  class="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                >
                <span class="text-sm">Enable Negative Marking (-0.25)</span>
              </label>
            </div>
          </div>

          <Button
            class="w-full bg-blue-600 hover:bg-blue-700 text-white gap-2 mt-4"
            :disabled="!quizData"
            @click="startTest"
          >
            <Play class="h-4 w-4" />
            Start Test
          </Button>
        </CardContent>
      </Card>

      <!-- AI Prompt Card -->
      <Card>
        <CardHeader>
          <CardTitle>AI Prompt Generator</CardTitle>
          <CardDescription>
            Copy this prompt, generate a quiz with ChatGPT, Gemini, or any LLM, and paste the output directly in the <strong>Paste JSON</strong> tab.
          </CardDescription>
          <label class="flex items-center gap-2 pt-2 cursor-pointer select-none">
            <input
              v-model="includeVisualPrompt"
              type="checkbox"
              class="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            >
            <span class="text-xs sm:text-sm text-foreground">
              Include visual / SVG diagram instructions (Venn diagrams, mirror images, paper folding)
            </span>
          </label>
        </CardHeader>
        <CardContent>
          <div class="relative">
            <pre class="text-xs bg-muted p-4 rounded-lg overflow-x-auto whitespace-pre-wrap leading-relaxed">{{ aiPrompt }}</pre>
            <Button
              variant="outline"
              size="sm"
              class="absolute top-2 right-2 gap-1.5"
              @click="copyPrompt"
            >
              <Check
                v-if="promptCopied"
                class="h-3.5 w-3.5 text-green-600"
              />
              <Copy
                v-else
                class="h-3.5 w-3.5"
              />
              {{ promptCopied ? 'Copied!' : 'Copy' }}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Resume Session Dialog -->
    <Dialog
      :open="showResumeDialog"
      @update:open="(val: boolean) => { if (!val) showResumeDialog = false }"
    >
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2">
            <AlertTriangle class="h-5 w-5 text-amber-500" />
            In-Progress Session Detected
          </DialogTitle>
          <DialogDescription>
            You have an unfinished test session.
          </DialogDescription>
        </DialogHeader>
        <div class="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
          <Clock class="h-4 w-4 text-amber-600" />
          <span class="text-amber-800">Time remaining: <strong>{{ resumeTimeFormatted }}</strong></span>
        </div>
        <DialogFooter class="gap-2 sm:gap-0">
          <Button
            variant="outline"
            class="gap-1.5"
            @click="discardAndRestart"
          >
            <Trash2 class="h-4 w-4" />
            Discard &amp; Start New
          </Button>
          <Button
            class="bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
            @click="resumeTest"
          >
            <Play class="h-4 w-4" />
            Resume Test
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
