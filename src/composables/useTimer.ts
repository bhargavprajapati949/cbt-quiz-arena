import { ref, onUnmounted } from 'vue';
import { useTestSessionStore } from '../stores/testSession';
import { useCbtEngine } from './useCbtEngine';
import { useRouter } from 'vue-router';

export function useTimer() {
  const store = useTestSessionStore();
  const { stopQuestionTimer } = useCbtEngine();
  const router = useRouter();
  const timer = ref<number | null>(null);
  let listenersAttached = false;

  const syncRemainingTime = () => {
    if (!store.isActive || store.isCompleted || !store.hasSeenInstructions) return;

    if (!store.endsAt) {
      store.endsAt = Date.now() + Math.max(0, store.timeRemainingSec) * 1000;
    }

    const remaining = Math.max(0, Math.round((store.endsAt - Date.now()) / 1000));
    store.timeRemainingSec = remaining;

    if (remaining <= 0) {
      stopTimer();
      submitTest();
    }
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

    if (!store.isActive || store.isCompleted || !store.hasSeenInstructions) {
      return;
    }

    syncRemainingTime();
    if (store.isCompleted) return;

    attachListeners();
    timer.value = window.setInterval(() => {
      syncRemainingTime();
    }, 1000);
  };

  const stopTimer = () => {
    if (timer.value) {
      clearInterval(timer.value);
      timer.value = null;
    }
    detachListeners();
  };

  const submitTest = () => {
    stopQuestionTimer();
    stopTimer();
    store.isCompleted = true;
    store.endsAt = undefined;
    router.push('/result');
  };

  onUnmounted(() => {
    stopTimer();
  });

  return {
    startTimer,
    stopTimer,
    submitTest,
  };
}
