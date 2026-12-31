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
import { useI18n } from '@/i18n'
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
  RefreshCw,
} from 'lucide-vue-next'

const DEMO_QUIZ_URL =
  'https://raw.githubusercontent.com/bhargavprajapati949/cbt-quiz-arena/refs/heads/main/quiz.json'

const AI_QUICK_LINKS = [
  { label: 'ChatGPT', href: 'https://chatgpt.com' },
  { label: 'Gemini', href: 'https://gemini.google.com' },
  { label: 'Claude', href: 'https://claude.ai' },
]

const { m, tf, pluralUnit, formatTime } = useI18n()

const FAQ_ITEMS = computed(() => [
  { q: m.value.home.faq.q1, a: m.value.home.faq.a1 },
  { q: m.value.home.faq.q2, a: m.value.home.faq.a2 },
  { q: m.value.home.faq.q3, a: m.value.home.faq.a3 },
  { q: m.value.home.faq.q4, a: m.value.home.faq.a4 },
  { q: m.value.home.faq.q5, a: m.value.home.faq.a5 },
])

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
const loadedRemoteFetchedAt = ref<number | null>(null)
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
    return m.value.home.config.marksErrorZero
  }
  if (parsedMarksPerQuestion.value > MAX_MARKS_PER_QUESTION) {
    return tf(m.value.home.config.marksErrorMax, { max: MAX_MARKS_PER_QUESTION })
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
    return m.value.home.config.negativeErrorZero
  }
  if (!marksPerQuestionError.value && parsedNegativeMarks.value > parsedMarksPerQuestion.value) {
    return tf(m.value.home.config.negativeErrorMax, { max: formatMark(parsedMarksPerQuestion.value) })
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

const STRICT_CLOCK_INFO = computed(() => ({
  label: m.value.home.config.strictClockLabel,
  shortHint: m.value.home.config.strictClockShortHint,
  description: m.value.home.config.strictClockDesc,
}))

const ADVANCED_SETTING_INFO = computed<Record<AdvancedSettingKey, { label: string; defaultHint: string; description: string }>>(() => ({
  allowOtherOption: {
    label: m.value.home.config.advAllowOtherLabel,
    defaultHint: m.value.home.config.advAllowOtherHint,
    description: m.value.home.config.advAllowOtherDesc,
  },
  enableKeyboardShortcuts: {
    label: m.value.home.config.advShortcutsLabel,
    defaultHint: m.value.home.config.advShortcutsHint,
    description: m.value.home.config.advShortcutsDesc,
  },
  shuffleQuestions: {
    label: m.value.home.config.advShuffleQLabel,
    defaultHint: m.value.home.config.advShuffleQHint,
    description: m.value.home.config.advShuffleQDesc,
  },
  shuffleOptions: {
    label: m.value.home.config.advShuffleOptLabel,
    defaultHint: m.value.home.config.advShuffleOptHint,
    description: m.value.home.config.advShuffleOptDesc,
  },
}))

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
        loadedUrl: loadedRemoteUrl.value,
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

const isResumePaused = computed(
  () => !isStrictSession.value && store.hasSeenInstructions && Boolean(store.isPaused)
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
  return formatTime(store.endsAt)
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
  if (payload.methodId === 'json') {
    sourceLabel.value = ''
  } else {
    sourceLabel.value = payload.sourceLabel
  }
  loadedRemoteUrl.value = payload.sourceUrl ?? ''
  if (payload.methodId !== 'link') {
    loadedRemoteFetchedAt.value = null
  }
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
    sourceLabel.value = ''
    loadedRemoteUrl.value = ''
    loadedRemoteFetchedAt.value = null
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
    demoFetchError.value = m.value.home.demoDownloadError
  } finally {
    isDemoDownloading.value = false
  }
}

