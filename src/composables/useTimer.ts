import { ref, onUnmounted } from 'vue';
import { useTestSessionStore } from '../stores/testSession';
import { createAttemptId, useQuizHistoryStore } from '../stores/quizHistory';
import { useCbtEngine } from './useCbtEngine';
import { useRouter } from 'vue-router';

// Module-level boot marker so reopening a closed tab with flexible mode (strictExamClock off)
// restores saved remaining/overtime once, while tab switches in an open tab keep using endsAt.
let hasBootedThisPageLoad = false;

export function useTimer() {
  const store = useTestSessionStore();
  const historyStore = useQuizHistoryStore();
  const { startQuestionTimer, pauseQuestionTimer, stopQuestionTimer } = useCbtEngine();
  const router = useRouter();
  const timer = ref<number | null>(null);
  let listenersAttached = false;

  const stopTimer = () => {
    if (timer.value) {
      clearInterval(timer.value);
      timer.value = null;
    }
    detachListeners();
  };

  const openTimeUpPrompt = () => {
    store.timeRemainingSec = 0;
    store.endsAt = undefined;
    stopTimer();
    pauseQuestionTimer();
    // Do not stack a second modal over Submit Test?; Return to Test will open Time's Up!.
    if (!store.isSubmitDialogOpen) {
      store.isInstructionsOpen = false;
      store.isTimeUpDialogOpen = true;
    }
  };

  const submitTest = async () => {
    if (store.isCompleted) return;
    if (store.isPaused && typeof store.pausedAt === 'number') {
      store.totalPausedSec =
        (store.totalPausedSec ?? 0) + Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000));
    }
    stopQuestionTimer();
    stopTimer();
    store.isCompleted = true;
    store.isPaused = false;
    store.pausedAt = undefined;
    store.isSubmitDialogOpen = false;
    store.isInstructionsOpen = false;
    store.isTimeUpDialogOpen = false;
    store.endsAt = undefined;
    if (!store.currentAttemptId) {
      store.currentAttemptId = createAttemptId();
    }
    await historyStore.saveOrUpdateAttempt({
      id: store.currentAttemptId,
      config: store.config,
      questions: store.questions,
      attempts: store.attempts,
      timeRemainingSec: store.timeRemainingSec,
      overtimeSec: store.overtimeAccepted ? store.overtimeSec : 0,
      wasPausedOrResumed: store.wasPausedOrResumed,
      pauseCount: store.pauseCount,
      totalPausedSec: store.totalPausedSec,
    });
    router.push('/result');
  };

  const syncRemainingTime = () => {
    if (!store.isActive || store.isCompleted || !store.hasSeenInstructions || store.isPaused) return;
    if (!store.config.strictExamClock && store.isTimeUpDialogOpen) return;

    if (!store.endsAt) {
      if (!store.config.strictExamClock && store.overtimeAccepted) {
        store.endsAt = Date.now() - Math.max(0, store.overtimeSec) * 1000;
      } else if (!store.config.strictExamClock && store.timeRemainingSec <= 0) {
        openTimeUpPrompt();
        return;
      } else {
        store.endsAt = Date.now() + Math.max(0, store.timeRemainingSec) * 1000;
      }
    }

    const deltaMs = store.endsAt - Date.now();
    if (deltaMs > 0) {
      store.timeRemainingSec = Math.max(0, Math.round(deltaMs / 1000));
      store.overtimeSec = 0;
      return;
    }

    store.timeRemainingSec = 0;

    if (store.config.strictExamClock) {
      stopTimer();
      submitTest();
      return;
    }

    if (store.overtimeAccepted) {
      store.overtimeSec = Math.max(0, Math.round(-deltaMs / 1000));
      return;
    }

    openTimeUpPrompt();
  };

  const handleVisibilityOrFocus = () => {
    syncRemainingTime();
  };

  const attachListeners = () => {
    if (listenersAttached) return;
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    listenersAttached = true;
  };

  const detachListeners = () => {
    if (!listenersAttached) return;
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    window.removeEventListener('focus', handleVisibilityOrFocus);
    listenersAttached = false;
  };

  const startTimer = () => {
    if (timer.value) clearInterval(timer.value);

    if (!store.isActive || store.isCompleted || !store.hasSeenInstructions || store.isPaused) {
      return;
    }

    if (!hasBootedThisPageLoad && !store.config.strictExamClock) {
      // Fresh page load after tab close/crash in flexible mode: ignore stale wall-clock deadline.
      if (store.overtimeAccepted && store.endsAt) {
        store.endsAt = Date.now() - Math.max(0, store.overtimeSec) * 1000;
        store.wasPausedOrResumed = true;
      } else if (store.endsAt && store.timeRemainingSec > 0) {
        store.endsAt = Date.now() + Math.max(0, store.timeRemainingSec) * 1000;
        store.wasPausedOrResumed = true;
      } else if (store.endsAt && store.timeRemainingSec <= 0 && !store.overtimeAccepted) {
        store.endsAt = undefined;
      }
    }
    hasBootedThisPageLoad = true;

    syncRemainingTime();
    if (store.isCompleted || store.isTimeUpDialogOpen) return;

    attachListeners();
    timer.value = window.setInterval(() => {
      syncRemainingTime();
    }, 1000);
  };

  const pauseTest = () => {
    if (
      !store.isActive ||
      store.isCompleted ||
      store.config.strictExamClock ||
      !store.hasSeenInstructions ||
      store.isTimeUpDialogOpen ||
      store.isPaused
    ) {
      return;
    }
    // Sync exact remaining/overtime seconds first; if hitting 00:00:00 opens Time's Up!, abort pause.
    syncRemainingTime();
    if (store.isCompleted || store.isTimeUpDialogOpen) return;

    stopTimer();
    pauseQuestionTimer();
    store.endsAt = undefined;
    store.isInstructionsOpen = false;
    store.isSubmitDialogOpen = false;
    store.isPaused = true;
    store.pausedAt = Date.now();
    store.wasPausedOrResumed = true;
    store.pauseCount = (store.pauseCount ?? 0) + 1;
  };

  const resumeTest = () => {
    if (!store.isPaused || !store.isActive || store.isCompleted) return;
    if (typeof store.pausedAt === 'number') {
      store.totalPausedSec =
        (store.totalPausedSec ?? 0) + Math.max(0, Math.round((Date.now() - store.pausedAt) / 1000));
    }
    store.pausedAt = undefined;
    store.isPaused = false;
    store.endsAt = store.overtimeAccepted
      ? Date.now() - Math.max(0, store.overtimeSec) * 1000
      : Date.now() + Math.max(0, store.timeRemainingSec) * 1000;
    startQuestionTimer();
    startTimer();
  };

  const continueInOvertime = () => {
    store.isTimeUpDialogOpen = false;
    store.isPaused = false;
    store.pausedAt = undefined;
    store.timeRemainingSec = 0;
    store.overtimeAccepted = true;
    store.endsAt =
      store.overtimeSec > 0 ? Date.now() - store.overtimeSec * 1000 : Date.now();
    startQuestionTimer();
    startTimer();
  };

  onUnmounted(() => {
    stopTimer();
  });

  return {
    startTimer,
    stopTimer,
    submitTest,
    pauseTest,
    resumeTest,
    continueInOvertime,
  };
}
