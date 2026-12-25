<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useTestSessionStore } from '@/stores/testSession'
import { createAttemptId, useQuizHistoryStore } from '@/stores/quizHistory'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { useRemoteQuiz, normalizeQuizUrl } from '@/composables/useRemoteQuiz'
import {
  DEFAULT_MARKS_PER_QUESTION,
  DEFAULT_NEGATIVE_MARKS,
  MAX_MARKS_PER_QUESTION,
  formatMark,
} from '@/lib/resultAnalytics'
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
  Info,
  Bookmark,
  PauseCircle,
  Timer,
  Send,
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
const historyStore = useQuizHistoryStore()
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
const marksPerQuestion = ref<number | string>(DEFAULT_MARKS_PER_QUESTION)
const negativeMarks = ref<number | string>(DEFAULT_NEGATIVE_MARKS)
const strictExamClock = ref<boolean>(false)

const parsedMarksPerQuestion = computed<number>(() =>
  typeof marksPerQuestion.value === 'number' && Number.isFinite(marksPerQuestion.value)
    ? marksPerQuestion.value
    : NaN
)

const marksPerQuestionError = computed<string>(() => {
  if (
    marksPerQuestion.value === '' ||
    Number.isNaN(parsedMarksPerQuestion.value) ||
    parsedMarksPerQuestion.value <= 0
  ) {
    return 'Enter a number greater than 0.'
  }
  if (parsedMarksPerQuestion.value > MAX_MARKS_PER_QUESTION) {
    return `Maximum is ${MAX_MARKS_PER_QUESTION} marks per question.`
  }
  return ''
})

const parsedNegativeMarks = computed<number>(() =>
  typeof negativeMarks.value === 'number' && Number.isFinite(negativeMarks.value)
    ? negativeMarks.value
    : NaN
)

const negativeMarksError = computed<string>(() => {
  if (!enableNegativeMarking.value) return ''
  if (
    negativeMarks.value === '' ||
    Number.isNaN(parsedNegativeMarks.value) ||
    parsedNegativeMarks.value <= 0
  ) {
    return 'Enter a positive number greater than 0 (e.g. 0.25 for -0.25).'
  }
  if (!marksPerQuestionError.value && parsedNegativeMarks.value > parsedMarksPerQuestion.value) {
    return `Cannot exceed marks per question (${formatMark(parsedMarksPerQuestion.value)}).`
  }
  return ''
})

const hasMarkingConfigError = computed<boolean>(() =>
  Boolean(marksPerQuestionError.value || negativeMarksError.value)
)

const applyQuizMarkingDefaults = (config: QuizConfig) => {
  const marks = config.marksPerQuestion ?? DEFAULT_MARKS_PER_QUESTION
  marksPerQuestion.value = marks
  if (config.negativeMarks !== undefined) {
    negativeMarks.value = config.negativeMarks
    enableNegativeMarking.value = true
  } else {
    negativeMarks.value = Math.min(DEFAULT_NEGATIVE_MARKS, marks)
    enableNegativeMarking.value = true
  }
}

// Collapsible Advanced Settings (all default to authentic GSSSB/existing behavior)
const showAdvancedSettings = ref<boolean>(false)
const allowOtherOption = ref<boolean>(true)
const enableKeyboardShortcuts = ref<boolean>(false)
const shuffleQuestions = ref<boolean>(false)
const shuffleOptions = ref<boolean>(false)

type SettingInfoKey =
  | 'strictExamClock'
  | 'allowOtherOption'
  | 'enableKeyboardShortcuts'
  | 'shuffleQuestions'
  | 'shuffleOptions'

type AdvancedSettingKey = Exclude<SettingInfoKey, 'strictExamClock'>

const STRICT_CLOCK_INFO = {
  label: 'Strict exam clock',
  shortHint: 'Off: pauses if closed and offers overtime at 00:00. On: keeps running & auto-submits.',
  description:
    'When off (default — Flexible Practice), closing the tab or choosing Resume Later pauses your timer, and at 00:00:00 you can choose to Submit Test or Continue in Overtime. When on (Real Exam Mode), the countdown keeps running even while closed and auto-submits at 00:00:00 with no overtime allowed.',
}

