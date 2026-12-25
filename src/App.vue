<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import { useSingleTabLock } from '@/composables/useSingleTabLock'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import TabLockScreen from '@/components/layout/TabLockScreen.vue'

const historyStore = useQuizHistoryStore()

const {
  status,
  otherTabInfo,
  stayInactiveChosen,
  otherTabClosed,
  takeOver,
  keepOtherTab,
} = useSingleTabLock()

onMounted(() => {
  void historyStore.ensureHydrated()
})
</script>

<template>
  <RouterView v-if="status === 'owner'" />
  <TabLockScreen
    v-else-if="status === 'blocked' || status === 'displaced'"
    :status="status"
    :other-tab-info="otherTabInfo"
    :stay-inactive-chosen="stayInactiveChosen"
    :other-tab-closed="otherTabClosed"
    @take-over="takeOver"
    @keep-other-tab="keepOtherTab"
  />
  <div
    v-else
    class="min-h-screen bg-background"
    aria-hidden="true"
  />
</template>
