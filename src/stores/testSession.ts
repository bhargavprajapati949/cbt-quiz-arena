import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import 'pinia-plugin-persistedstate';
import type { RawQuestion, AttemptRecord, SessionConfig, FontScale } from '../types';
import { QuestionStatus } from '../types';

let preferencePersistenceEnabled = true;

// Standalone offline HTML files must never read or overwrite live app localStorage preferences.
export const disablePreferencePersistence = (): void => {
  preferencePersistenceEnabled = false;
};

const safeStorageGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeStorageSet = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (e.g. QuotaExceededError or restricted file:// contexts)
    console.warn(`Unable to persist "${key}" to localStorage.`);
  }
};

const safeStorageRemove = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
};

const safePiniaStorage = {
  getItem: (key: string) => safeStorageGet(key),
  setItem: (key: string, value: string) => safeStorageSet(key, value),
};

const createDefaultConfig = (): SessionConfig => ({
  title: undefined,
  duration: 0,
  enableNegativeMarking: false,
  marksPerQuestion: 1,
  negativeMarks: 0.25,
  allowOtherOption: true,
  enableKeyboardShortcuts: false,
  shuffleQuestions: false,
  shuffleOptions: false,
  strictExamClock: false,
});

export const useTestSessionStore = defineStore('testSession', () => {
  const currentAttemptId = ref<string | null>(null);
  const isActive = ref<boolean>(false);
  const isCompleted = ref<boolean>(false);
  const hasSeenInstructions = ref<boolean>(false);
  const wasPausedOrResumed = ref<boolean>(false);
  const isPaused = ref<boolean>(false);
  const pausedAt = ref<number | undefined>(undefined);
  const pauseCount = ref<number>(0);
  const totalPausedSec = ref<number>(0);
  const endsAt = ref<number | undefined>(undefined);
  const config = ref<SessionConfig>(createDefaultConfig());
  const questions = ref<RawQuestion[]>([]);
  const attempts = ref<Record<string | number, AttemptRecord>>({});
  const currentIndex = ref<number>(0);
  const timeRemainingSec = ref<number>(0);
  const overtimeSec = ref<number>(0);
  const overtimeAccepted = ref<boolean>(false);

  // Dark mode – persisted and synced to <html class="dark">
  const savedTheme = preferencePersistenceEnabled ? safeStorageGet('theme') : null;
  const isDarkMode = ref<boolean>(
    savedTheme === 'dark' ||
    (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)
  );

  // Font scale preference – persisted safely across sessions
  const savedFontScale = preferencePersistenceEnabled ? safeStorageGet('fontScale') : null;
  const fontScale = ref<FontScale>(
    savedFontScale === 'sm' || savedFontScale === 'lg' ? savedFontScale : 'md'
  );

  // UI-only dialog controls (never persisted)
  const isSubmitDialogOpen = ref<boolean>(false);
  const isInstructionsOpen = ref<boolean>(false);
  const isTimeUpDialogOpen = ref<boolean>(false);

  // Sync dark class to document root whenever isDarkMode changes
  watch(isDarkMode, (val) => {
    document.documentElement.classList.toggle('dark', val);
    if (preferencePersistenceEnabled) {
      safeStorageSet('theme', val ? 'dark' : 'light');
    }
  }, { immediate: true });

  // Sync font scale preference (skip writing on initial boot unless changed, and never in standalone)
  watch(fontScale, (val) => {
    if (preferencePersistenceEnabled) {
      safeStorageSet('fontScale', val);
    }
  });

  // Session stats – mutually exclusive counts that always sum to questions.length
  const sessionStats = computed(() => {
    const counts = {
      answered: 0,
      answeredOnly: 0,
      answeredAndMarked: 0,
      notAnswered: 0,
      markedForReview: 0,
      notVisited: 0,
      unattempted: 0,
    };
    for (const q of questions.value) {
      const attempt = attempts.value[q.id];
      if (!attempt) {
        counts.notVisited++;
        counts.unattempted++;
        continue;
      }
      switch (attempt.status) {
        case QuestionStatus.ANSWERED:
          counts.answered++;
          counts.answeredOnly++;
          break;
        case QuestionStatus.ANSWERED_AND_MARKED:
          counts.answered++;
          counts.answeredAndMarked++;
          break;
        case QuestionStatus.MARKED_FOR_REVIEW:
          counts.markedForReview++;
          counts.unattempted++;
          break;
        case QuestionStatus.NOT_ANSWERED:
          counts.notAnswered++;
          counts.unattempted++;
          break;
        case QuestionStatus.NOT_VISITED:
          counts.notVisited++;
          counts.unattempted++;
          break;
      }
    }
    return counts;
  });

  const rehydrateFromStorage = () => {
    const raw = safeStorageGet('testSession');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<{
          currentAttemptId: string | null;
          isActive: boolean;
          isCompleted: boolean;
          hasSeenInstructions: boolean;
          wasPausedOrResumed: boolean;
          isPaused: boolean;
          pausedAt: number;
          pauseCount: number;
          totalPausedSec: number;
          endsAt: number;
          config: SessionConfig;
          questions: RawQuestion[];
          attempts: Record<string | number, AttemptRecord>;
          currentIndex: number;
          timeRemainingSec: number;
          overtimeSec: number;
          overtimeAccepted: boolean;
        }>;
        currentAttemptId.value = typeof parsed.currentAttemptId === 'string' ? parsed.currentAttemptId : null;
        isActive.value = Boolean(parsed.isActive);
        isCompleted.value = Boolean(parsed.isCompleted);
        hasSeenInstructions.value = Boolean(parsed.hasSeenInstructions);
        wasPausedOrResumed.value = Boolean(parsed.wasPausedOrResumed);
        isPaused.value = Boolean(parsed.isPaused);
        pausedAt.value = typeof parsed.pausedAt === 'number' ? parsed.pausedAt : undefined;
        pauseCount.value = typeof parsed.pauseCount === 'number' && parsed.pauseCount > 0 ? parsed.pauseCount : 0;
        totalPausedSec.value = typeof parsed.totalPausedSec === 'number' && parsed.totalPausedSec > 0 ? parsed.totalPausedSec : 0;
        endsAt.value = typeof parsed.endsAt === 'number' ? parsed.endsAt : undefined;
        config.value = parsed.config ? { ...createDefaultConfig(), ...parsed.config } : createDefaultConfig();
        questions.value = Array.isArray(parsed.questions) ? parsed.questions : [];
        attempts.value = parsed.attempts && typeof parsed.attempts === 'object' ? parsed.attempts : {};
        currentIndex.value = typeof parsed.currentIndex === 'number' ? parsed.currentIndex : 0;
        timeRemainingSec.value = typeof parsed.timeRemainingSec === 'number' ? parsed.timeRemainingSec : 0;
        overtimeSec.value = typeof parsed.overtimeSec === 'number' && parsed.overtimeSec > 0 ? parsed.overtimeSec : 0;
        overtimeAccepted.value = Boolean(parsed.overtimeAccepted);
      } catch {
        // Ignore malformed snapshot and leave defaults intact
      }
    } else {
      currentAttemptId.value = null;
      isActive.value = false;
      isCompleted.value = false;
      hasSeenInstructions.value = false;
      wasPausedOrResumed.value = false;
      isPaused.value = false;
      pausedAt.value = undefined;
      pauseCount.value = 0;
      totalPausedSec.value = 0;
      endsAt.value = undefined;
      config.value = createDefaultConfig();
      questions.value = [];
      attempts.value = {};
      currentIndex.value = 0;
      timeRemainingSec.value = 0;
      overtimeSec.value = 0;
      overtimeAccepted.value = false;
    }

    const latestTheme = safeStorageGet('theme');
    if (latestTheme === 'dark' || latestTheme === 'light') {
      isDarkMode.value = latestTheme === 'dark';
    }
    const latestFontScale = safeStorageGet('fontScale');
    if (latestFontScale === 'sm' || latestFontScale === 'md' || latestFontScale === 'lg') {
      fontScale.value = latestFontScale;
    }

    isSubmitDialogOpen.value = false;
    isInstructionsOpen.value = false;
    isTimeUpDialogOpen.value = false;
  };

  const clearSession = () => {
    currentAttemptId.value = null;
    isActive.value = false;
    isCompleted.value = false;
    hasSeenInstructions.value = false;
    wasPausedOrResumed.value = false;
    isPaused.value = false;
    pausedAt.value = undefined;
    pauseCount.value = 0;
    totalPausedSec.value = 0;
    endsAt.value = undefined;
    config.value = createDefaultConfig();
    questions.value = [];
    attempts.value = {};
    currentIndex.value = 0;
    timeRemainingSec.value = 0;
    overtimeSec.value = 0;
    overtimeAccepted.value = false;
    isSubmitDialogOpen.value = false;
    isInstructionsOpen.value = false;
    isTimeUpDialogOpen.value = false;
    safeStorageRemove('testSession');
  };

  return {
    currentAttemptId,
    isActive,
    isCompleted,
    hasSeenInstructions,
    wasPausedOrResumed,
    isPaused,
    pausedAt,
    pauseCount,
    totalPausedSec,
    endsAt,
    config,
    questions,
    attempts,
    currentIndex,
    timeRemainingSec,
    overtimeSec,
    overtimeAccepted,
    isDarkMode,
    fontScale,
    isSubmitDialogOpen,
    isInstructionsOpen,
    isTimeUpDialogOpen,
    sessionStats,
    rehydrateFromStorage,
    clearSession,
  };
}, {
  persist: {
    storage: safePiniaStorage,
    omit: ['isSubmitDialogOpen', 'isInstructionsOpen', 'isTimeUpDialogOpen', 'fontScale'],
  }
});