const ADVANCED_SETTING_INFO: Record<AdvancedSettingKey, { label: string; defaultHint: string; description: string }> = {
  allowOtherOption: {
    label: 'Allow custom "Other" answer on MCQs',
    defaultHint: 'Default: Enabled',
    description:
      'Adds an "Other (Write Answer)" choice to multiple-choice questions so you can type your own answer and grade it manually on the result page.',
  },
  enableKeyboardShortcuts: {
    label: 'Enable keyboard shortcuts',
    defaultHint: 'Default: Off (matches real CBT)',
    description:
      'Lets you use A–D / 1–4 to pick options, Enter for Save & Next, Left Arrow for Previous, M for Mark & Next, C to clear, and ? for Instructions. Kept off by default so exam practice matches real CBT portals.',
  },
  shuffleQuestions: {
    label: 'Shuffle question order',
    defaultHint: 'Default: Off',
    description:
      'Randomizes question order each time you start the test so retakes feel fresh and you do not memorize question positions.',
  },
  shuffleOptions: {
    label: 'Shuffle MCQ options',
    defaultHint: 'Default: Off',
    description:
      'Randomizes A/B/C/D options inside each multiple-choice question while automatically keeping the correct answer key matched.',
  },
}

const advancedSettingModel = (key: AdvancedSettingKey) => {
  switch (key) {
    case 'allowOtherOption':
      return allowOtherOption
    case 'enableKeyboardShortcuts':
      return enableKeyboardShortcuts
    case 'shuffleQuestions':
      return shuffleQuestions
    case 'shuffleOptions':
      return shuffleOptions
  }
}

const hoveredSettingInfoKey = ref<SettingInfoKey | null>(null)
const pinnedSettingInfoKey = ref<SettingInfoKey | null>(null)

const isSettingInfoVisible = (key: SettingInfoKey): boolean =>
  hoveredSettingInfoKey.value === key || pinnedSettingInfoKey.value === key

const handleSettingInfoEnter = (key: SettingInfoKey) => {
  hoveredSettingInfoKey.value = key
}

const handleSettingInfoLeave = (key: SettingInfoKey) => {
  if (hoveredSettingInfoKey.value === key) {
    hoveredSettingInfoKey.value = null
  }
}

const handleSettingInfoClick = (key: SettingInfoKey) => {
  pinnedSettingInfoKey.value = pinnedSettingInfoKey.value === key ? null : key
}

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

const resumeNowMs = ref<number>(Date.now())
const resumeSaveError = ref<string>('')
const isSavingResume = ref<boolean>(false)
let resumeTickInterval: number | null = null

const stopResumeTicker = () => {
  if (resumeTickInterval !== null) {
    clearInterval(resumeTickInterval)
    resumeTickInterval = null
  }
}

const isStrictSession = computed(() => Boolean(store.config.strictExamClock))

watch(showResumeDialog, (open) => {
  if (open) {
    resumeNowMs.value = Date.now()
    resumeSaveError.value = ''
    stopResumeTicker()
    if (isStrictSession.value && store.hasSeenInstructions && store.endsAt) {
      resumeTickInterval = window.setInterval(() => {
        resumeNowMs.value = Date.now()
      }, 1000)
    }
  } else {
    stopResumeTicker()
  }
})

onUnmounted(() => {
  stopResumeTicker()
})

const effectiveResumeRemainingSec = computed<number>(() => {
  if (!store.hasSeenInstructions || !isStrictSession.value || !store.endsAt) {
    return Math.max(0, store.timeRemainingSec)
  }
  return Math.max(0, Math.round((store.endsAt - resumeNowMs.value) / 1000))
})

const isResumeExpired = computed(
  () =>
    isStrictSession.value &&
    store.hasSeenInstructions &&
    Boolean(store.endsAt) &&
    effectiveResumeRemainingSec.value <= 0
)

const isResumeTimeUpUndecided = computed(
  () =>
    !isStrictSession.value &&
    store.hasSeenInstructions &&
    store.timeRemainingSec <= 0 &&
    !store.overtimeAccepted
)

const isResumeOvertime = computed(
  () =>
    !isStrictSession.value &&
    store.hasSeenInstructions &&
    Boolean(store.overtimeAccepted)
)

