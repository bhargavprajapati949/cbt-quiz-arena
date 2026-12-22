<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { useRemoteQuiz, normalizeQuizUrl } from '@/composables/useRemoteQuiz'
import type { QuizConfig } from '@/types'
import { Button } from '@/components/ui/button'
import PageHeader from '@/components/layout/PageHeader.vue'
import RecentAttempts from '@/components/home/RecentAttempts.vue'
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
import {
  Play,
  Trash2,
  AlertTriangle,
  Clock,
  Copy,
  Check,
  X,
  FileInput,
  Sparkles,
  Loader2,
  Download,
  ChevronDown,
  ExternalLink,
  SlidersHorizontal,
  BookOpen,
  BarChart3,
  MessageSquare,
} from 'lucide-vue-next'

const DEMO_QUIZ_URL =
  'https://raw.githubusercontent.com/bhargavprajapati949/cbt-quiz-arena/refs/heads/main/quiz.json'

const AI_QUICK_LINKS = [
  { label: 'ChatGPT', href: 'https://chatgpt.com' },
  { label: 'Gemini', href: 'https://gemini.google.com' },
  { label: 'Claude', href: 'https://claude.ai' },
]

const FAQ_ITEMS = [
  {
    q: 'Do I need an account or server to use CBT Quiz Arena?',
    a: 'No. Everything runs 100% locally in your browser with zero sign-up. Your quiz data, answers, and scores never leave your device.',
  },
  {
    q: 'How do I create a quiz with ChatGPT, Gemini, or Claude?',
    a: 'Ask the AI for any topic, language, question count, or difficulty, then append our universal format prompt below your message. Paste the returned JSON into the "Paste JSON" tab.',
  },
  {
    q: 'Can I include math equations, different languages, or diagrams?',
    a: 'Yes. Questions and options support any language (English, Gujarati, Hindi, and more), Markdown, math equations ($...$ and $$...$$), and inline diagrams for Venn diagrams, geometry, and visual reasoning.',
  },
  {
    q: 'How do I share a quiz with friends or students?',
    a: 'The easiest way is to send them the .json file or copy-paste the quiz text — they can just use "Upload File" or "Paste JSON" to start right away. If you prefer a direct clickable link, upload the JSON to a simple hosting site like JSONBin or npoint (or GitHub) and paste that URL in the "From Link" tab to get a shareable test link.',
  },
  {
    q: 'Can I use this offline or review results later?',
    a: 'Yes. You can install CBT Quiz Arena on your phone or computer straight from your browser to practice offline, and export results as an interactive offline HTML file, a print-ready PDF, or a text summary for AI feedback.',
  },
]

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
const enableNegativeMarking = ref<boolean>(true)

// Collapsible Advanced Settings (all default to authentic GSSSB/existing behavior)
const showAdvancedSettings = ref<boolean>(false)
const allowOtherOption = ref<boolean>(true)
const enableKeyboardShortcuts = ref<boolean>(false)
const shuffleQuestions = ref<boolean>(false)
const shuffleOptions = ref<boolean>(false)

const customizedAdvancedCount = computed(() => {
  let count = 0
  if (!allowOtherOption.value) count++
  if (enableKeyboardShortcuts.value) count++
  if (shuffleQuestions.value) count++
  if (shuffleOptions.value) count++
  return count
})

const configSectionRef = ref<HTMLElement | null>(null)
const highlightConfig = ref<boolean>(false)

const showResumeDialog = ref<boolean>(false)
const promptCopied = ref<boolean>(false)
const promptCopyError = ref<string>('')
const isDemoDownloading = ref<boolean>(false)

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

const scrollToConfig = async () => {
  await nextTick()
  if (configSectionRef.value) {
    configSectionRef.value.scrollIntoView({ behavior: 'smooth', block: 'center' })
    highlightConfig.value = true
    setTimeout(() => {
      highlightConfig.value = false
    }, 1600)
  }
}