const clearLoadedQuiz = () => {
  quizData.value = null
  activeSourceMethod.value = null
  sourceLabel.value = ''
  loadedRemoteUrl.value = ''
  loadedRemoteFetchedAt.value = null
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

const handleLoadUrl = async (url: string, forceFresh = false) => {
  const { normalized } = normalizeQuizUrl(url)
  remoteUrlInput.value = normalized
  const shouldForceFresh =
    forceFresh || (loadedRemoteUrl.value !== '' && normalized === loadedRemoteUrl.value)
  const config = await loadFromUrl(normalized, { forceFresh: shouldForceFresh })
  if (config) {
    loadedRemoteFetchedAt.value = Date.now()
    applyLoadedQuiz({
      methodId: 'link',
      config,
      sourceLabel: extractUrlLabel(normalized),
      sourceUrl: normalized,
    })
  }
}

const handleRefreshLoadedRemote = async () => {
  if (!loadedRemoteUrl.value || isRemoteLoading.value) return
  await handleLoadUrl(loadedRemoteUrl.value, true)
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
    if (store.isPaused && typeof store.pausedAt === 'number') {
      store.totalPausedSec =
        (store.totalPausedSec ?? 0) + Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000))
    }
    store.isPaused = false
    store.pausedAt = undefined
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
  store.isPaused = false
  store.pausedAt = undefined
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
    if (store.isPaused && typeof store.pausedAt === 'number') {
      store.totalPausedSec =
        (store.totalPausedSec ?? 0) + Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000))
    }
    store.isPaused = false
    store.pausedAt = undefined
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
      pauseCount: store.pauseCount,
      totalPausedSec: store.totalPausedSec,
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
    const pauseDelta =
      store.isPaused && typeof store.pausedAt === 'number'
        ? Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000))
        : 0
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
      pauseCount: store.pauseCount,
      totalPausedSec: (store.totalPausedSec ?? 0) + pauseDelta,
      endsAt: isStrictSession.value ? store.endsAt : undefined,
    })
    if (!saved.saved) {
      resumeSaveError.value = saved.error || m.value.home.recovery.saveDraftFailed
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
    promptCopyError.value = m.value.home.aiPrompt.copyError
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
          {{ m.home.badge }}
        </div>
        <h1 class="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
          {{ m.home.heroTitle }}
        </h1>
        <p class="mt-2.5 text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          {{ m.home.heroSubtitle }}
        </p>
        <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span class="text-xs sm:text-sm text-muted-foreground">
            {{ m.home.justExploring }}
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
            {{ isDemoLoading ? m.home.loadingDemoQuiz : m.home.loadDemoQuiz }}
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
            {{ isDemoDownloading ? m.home.downloading : m.home.downloadDemoJson }}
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
        :aria-label="m.home.howItWorksAria"
        class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6"
      >
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <MessageSquare class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              {{ m.home.step1Title }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              {{ m.home.step1Desc }}
            </p>
          </div>
        </div>
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <BookOpen class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              {{ m.home.step2Title }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              {{ m.home.step2Desc }}
            </p>
          </div>
        </div>
        <div class="flex items-start gap-2.5 rounded-lg border bg-card p-3.5">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-300">
            <BarChart3 class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-semibold text-foreground">
              {{ m.home.step3Title }}
            </p>
            <p class="text-xs text-muted-foreground mt-0.5 leading-snug">
              {{ m.home.step3Desc }}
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
            {{ m.home.importQuizTitle }}
          </CardTitle>
          <CardDescription>
            {{ m.home.methods[activeMethod.descKey] }}
          </CardDescription>

          <!-- Method Selector (single row on mobile too) -->
          <div
            class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 mt-3"
            role="tablist"
            :aria-label="m.home.importTabsAria"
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
              <span class="truncate">{{ m.home.methods[method.labelKey] }}</span>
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
                ✓ {{ tf(m.home.loadedBanner, {
                  label: sourceLabel || (activeSourceMethod === 'json' ? m.home.sourcePastedJson : activeSourceMethod === 'link' ? m.home.sourceRemoteQuiz : m.home.sourceDemoQuiz),
                  count: quizData.questions.length,
                  unit: pluralUnit(quizData.questions.length, m.common.questionOne, m.common.questionMany),
                }) }}
              </p>
              <p
                v-if="loadedRemoteUrl"
                class="text-xs text-green-700/80 dark:text-green-400/80 break-all mt-0.5"
              >
                {{ tf(m.home.sourcePrefix, { url: loadedRemoteUrl }) }}
              </p>
              <p
                v-if="loadedRemoteUrl && loadedRemoteFetchedAt !== null"
                class="text-[11px] text-green-700/75 dark:text-green-400/75 mt-0.5"
              >
                {{ tf(m.home.fetchedAt, { time: formatTime(loadedRemoteFetchedAt) }) }}
              </p>
              <p
                v-if="loadedRemoteUrl && activeMethodId !== 'link' && remoteFetchError && !isRemoteLoading"
                class="text-xs text-red-600 dark:text-red-400 flex items-start gap-1 mt-1"
              >
                <AlertTriangle class="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{{ remoteFetchError }}</span>
              </p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <Button
                v-if="loadedRemoteUrl"
                type="button"
                variant="ghost"
                size="icon"
                class="h-6 w-6 rounded-full text-green-700 hover:bg-green-100 dark:text-green-300 dark:hover:bg-green-900/50"
                :disabled="isRemoteLoading"
                :aria-label="m.home.refreshLoadedQuiz"
                :title="m.home.refreshLoadedQuiz"
                @click="handleRefreshLoadedRemote"
              >
                <RefreshCw
                  class="h-3.5 w-3.5"
                  :class="isRemoteLoading ? 'animate-spin' : ''"
                />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                class="h-6 w-6 rounded-full text-green-700 hover:bg-green-100 dark:text-green-300 dark:hover:bg-green-900/50"
                :aria-label="m.home.clearLoadedQuiz"
                @click="clearLoadedQuiz"
              >
                <X class="h-3.5 w-3.5" />
              </Button>
            </div>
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
              {{ m.home.config.title }}
            </CardTitle>
            <CardDescription v-if="!quizData">
              {{ m.home.config.lockedHint }}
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
                >{{ m.home.config.testNameLabel }}</Label>
                <Input
                  id="test-name"
                  v-model="testName"
                  type="text"
                  maxlength="100"
                  :placeholder="m.home.config.testNamePlaceholder"
                />
              </div>

              <div class="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label
                    for="duration"
                    class="mb-2 block"
                  >{{ m.home.config.durationLabel }}</Label>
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
                  >{{ m.home.config.marksPerQuestionLabel }}</Label>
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
                      {{ m.home.config.enableNegativeLabel }}
                      <span class="block text-xs font-normal text-muted-foreground mt-0.5">
                        {{ m.home.config.enableNegativeHint }}
                      </span>
                    </span>
                  </label>
                  <div class="min-w-0">
                    <Label
                      for="negative-marks"
                      class="mb-1.5 block text-xs text-muted-foreground transition-opacity"
                      :class="!enableNegativeMarking ? 'opacity-60' : ''"
                    >{{ m.home.config.negativeMarksLabel }}</Label>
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
                  <span>{{ m.home.config.advancedTitle }}</span>
                  <span
                    v-if="customizedAdvancedCount > 0"
                    class="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  >
                    {{ tf(m.home.config.customizedBadge, { count: customizedAdvancedCount }) }}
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
              {{ m.home.config.startTest }}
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
            {{ m.home.aiPrompt.title }}
          </CardTitle>
          <CardDescription>
            {{ m.home.aiPrompt.description }}
          </CardDescription>
          <ol class="mt-2 space-y-1 text-xs text-muted-foreground list-decimal list-inside">
            <li>{{ m.home.aiPrompt.step1 }}</li>
            <li>{{ m.home.aiPrompt.step2 }}</li>
            <li>{{ m.home.aiPrompt.step3 }}</li>
          </ol>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="rounded-lg border bg-muted/60 overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b bg-muted/80">
              <span class="text-xs font-medium text-muted-foreground">
                {{ m.home.aiPrompt.templateHeader }}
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
                {{ promptCopied ? m.common.copied : m.home.aiPrompt.copyPrompt }}
              </Button>
            </div>
            <pre class="text-xs p-4 max-h-[480px] overflow-auto whitespace-pre-wrap leading-relaxed">{{ aiPrompt }}</pre>
          </div>

          <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{{ m.home.aiPrompt.openIn }}</span>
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
            {{ m.home.faqTitle }}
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
              {{ m.home.recovery.expiredTitle }}
            </template>
            <template v-else-if="isResumeTimeUpUndecided">
              {{ m.home.recovery.timeUpTitle }}
            </template>
            <template v-else-if="isResumePaused">
              {{ m.home.recovery.pausedTitle }}
            </template>
            <template v-else>
              {{ m.home.recovery.inProgressTitle }}
            </template>
          </DialogTitle>
          <DialogDescription>
            <template v-if="isResumeExpired">
              {{ tf(m.home.recovery.expiredDesc, { title: store.config.title || m.common.quizDefault }) }}
            </template>
            <template v-else-if="isResumeTimeUpUndecided">
              {{ tf(m.home.recovery.timeUpDesc, {
                duration: store.config.duration,
                unit: pluralUnit(store.config.duration, m.common.minuteOne, m.common.minuteMany),
                title: store.config.title || m.common.quizDefault,
              }) }}
            </template>
            <template v-else-if="isResumePaused">
              {{ tf(m.home.recovery.pausedDesc, { title: store.config.title || m.common.quizDefault }) }}
            </template>
            <template v-else>
              {{ tf(m.home.recovery.inProgressDesc, { title: store.config.title || m.common.quizDefault }) }}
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
              {{ tf(m.home.recovery.strictExpiredAt, { time: resumeDeadlineLabel }) }}
            </p>
            <p v-else-if="isResumeTimeUpUndecided">
              {{ tf(m.home.recovery.answeredCount, { answered: store.sessionStats.answered, total: store.questions.length }) }}
            </p>
            <p v-else-if="isResumeOvertime">
              {{ tf(m.home.recovery.overtimeLabel, { time: resumeOvertimeFormatted }) }}
            </p>
            <p v-else>
              {{ tf(m.home.recovery.timeRemainingLabel, { time: resumeTimeFormatted }) }}
            </p>
            <p class="text-xs opacity-90">
              <template v-if="!store.hasSeenInstructions">
                {{ m.home.recovery.notStartedNote }}
              </template>
              <template v-else-if="isResumeTimeUpUndecided">
                {{ m.home.recovery.overtimeStartsNote }}
              </template>
              <template v-else-if="isResumeOvertime && isResumePaused">
                {{ m.home.recovery.overtimeUserPausedNote }}
              </template>
              <template v-else-if="isResumeOvertime">
                {{ m.home.recovery.overtimePausedNote }}
              </template>
              <template v-else-if="isResumePaused">
                {{ m.home.recovery.timerUserPausedNote }}
              </template>
              <template v-else-if="!isStrictSession">
                {{ m.home.recovery.timerPausedNote }}
              </template>
              <template v-else-if="!isResumeExpired && resumeDeadlineLabel">
                {{ tf(m.home.recovery.strictRunningNote, { time: resumeDeadlineLabel }) }}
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
              {{ m.home.recovery.discard }}
            </Button>
            <Button
              type="button"
              class="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
              :disabled="isSavingResume"
              @click="submitExpiredSession"
            >
              <BarChart3 class="h-4 w-4" />
              {{ m.home.recovery.submitAndView }}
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
              {{ m.home.recovery.submitAndView }}
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="continueFromRecoveryOvertime"
            >
              <Timer class="h-4 w-4 shrink-0" />
              {{ m.home.recovery.continueOvertime }}
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="saveSessionForLater"
            >
              <Bookmark class="h-4 w-4 shrink-0" />
              {{ m.home.recovery.saveForLater }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              class="w-full gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              :disabled="isSavingResume"
              @click="discardAndRestart"
            >
              <Trash2 class="h-4 w-4 shrink-0" />
              {{ m.home.recovery.discardAndStartNew }}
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
              {{ isResumeOvertime ? m.home.recovery.resumeOvertime : m.home.recovery.resumeTest }}
            </Button>
            <Button
              type="button"
              variant="outline"
              class="w-full h-auto min-h-[40px] py-2 whitespace-normal gap-1.5"
              :disabled="isSavingResume"
              @click="saveSessionForLater"
            >
              <Bookmark class="h-4 w-4 shrink-0" />
              {{ m.home.recovery.resumeLater }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              class="w-full gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
              :disabled="isSavingResume"
              @click="discardAndRestart"
            >
              <Trash2 class="h-4 w-4 shrink-0" />
              {{ m.home.recovery.discardAndStartNew }}
            </Button>
          </template>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