const formatClockSec = (total: number): string => {
  const safe = Math.max(0, Math.round(total))
  const hours = Math.floor(safe / 3600)
  const min = Math.floor((safe % 3600) / 60)
  const sec = safe % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

const resumeTimeFormatted = computed(() => formatClockSec(effectiveResumeRemainingSec.value))
const resumeOvertimeFormatted = computed(() => `+${formatClockSec(store.overtimeSec)}`)

const resumeDeadlineLabel = computed<string>(() => {
  if (!store.endsAt) return ''
  return new Date(store.endsAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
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
  applyQuizMarkingDefaults(payload.config)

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
    applyQuizMarkingDefaults(config)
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
  marksPerQuestion.value = DEFAULT_MARKS_PER_QUESTION
  negativeMarks.value = DEFAULT_NEGATIVE_MARKS
  enableNegativeMarking.value = true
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
- "marksPerQuestion" (optional): positive marks for each correct answer (number > 0, default 1)
- "negativeMarks" (optional): positive deduction magnitude for each incorrect MCQ (e.g. 0.25 means -0.25, 1 means -1). Must be > 0 and <= marksPerQuestion. Omit if there is no negative marking.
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
  if (!quizData.value || hasMarkingConfigError.value) return
  quizData.value.title = testName.value.trim() || undefined
  quizData.value.duration = duration.value
  const safeMarks = parsedMarksPerQuestion.value
  const safeNegative =
    Number.isFinite(parsedNegativeMarks.value) && parsedNegativeMarks.value > 0
      ? Math.min(parsedNegativeMarks.value, safeMarks)
      : Math.min(DEFAULT_NEGATIVE_MARKS, safeMarks)
  initializeTest(quizData.value, enableNegativeMarking.value, {
    marksPerQuestion: safeMarks,
    negativeMarks: safeNegative,
    allowOtherOption: allowOtherOption.value,
    enableKeyboardShortcuts: enableKeyboardShortcuts.value,
    shuffleQuestions: shuffleQuestions.value,
    shuffleOptions: shuffleOptions.value,
    strictExamClock: strictExamClock.value,
  })
  router.push('/test')
}

const resumeTest = () => {
  if (!isStrictSession.value && store.hasSeenInstructions) {
    // Discard stale wall-clock deadline so TestView restores exact remaining/overtime seconds.
    store.endsAt = undefined
    store.wasPausedOrResumed = true
  } else if (isStrictSession.value && store.endsAt) {
    store.timeRemainingSec = effectiveResumeRemainingSec.value
  }
  showResumeDialog.value = false
  router.push('/test')
}

const continueFromRecoveryOvertime = () => {
  store.timeRemainingSec = 0
  store.overtimeAccepted = true
  store.overtimeSec = Math.max(0, store.overtimeSec)
  store.endsAt = undefined
  showResumeDialog.value = false
  router.push('/test')
}

const submitExpiredSession = async () => {
  if (isSavingResume.value) return
  isSavingResume.value = true
  resumeSaveError.value = ''
  try {
    store.timeRemainingSec = 0
    store.overtimeSec = 0
    store.overtimeAccepted = false
    store.endsAt = undefined
    store.isCompleted = true
    if (!store.currentAttemptId) {
      store.currentAttemptId = createAttemptId()
    }
    await historyStore.saveOrUpdateAttempt({
      id: store.currentAttemptId,
      config: store.config,
      questions: store.questions,
      attempts: store.attempts,
      timeRemainingSec: 0,
      overtimeSec: 0,
      wasPausedOrResumed: store.wasPausedOrResumed,
    })
    showResumeDialog.value = false
    router.push('/result')
  } finally {
    isSavingResume.value = false
  }
}

const saveSessionForLater = async () => {
  if (isSavingResume.value) return
  isSavingResume.value = true
  resumeSaveError.value = ''
  try {
    const id = store.currentAttemptId || createAttemptId()
    const isPaused = !isStrictSession.value && store.hasSeenInstructions && (effectiveResumeRemainingSec.value > 0 || Boolean(store.overtimeAccepted))
    const saved = await historyStore.saveDraft({
      id,
      config: store.config,
      questions: store.questions,
      attempts: store.attempts,
      currentIndex: store.currentIndex,
      timeRemainingSec: effectiveResumeRemainingSec.value,
      overtimeSec: isStrictSession.value ? 0 : store.overtimeSec,
      overtimeAccepted: !isStrictSession.value && Boolean(store.overtimeAccepted),
      hasSeenInstructions: store.hasSeenInstructions,
      wasPausedOrResumed: store.wasPausedOrResumed || isPaused,
      endsAt: isStrictSession.value ? store.endsAt : undefined,
    })
    if (!saved.saved) {
      resumeSaveError.value = saved.error || 'Could not save this test for later.'
      return
    }
    discardTest()
    showResumeDialog.value = false
    await checkAndLoadRemoteQuiz()
  } finally {
    isSavingResume.value = false
  }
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
          <CardContent class="space-y-4">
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
                <div>
                  <Label
                    for="marks-per-question"
                    class="mb-2 block"
                  >Marks per Question</Label>
                  <Input
                    id="marks-per-question"
                    v-model.number="marksPerQuestion"
                    type="number"
                    step="any"
                    min="0.01"
                    :max="MAX_MARKS_PER_QUESTION"
                    placeholder="1"
                    :aria-invalid="Boolean(marksPerQuestionError)"
                    :aria-describedby="marksPerQuestionError ? 'marks-per-question-error' : undefined"
                    :class="marksPerQuestionError ? 'border-red-500 focus-visible:ring-red-500' : ''"
                  />
                  <p
                    v-if="marksPerQuestionError"
                    id="marks-per-question-error"
                    class="mt-1 text-xs text-red-600 dark:text-red-400"
                  >
                    {{ marksPerQuestionError }}
                  </p>
                </div>
              </div>

              <div class="rounded-lg border bg-muted/20 px-3.5 py-2.5">
                <div class="grid sm:grid-cols-[1fr_11rem] sm:items-start gap-3">
                  <label class="flex items-start gap-2.5 cursor-pointer select-none min-w-0 sm:pt-0.5">
                    <input
                      id="enable-negative-marking"
                      v-model="enableNegativeMarking"
                      type="checkbox"
                      class="h-4 w-4 mt-0.5 shrink-0 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                    >
                    <span class="text-sm font-medium leading-snug">
                      Enable Negative Marking
                      <span class="block text-xs font-normal text-muted-foreground mt-0.5">
                        Deduct marks for each incorrect MCQ answer.
                      </span>
                    </span>
                  </label>
                  <div class="min-w-0">
                    <Label
                      for="negative-marks"
                      class="mb-1.5 block text-xs text-muted-foreground transition-opacity"
                      :class="!enableNegativeMarking ? 'opacity-60' : ''"
                    >Negative Marks (deducted)</Label>
                    <Input
                      id="negative-marks"
                      v-model.number="negativeMarks"
                      type="number"
                      step="any"
                      min="0.01"
                      :max="!marksPerQuestionError ? parsedMarksPerQuestion : MAX_MARKS_PER_QUESTION"
                      :disabled="!enableNegativeMarking"
                      placeholder="0.25"
                      :aria-invalid="Boolean(negativeMarksError)"
                      :aria-describedby="negativeMarksError ? 'negative-marks-error' : undefined"
                      :class="negativeMarksError ? 'border-red-500 focus-visible:ring-red-500' : ''"
                    />
                    <p
                      v-if="negativeMarksError"
                      id="negative-marks-error"
                      class="mt-1 text-xs text-red-600 dark:text-red-400"
                    >
                      {{ negativeMarksError }}
                    </p>
                  </div>
                </div>
              </div>
            </fieldset>

            <!-- Strict exam clock (primary toggle kept outside locked fieldset so tooltip always works) -->
            <div class="rounded-lg border bg-muted/20 px-3.5 py-2.5 space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <label
                  class="flex items-start gap-2.5 select-none min-w-0 flex-1"
                  :class="quizData ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'"
                >
                  <input
                    id="strict-exam-clock"
                    v-model="strictExamClock"
                    type="checkbox"
                    :disabled="!quizData"
                    class="h-4 w-4 mt-0.5 shrink-0 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                  >
                  <span class="text-sm font-medium leading-snug">
                    {{ STRICT_CLOCK_INFO.label }}
                    <span class="block text-xs font-normal text-muted-foreground mt-0.5">
                      {{ STRICT_CLOCK_INFO.shortHint }}
                    </span>
                  </span>
                </label>

                <button
                  type="button"
                  class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :class="pinnedSettingInfoKey === 'strictExamClock' ? 'bg-muted text-foreground' : ''"
                  :aria-label="STRICT_CLOCK_INFO.description"
                  :aria-expanded="isSettingInfoVisible('strictExamClock')"
                  @mouseenter="handleSettingInfoEnter('strictExamClock')"
                  @mouseleave="handleSettingInfoLeave('strictExamClock')"
                  @focus="handleSettingInfoEnter('strictExamClock')"
                  @blur="handleSettingInfoLeave('strictExamClock')"
                  @click.stop.prevent="handleSettingInfoClick('strictExamClock')"
                >
                  <Info class="h-3.5 w-3.5" />
                </button>
              </div>

              <p
                v-if="isSettingInfoVisible('strictExamClock')"
                role="tooltip"
                class="rounded-md border bg-background px-2.5 py-2 text-xs text-muted-foreground leading-relaxed"
              >
                {{ STRICT_CLOCK_INFO.description }}
              </p>
            </div>

            <!-- Collapsible Advanced Settings (kept outside locked fieldset so info tooltips always work) -->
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
                class="border-t px-3.5 py-3 grid sm:grid-cols-2 gap-3"
              >
                <div
                  v-for="(info, key) in ADVANCED_SETTING_INFO"
                  :key="key"
                  class="space-y-1.5"
                >
                  <div class="flex items-start justify-between gap-2">
                    <label
                      class="flex items-start gap-2.5 select-none min-w-0 flex-1"
                      :class="quizData ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'"
                    >
                      <input
                        v-model="advancedSettingModel(key).value"
                        type="checkbox"
                        :disabled="!quizData"
                        class="h-4 w-4 mt-0.5 shrink-0 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary"
                      >
                      <span class="text-xs sm:text-sm leading-snug">
                        {{ info.label }}
                        <span class="block text-xs text-muted-foreground">{{ info.defaultHint }}</span>
                      </span>
                    </label>

                    <button
                      type="button"
                      class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      :class="pinnedSettingInfoKey === key ? 'bg-muted text-foreground' : ''"
                      :aria-label="info.description"
                      :aria-expanded="isSettingInfoVisible(key)"
                      @mouseenter="handleSettingInfoEnter(key)"
                      @mouseleave="handleSettingInfoLeave(key)"
                      @focus="handleSettingInfoEnter(key)"
                      @blur="handleSettingInfoLeave(key)"
                      @click.stop.prevent="handleSettingInfoClick(key)"
                    >
                      <Info class="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p
                    v-if="isSettingInfoVisible(key)"
                    role="tooltip"
                    class="rounded-md border bg-background px-2.5 py-2 text-xs text-muted-foreground leading-relaxed"
                  >
                    {{ info.description }}
                  </p>
                </div>
              </div>
            </div>

            <Button
              type="button"
              class="w-full min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 gap-2 mt-2"
              :disabled="!quizData || hasMarkingConfigError"
              @click="startTest"
            >
              <Play class="h-4 w-4" />
              Start Test
            </Button>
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

    <!-- Resume / Recovery Session Dialog (explicit choice required so active/Time-Up sessions are never silently overwritten) -->
    <Dialog
      :open="showResumeDialog"
      @update:open="() => {}"
    >
      <DialogContent
        hide-close-button
        class="sm:max-w-md max-w-[calc(100vw-2rem)] rounded-lg"
        @escape-key-down.prevent
        @pointer-down-outside.prevent
        @interact-outside.prevent
      >
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2">
            <AlertTriangle
              class="h-5 w-5 shrink-0"
              :class="isResumeExpired ? 'text-red-500' : (isResumeTimeUpUndecided || isResumeOvertime) ? 'text-orange-500' : 'text-amber-500'"
            />
            <template v-if="isResumeExpired">
              Test Time Expired
            </template>
            <template v-else-if="isResumeTimeUpUndecided">
              Time Limit Reached
            </template>
            <template v-else>
              In-Progress Session Detected
            </template>
          </DialogTitle>
          <DialogDescription>
            <template v-if="isResumeExpired">
              The timer for <strong>{{ store.config.title || 'Quiz' }}</strong> ended while you were away. Submit now to see your result, or discard it.
            </template>
            <template v-else-if="isResumeTimeUpUndecided">
              Your configured <strong>{{ store.config.duration }} minute</strong> limit for <strong>{{ store.config.title || 'Quiz' }}</strong> was reached. Submit now or continue in overtime.
            </template>
            <template v-else>
              You have an unfinished session for <strong>{{ store.config.title || 'Quiz' }}</strong>. Choose <strong>Resume Later</strong> to save it in Recent Attempts.
            </template>
          </DialogDescription>
        </DialogHeader>

        <div
          class="flex items-start gap-2.5 p-3 border rounded-lg text-sm min-w-0"
          :class="isResumeExpired
            ? 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/30 dark:border-red-800 dark:text-red-200'
            : (isResumeTimeUpUndecided || isResumeOvertime)
              ? 'bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-950/30 dark:border-orange-800 dark:text-orange-200'
              : !isStrictSession
                ? 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-200'
                : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200'"
        >
          <Timer
            v-if="isResumeOvertime || isResumeTimeUpUndecided"
            class="h-4 w-4 shrink-0 mt-0.5"
          />
          <PauseCircle
            v-else-if="!isStrictSession && store.hasSeenInstructions"
            class="h-4 w-4 shrink-0 mt-0.5"
          />
          <Clock
            v-else
            class="h-4 w-4 shrink-0 mt-0.5"
          />
          <div class="space-y-0.5">
            <p v-if="isResumeExpired">
              Your strict exam clock expired at <strong>{{ resumeDeadlineLabel }}</strong>.
            </p>
            <p v-else-if="isResumeTimeUpUndecided">
              Answered: <strong>{{ store.sessionStats.answered }} / {{ store.questions.length }}</strong> questions.
            </p>
            <p v-else-if="isResumeOvertime">
              Overtime: <strong class="font-mono">{{ resumeOvertimeFormatted }}</strong>
            </p>
            <p v-else>
              Time remaining: <strong class="font-mono">{{ resumeTimeFormatted }}</strong>
            </p>
            <p class="text-xs opacity-90">
              <template v-if="!store.hasSeenInstructions">
                Instructions not started yet — full duration available.
              </template>
              <template v-else-if="isResumeTimeUpUndecided">
                Overtime starts from 00:00 if you choose to continue.
              </template>
              <template v-else-if="isResumeOvertime">
                Overtime paused when tab closed.
              </template>
              <template v-else-if="!isStrictSession">
                Timer paused when tab closed.
              </template>
              <template v-else-if="!isResumeExpired && resumeDeadlineLabel">
                Timer keeps running until {{ resumeDeadlineLabel }} (strict exam clock).
              </template>
            </p>
          </div>
        </div>

        <p
          v-if="resumeSaveError"
          class="text-xs text-red-600 dark:text-red-400"
        >
          {{ resumeSaveError }}
        </p>

        <DialogFooter
          class="pt-2"
          :class="isResumeExpired ? 'flex-col-reverse sm:flex-row gap-2' : 'flex-col sm:flex-col gap-2 sm:gap-x-0'"
        >
          <template v-if="isResumeExpired">
            <Button
              type="button"
              variant="outline"
              class="w-full sm:w-auto gap-1.5"
              :disabled="isSavingResume"
              @click="discardAndRestart"
            >
              <Trash2 class="h-4 w-4" />
              Discard
            </Button>
            <Button
              type="button"
              class="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
              :disabled="isSavingResume"
              @click="submitExpiredSession"
            >
              <BarChart3 class="h-4 w-4" />
              Submit &amp; View Result
            </Button>
          </template>

          <template v-else-if="isResumeTimeUpUndecided">
            <Button
              type="button"
              class="w-full bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
              :disabled="isSavingResume"
              @click="submitExpiredSession"
            >
              <Send class="h-4 w-4 shrink-0" />
              Submit &amp; View Result
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="continueFromRecoveryOvertime"
            >
              <Timer class="h-4 w-4 shrink-0" />
              Continue in Overtime
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="saveSessionForLater"
            >
              <Bookmark class="h-4 w-4 shrink-0" />
              Save for Later
            </Button>
            <Button
              type="button"
              variant="ghost"
              class="w-full gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              :disabled="isSavingResume"
              @click="discardAndRestart"
            >
              <Trash2 class="h-4 w-4 shrink-0" />
              Discard &amp; Start New
            </Button>
          </template>

          <template v-else>
            <Button
              type="button"
              class="w-full bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
              :disabled="isSavingResume"
              @click="resumeTest"
            >
              <Play class="h-4 w-4 shrink-0" />
              {{ isResumeOvertime ? 'Resume in Overtime' : 'Resume Test' }}
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="saveSessionForLater"
            >
              <Bookmark class="h-4 w-4 shrink-0" />
              Resume Later
            </Button>
            <Button
              type="button"
              variant="ghost"
              class="w-full gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              :disabled="isSavingResume"
              @click="discardAndRestart"
            >
              <Trash2 class="h-4 w-4 shrink-0" />
              Discard &amp; Start New
            </Button>
          </template>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