onMounted(async () => {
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

  // Only auto-scroll on explicit file/link/demo loads (not mid-typing in Paste JSON).
  if (payload.methodId !== 'json') {
    scrollToConfig()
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
    scrollToConfig()
  }
}

const handleDownloadDemoQuiz = async () => {
  if (isDemoDownloading.value) return
  isDemoDownloading.value = true
  demoFetchError.value = ''
  try {
    const response = await fetch(DEMO_QUIZ_URL, { cache: 'no-cache' })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const jsonText = await response.text()
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    try {
      const link = document.createElement('a')
      link.href = url
      link.download = 'demo-quiz.json'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    demoFetchError.value = 'Failed to download demo quiz JSON. Please check your internet connection and try again.'
  } finally {
    isDemoDownloading.value = false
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
  const { normalized } = normalizeQuizUrl(url)
  remoteUrlInput.value = normalized
  const config = await loadFromUrl(normalized)
  if (config) {
    applyLoadedQuiz({
      methodId: 'link',
      config,
      sourceLabel: extractUrlLabel(normalized),
      sourceUrl: normalized,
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

// Universal output-format prompt meant to be appended after any user quiz request (any topic, language, or count)
const aiPrompt = `Return the quiz in valid raw JSON format ONLY (do NOT wrap in markdown code fences). Keep the quiz in the same language I requested above.

Schema:
- "title" (optional): short test name or subject
- "duration": test duration in minutes (number)
- "questions": array of question objects, each with:
  - "id": unique number (1, 2, 3...)
  - "topic" (optional): short topic tag for performance breakdown
  - "question": question text (supports Markdown, LaTeX math with $..$ / $$..$$, and inline <svg> on a new line using \\n\\n)
  - "options": object like {"A": "...", "B": "...", "C": "...", "D": "..."} (supports text, LaTeX, inline <svg>). Use {} for subjective questions.
  - "answer": correct option key (e.g. "B"), or "" for subjective questions
  - "explanation" (optional): brief explanation of the answer

For visual questions (Venn diagrams, mirror/water images, paper folding, geometry):
- Embed clean inline <svg> inside "question" and/or "options" (no external URLs, no <style>/<script>).
- Always include viewBox, width, and height (~240x160 for questions, ~120x120 for options).
- Use single quotes (') for all SVG attributes and explicit dark strokes (e.g. #1e293b).

Example:
{
  "title": "Geometry Basics",
  "duration": 30,
  "questions": [
    {
      "id": 1,
      "topic": "Right Triangles",
      "question": "Find the value of $x$ in the right triangle below:\\n\\n<svg viewBox='0 0 180 110' width='180' height='110'><polygon points='35,85 145,85 35,20' fill='none' stroke='#1e293b' stroke-width='2'/><text x='75' y='102' font-size='12' fill='#1e293b'>4 cm</text><text x='4' y='56' font-size='12' fill='#1e293b'>3 cm</text><text x='95' y='48' font-size='12' fill='#2563eb'>x</text></svg>",
      "options": {
        "A": "<svg viewBox='0 0 90 40' width='90' height='40'><rect x='4' y='4' width='82' height='32' rx='6' fill='none' stroke='#1e293b' stroke-width='1.5'/><text x='28' y='24' font-size='12' fill='#1e293b'>5 cm</text></svg>",
        "B": "6 cm",
        "C": "7 cm",
        "D": "12 cm"
      },
      "answer": "A",
      "explanation": "By Pythagoras theorem, $x = \\\\sqrt{3^2 + 4^2} = 5$ cm."
    }
  ]
}`

const startTest = () => {
  if (!quizData.value) return
  quizData.value.title = testName.value.trim() || undefined
  quizData.value.duration = duration.value
  initializeTest(quizData.value, enableNegativeMarking.value, {
    allowOtherOption: allowOtherOption.value,
    enableKeyboardShortcuts: enableKeyboardShortcuts.value,
    shuffleQuestions: shuffleQuestions.value,
    shuffleOptions: shuffleOptions.value,
  })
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
  promptCopyError.value = ''
  try {
    await navigator.clipboard.writeText(aiPrompt)
    promptCopied.value = true
    setTimeout(() => { promptCopied.value = false }, 2000)
  } catch {
    promptCopyError.value = 'Clipboard unavailable. Please select and copy the prompt manually.'
  }
}
</script>

<template>
  <div class="min-h-screen bg-background">
    <PageHeader />
    <div class="container max-w-3xl mx-auto py-8 px-4">
      <!-- Hero Section -->
      <div class="text-center mb-8">
        <div class="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 mb-3">
          <Sparkles class="h-3.5 w-3.5" />
          Free • 100% Private • Offline-Ready
        </div>
        <h1 class="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
          Practice Like a Real CBT Exam
        </h1>
        <p class="mt-2.5 text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          Turn any AI-generated quiz into a timed Computer Based Test — any subject, any language, with math equations, visual diagrams, and AI feedback exports. No login required.
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span class="text-xs sm:text-sm text-muted-foreground">
            Just exploring?
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="min-h-[40px] px-3.5 gap-1.5 dark:border-slate-600 dark:bg-slate-800/70 dark:hover:bg-slate-700/80"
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
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="min-h-[40px] px-3 gap-1.5 text-muted-foreground hover:text-foreground"
            :disabled="isDemoDownloading"
            @click="handleDownloadDemoQuiz"
          >
            <Loader2
              v-if="isDemoDownloading"
              class="h-3.5 w-3.5 animate-spin"
            />
            <Download
              v-else
              class="h-3.5 w-3.5"
            />
            {{ isDemoDownloading ? 'Downloading...' : 'Download Demo JSON' }}
          </Button>
        </div>
        <p
          v-if="demoFetchError && !isDemoLoading && !isDemoDownloading"
          class="mt-2 text-xs text-red-600 dark:text-red-400 flex items-center justify-center gap-1"
        >
          <AlertTriangle class="h-3.5 w-3.5 shrink-0" />
          <span>{{ demoFetchError }}</span>
        </p>
      </div>

      <!-- 3-Step How It Works Strip -->
      <section
        aria-label="How it works"
        class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6"
      >
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <MessageSquare class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              1. Generate with AI
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              Ask any AI for a quiz and append our format prompt below.
            </p>
          </div>
        </div>
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <BookOpen class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              2. Import &amp; Practice
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              Upload a file, open a link, or paste JSON straight into the simulator.
            </p>
          </div>
        </div>
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300">
            <BarChart3 class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              3. Review &amp; Improve
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              Save HTML/PDF or export a Markdown summary back to AI.
            </p>
          </div>
        </div>
      </section>

      <!-- Import Quiz Card with Extensible Input Method Tabs -->
      <Card class="mb-6">
        <CardHeader class="pb-4">
          <CardTitle
            as="h2"
            class="flex items-center gap-2 text-xl"
          >
            <FileInput class="h-5 w-5" />
            Import Quiz
          </CardTitle>
          <CardDescription>
            {{ activeMethod.description }}
          </CardDescription>

          <!-- Method Selector (single row on mobile too) -->
          <div
            class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 mt-3"
            role="tablist"
            aria-label="Quiz input methods"
          >
            <button
              v-for="method in QUIZ_INPUT_METHODS"
              :id="`tab-${method.id}`"
              :key="method.id"
              type="button"
              role="tab"
              :aria-selected="activeMethodId === method.id"
              :aria-controls="`panel-${method.id}`"
              class="min-h-[40px] flex items-center justify-center gap-1 sm:gap-1.5 rounded-md px-1 sm:px-3 py-2 text-[11px] sm:text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="activeMethodId === method.id
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'"
              @click="activeMethodId = method.id"
            >
              <component
                :is="method.icon"
                class="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0"
              />
              <span class="truncate">{{ method.label }}</span>
            </button>
          </div>
        </CardHeader>

        <CardContent class="space-y-4">
          <div
            :id="`panel-${activeMethodId}`"
            role="tabpanel"
            :aria-labelledby="`tab-${activeMethodId}`"
          >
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
          </div>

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

      <!-- Configuration Card (uses native fieldset disabled so keyboard Tab cannot enter locked fields) -->
      <div
        ref="configSectionRef"
        class="mb-6 rounded-lg transition-all duration-300"
        :class="highlightConfig ? 'ring-2 ring-blue-500/70 ring-offset-2 ring-offset-background' : ''"
      >
        <Card>
          <CardHeader>
            <CardTitle
              as="h2"
              class="text-xl"
            >
              Test Configuration
            </CardTitle>
            <CardDescription v-if="!quizData">
              Load a quiz above (or click <strong>Load Demo Quiz</strong>) to unlock settings and start your test.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset
              :disabled="!quizData"
              class="space-y-4 disabled:opacity-60"
            >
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
                <div class="flex items-end pb-1">
                  <label class="flex items-center gap-2.5 min-h-[40px] cursor-pointer select-none">
                    <input
                      id="enable-negative-marking"
                      v-model="enableNegativeMarking"
                      type="checkbox"
                      class="h-4 w-4 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-sm">Enable Negative Marking (-0.25)</span>
                  </label>
                </div>
              </div>

              <!-- Collapsible Advanced Settings -->
              <div class="rounded-lg border bg-muted/30">
                <button
                  type="button"
                  class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-muted/50 rounded-lg transition-colors"
                  :aria-expanded="showAdvancedSettings"
                  aria-controls="advanced-settings-panel"
                  @click="showAdvancedSettings = !showAdvancedSettings"
                >
                  <span class="flex items-center gap-2">
                    <SlidersHorizontal class="h-4 w-4 text-muted-foreground" />
                    <span>Advanced Settings</span>
                    <span
                      v-if="customizedAdvancedCount > 0"
                      class="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      {{ customizedAdvancedCount }} customized
                    </span>
                  </span>
                  <ChevronDown
                    class="h-4 w-4 text-muted-foreground transition-transform"
                    :class="showAdvancedSettings ? 'rotate-180' : ''"
                  />
                </button>

                <div
                  v-if="showAdvancedSettings"
                  id="advanced-settings-panel"
                  class="border-t px-3.5 py-3 grid sm:grid-cols-2 gap-2.5"
                >
                  <label class="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      v-model="allowOtherOption"
                      type="checkbox"
                      class="h-4 w-4 mt-0.5 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-xs sm:text-sm leading-snug">
                      Allow custom "Other" answer on MCQs
                      <span class="block text-xs text-muted-foreground">Default: Enabled</span>
                    </span>
                  </label>

                  <label class="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      v-model="enableKeyboardShortcuts"
                      type="checkbox"
                      class="h-4 w-4 mt-0.5 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-xs sm:text-sm leading-snug">
                      Enable keyboard shortcuts
                      <span class="block text-xs text-muted-foreground">Default: Off (matches real CBT)</span>
                    </span>
                  </label>

                  <label class="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      v-model="shuffleQuestions"
                      type="checkbox"
                      class="h-4 w-4 mt-0.5 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-xs sm:text-sm leading-snug">
                      Shuffle question order
                      <span class="block text-xs text-muted-foreground">Default: Off</span>
                    </span>
                  </label>

                  <label class="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      v-model="shuffleOptions"
                      type="checkbox"
                      class="h-4 w-4 mt-0.5 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-xs sm:text-sm leading-snug">
                      Shuffle MCQ options
                      <span class="block text-xs text-muted-foreground">Default: Off</span>
                    </span>
                  </label>
                </div>
              </div>

              <Button
                type="button"
                class="w-full min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 gap-2 mt-2"
                :disabled="!quizData"
                @click="startTest"
              >
                <Play class="h-4 w-4" />
                Start Test
              </Button>
            </fieldset>
          </CardContent>
        </Card>
      </div>

      <!-- Recent Attempts (hidden automatically when empty) -->
      <RecentAttempts />

      <!-- Universal AI Output Format Prompt Card -->
      <Card class="mb-6">
        <CardHeader>
          <CardTitle
            as="h2"
            class="text-xl"
          >
            AI Output Format Prompt
          </CardTitle>
          <CardDescription>
            Ask any AI for a quiz on <strong>any topic, language, count, or difficulty</strong>, then append this format prompt so the output works directly here.
          </CardDescription>
          <ol class="mt-2 space-y-1 text-xs text-muted-foreground list-decimal list-inside">
            <li>Ask your AI (e.g., <em>"Create 20 medium Gujarat History MCQs in Gujarati"</em>).</li>
            <li>Paste the copied format prompt below your message and send.</li>
            <li>Copy the AI's raw JSON response into the <strong>Paste JSON</strong> tab above.</li>
          </ol>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="rounded-lg border bg-muted/60 overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b bg-muted/80">
              <span class="text-xs font-medium text-muted-foreground">
                Universal Format Template
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="h-8 gap-1.5 bg-background"
                @click="copyPrompt"
              >
                <Check
                  v-if="promptCopied"
                  class="h-3.5 w-3.5 text-green-600 dark:text-green-400"
                />
                <Copy
                  v-else
                  class="h-3.5 w-3.5"
                />
                {{ promptCopied ? 'Copied!' : 'Copy Prompt' }}
              </Button>
            </div>
            <pre class="text-xs p-4 max-h-[480px] overflow-auto whitespace-pre-wrap leading-relaxed">{{ aiPrompt }}</pre>
          </div>

          <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Open in:</span>
            <a
              v-for="ai in AI_QUICK_LINKS"
              :key="ai.label"
              :href="ai.href"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent transition-colors"
            >
              {{ ai.label }}
              <ExternalLink class="h-3 w-3 text-muted-foreground" />
            </a>
          </div>

          <p
            v-if="promptCopyError"
            class="text-xs text-amber-700 dark:text-amber-300"
          >
            {{ promptCopyError }}
          </p>
        </CardContent>
      </Card>

      <!-- Compact FAQ Section -->
      <Card>
        <CardHeader>
          <CardTitle
            as="h2"
            class="text-xl"
          >
            Frequently Asked Questions
          </CardTitle>
        </CardHeader>
        <CardContent class="divide-y">
          <details
            v-for="item in FAQ_ITEMS"
            :key="item.q"
            class="group py-3 first:pt-0 last:pb-0"
          >
            <summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground hover:text-primary transition-colors">
              <span>{{ item.q }}</span>
              <ChevronDown class="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <p class="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
              {{ item.a }}
            </p>
          </details>
        </CardContent>
      </Card>
    </div>

    <!-- Resume Session Dialog -->
    <Dialog
      :open="showResumeDialog"
      @update:open="(val: boolean) => { if (!val) showResumeDialog = false }"
    >
      <DialogContent class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2">
            <AlertTriangle class="h-5 w-5 text-amber-500" />
            In-Progress Session Detected
          </DialogTitle>
          <DialogDescription>
            You have an unfinished test session.
          </DialogDescription>
        </DialogHeader>
        <div class="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 rounded-lg text-sm">
          <Clock class="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <span class="text-amber-800 dark:text-amber-200">Time remaining: <strong>{{ resumeTimeFormatted }}</strong></span>
        </div>
        <DialogFooter class="gap-2 pt-2">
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
