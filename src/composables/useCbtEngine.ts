import { computed } from 'vue';
import { useTestSessionStore } from '../stores/testSession';
import { createAttemptId } from '../stores/quizHistory';
import { QuestionStatus, type QuizConfig, type AttemptRecord, type SessionConfig, type RawQuestion } from '../types';

const shuffleArray = <T>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const shuffleQuestionOptions = (q: RawQuestion): RawQuestion => {
  const entries = Object.entries(q.options);
  if (entries.length <= 1) return { ...q, options: { ...q.options } };

  const keys = entries.map(([k]) => k);
  const shuffledEntries = shuffleArray(entries);
  const newOptions: Record<string, string> = {};
  let newAnswer = q.answer;

  shuffledEntries.forEach(([origKey, value], idx) => {
    const targetKey = keys[idx];
    newOptions[targetKey] = value;
    if (origKey === q.answer) {
      newAnswer = targetKey;
    }
  });

  return {
    ...q,
    options: newOptions,
    answer: newAnswer,
  };
};

// Module-level state so all composable consumers share the same active question clock.
let questionStartedAt: number | null = null;
let activeQuestionId: string | number | null = null;

export function useCbtEngine() {
  const store = useTestSessionStore();

  const isFirstQuestion = computed(() => store.currentIndex === 0);
  const isLastQuestion = computed(() => store.currentIndex === store.questions.length - 1);

  const getCurrentQuestion = () => store.questions[store.currentIndex];

  const getCurrentAttempt = (): AttemptRecord | undefined => {
    const q = getCurrentQuestion();
    return q ? store.attempts[q.id] : undefined;
  };

  const flushQuestionTime = () => {
    if (questionStartedAt === null || activeQuestionId === null) return;
    const elapsedSec = Math.max(0, (Date.now() - questionStartedAt) / 1000);
    const attempt = store.attempts[activeQuestionId];
    if (attempt) {
      attempt.timeSpentSec = Number(((attempt.timeSpentSec ?? 0) + elapsedSec).toFixed(1));
    }
    questionStartedAt = Date.now();
  };

  const startQuestionTimer = () => {
    const q = getCurrentQuestion();
    if (!q || !store.isActive || store.isCompleted || !store.hasSeenInstructions || store.isPaused) return;
    if (activeQuestionId !== null && activeQuestionId !== q.id) {
      flushQuestionTime();
    }
    activeQuestionId = q.id;
    questionStartedAt = Date.now();
  };

  const pauseQuestionTimer = () => {
    flushQuestionTime();
    questionStartedAt = null;
  };

  const stopQuestionTimer = () => {
    flushQuestionTime();
    questionStartedAt = null;
    activeQuestionId = null;
  };

  const clearUnsavedResponse = () => {
    const attempt = getCurrentAttempt();
    if (!attempt) return;
    if (
      attempt.status === QuestionStatus.NOT_VISITED ||
      attempt.status === QuestionStatus.NOT_ANSWERED
    ) {
      attempt.selectedOption = null;
      attempt.textResponse = null;
    }
  };

  const switchToIndex = (index: number) => {
    if (index < 0 || index >= store.questions.length) return;
    flushQuestionTime();
    clearUnsavedResponse();
    store.currentIndex = index;
    const nextQ = store.questions[index];
    const nextAttempt = store.attempts[nextQ.id];
    if (nextAttempt && nextAttempt.status === QuestionStatus.NOT_VISITED) {
      nextAttempt.status = QuestionStatus.NOT_ANSWERED;
    }
    activeQuestionId = nextQ.id;
    if (store.hasSeenInstructions && !store.isCompleted) {
      questionStartedAt = Date.now();
    }
  };

  const advanceIndex = () => {
    if (store.currentIndex < store.questions.length - 1) {
      switchToIndex(store.currentIndex + 1);
    }
  };

  const hasResponded = () => {
    const attempt = getCurrentAttempt();
    if (!attempt) return false;
    return (attempt.selectedOption !== null && attempt.selectedOption !== '') ||
      (attempt.textResponse !== null && attempt.textResponse.trim() !== '');
  };

  const saveAndNext = () => {
    const attempt = getCurrentAttempt();
    if (!attempt) return;
    attempt.status = hasResponded() ? QuestionStatus.ANSWERED : QuestionStatus.NOT_ANSWERED;
    if (isLastQuestion.value) {
      flushQuestionTime();
      store.isSubmitDialogOpen = true;
    } else {
      advanceIndex();
    }
  };

  // Single GSSSB/GPSSB "Mark for Review & Next" action:
  // Saves answer if provided (ANSWERED_AND_MARKED, evaluated), otherwise flags unanswered.
  const markForReviewAndNext = () => {
    const attempt = getCurrentAttempt();
    if (!attempt) return;
    if (hasResponded()) {
      attempt.status = QuestionStatus.ANSWERED_AND_MARKED;
    } else {
      attempt.selectedOption = null;
      attempt.textResponse = null;
      attempt.status = QuestionStatus.MARKED_FOR_REVIEW;
    }
    if (isLastQuestion.value) {
      flushQuestionTime();
      store.isSubmitDialogOpen = true;
    } else {
      advanceIndex();
    }
  };

  const clearResponse = () => {
    const attempt = getCurrentAttempt();
    if (!attempt) return;
    attempt.selectedOption = null;
    attempt.textResponse = null;
    attempt.status = QuestionStatus.NOT_ANSWERED;
  };

  const goToQuestion = (index: number) => {
    switchToIndex(index);
  };

  const previousQuestion = () => {
    if (!isFirstQuestion.value) {
      goToQuestion(store.currentIndex - 1);
    }
  };

  const initializeTest = (
    config: QuizConfig,
    enableNegativeMarking: boolean,
    extraConfig?: Partial<
      Pick<
        SessionConfig,
        | 'marksPerQuestion'
        | 'negativeMarks'
        | 'allowOtherOption'
        | 'enableKeyboardShortcuts'
        | 'shuffleQuestions'
        | 'shuffleOptions'
        | 'strictExamClock'
      >
    >
  ) => {
    stopQuestionTimer();
    store.currentAttemptId = createAttemptId();
    store.isActive = true;
    store.isCompleted = false;
    store.hasSeenInstructions = false;
    store.wasPausedOrResumed = false;
    store.isPaused = false;
    store.pausedAt = undefined;
    store.pauseCount = 0;
    store.totalPausedSec = 0;
    store.endsAt = undefined;
    const trimmedTitle = config.title?.trim();
    const rawMarks = extraConfig?.marksPerQuestion ?? config.marksPerQuestion;
    const marksPerQuestion =
      typeof rawMarks === 'number' && Number.isFinite(rawMarks) && rawMarks > 0
        ? rawMarks
        : 1;
    const rawNegative = extraConfig?.negativeMarks ?? config.negativeMarks;
    const negativeMarks =
      typeof rawNegative === 'number' && Number.isFinite(rawNegative) && rawNegative > 0
        ? Math.min(rawNegative, marksPerQuestion)
        : Math.min(0.25, marksPerQuestion);
    store.config = {
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      duration: config.duration,
      enableNegativeMarking,
      marksPerQuestion,
      negativeMarks,
      allowOtherOption: extraConfig?.allowOtherOption ?? true,
      enableKeyboardShortcuts: extraConfig?.enableKeyboardShortcuts ?? false,
      shuffleQuestions: extraConfig?.shuffleQuestions ?? false,
      shuffleOptions: extraConfig?.shuffleOptions ?? false,
      strictExamClock: extraConfig?.strictExamClock ?? false,
    };
    const shouldShuffleQuestions = extraConfig?.shuffleQuestions ?? false;
    const shouldShuffleOptions = extraConfig?.shuffleOptions ?? false;

    const preparedQuestions = (
      shouldShuffleQuestions ? shuffleArray(config.questions) : [...config.questions]
    ).map((q) => (shouldShuffleOptions ? shuffleQuestionOptions(q) : { ...q, options: { ...q.options } }));

    store.questions = preparedQuestions;

    const newAttempts: Record<string | number, AttemptRecord> = {};
    preparedQuestions.forEach((q, index) => {
      newAttempts[q.id] = {
        questionId: q.id,
        selectedOption: null,
        textResponse: null,
        status: index === 0 ? QuestionStatus.NOT_ANSWERED : QuestionStatus.NOT_VISITED,
        manualScore: undefined,
        timeSpentSec: 0,
      };
    });
    store.attempts = newAttempts;
    store.currentIndex = 0;
    store.timeRemainingSec = config.duration * 60;
    store.overtimeSec = 0;
    store.overtimeAccepted = false;
    store.isSubmitDialogOpen = false;
    store.isInstructionsOpen = false;
    store.isTimeUpDialogOpen = false;
  };

  const discardTest = () => {
    stopQuestionTimer();
    store.clearSession();
  };

  return {
    isFirstQuestion,
    isLastQuestion,
    saveAndNext,
    markForReviewAndNext,
    clearResponse,
    goToQuestion,
    previousQuestion,
    startQuestionTimer,
    pauseQuestionTimer,
    flushQuestionTime,
    stopQuestionTimer,
    initializeTest,
    discardTest,
  };
}
