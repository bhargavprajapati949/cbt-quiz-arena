<script setup lang="ts">
import { computed } from 'vue'
import type { ActiveTabLockInfo, TabLockStatus } from '@/composables/useSingleTabLock'
import PageHeader from '@/components/layout/PageHeader.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCircle2, Layers, MonitorCheck } from 'lucide-vue-next'

const props = defineProps<{
  status: TabLockStatus
  otherTabInfo: ActiveTabLockInfo | null
  stayInactiveChosen: boolean
  otherTabClosed: boolean
}>()

const emit = defineEmits<{
  takeOver: []
  keepOtherTab: []
}>()

const primaryButtonLabel = computed<string>(() => {
  return !props.stayInactiveChosen && props.otherTabInfo?.route === 'test'
    ? 'Move Test to This Tab'
    : 'Use This Tab Instead'
})

const otherTabSummary = computed<string>(() => {
  if (!props.otherTabInfo) return 'Another CBT Quiz Arena tab is currently open.'
  const title = props.otherTabInfo.quizTitle?.trim()
  switch (props.otherTabInfo.route) {
    case 'test':
      return title ? `Active test open: "${title}".` : 'An active test is currently open in the other tab.'
    case 'result':
      return title ? `Result page open: "${title}".` : 'A result page is currently open in the other tab.'
    default:
      return 'The home page is currently open in the other tab.'
  }
})
</script>

<template>
  <div class="min-h-screen bg-background flex flex-col">
    <PageHeader title="CBT Quiz Arena" />

    <main class="flex-1 flex items-center justify-center p-4">
      <Card class="w-full max-w-md shadow-sm">
        <CardHeader class="text-center space-y-2 pb-3">
          <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <CheckCircle2
              v-if="stayInactiveChosen"
              class="h-6 w-6"
            />
            <Layers
              v-else
              class="h-6 w-6"
            />
          </div>

          <CardTitle
            as="h2"
            class="text-xl"
          >
            <template v-if="stayInactiveChosen">
              This Tab Is Inactive
            </template>
            <template v-else-if="status === 'displaced'">
              Session Moved to Another Tab
            </template>
            <template v-else>
              CBT Quiz Arena Is Open in Another Tab
            </template>
          </CardTitle>

          <CardDescription class="leading-relaxed">
            <template v-if="stayInactiveChosen">
              You can safely close this tab and switch back to your other CBT Quiz Arena tab.
            </template>
            <template v-else-if="status === 'displaced'">
              Your latest progress was saved before switching. Continue in the other tab, or switch back here anytime.
            </template>
            <template v-else>
              {{ otherTabSummary }} Only one tab can run at a time to keep your answers and timer accurate.
            </template>
          </CardDescription>
        </CardHeader>

        <CardContent class="space-y-2.5 pt-2">
          <p
            v-if="otherTabClosed"
            class="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-200 text-center"
          >
            The other tab appears to be closed. Click <strong>{{ primaryButtonLabel }}</strong> to continue.
          </p>

          <Button
            type="button"
            class="w-full min-h-[42px] gap-1.5"
            :class="stayInactiveChosen ? '' : 'bg-blue-600 hover:bg-blue-700 text-white'"
            :variant="stayInactiveChosen ? 'outline' : 'default'"
            @click="emit('takeOver')"
          >
            <MonitorCheck class="h-4 w-4 shrink-0" />
            {{ primaryButtonLabel }}
          </Button>

          <Button
            v-if="!stayInactiveChosen"
            type="button"
            variant="outline"
            class="w-full min-h-[42px]"
            @click="emit('keepOtherTab')"
          >
            Keep Other Tab Active
          </Button>
        </CardContent>
      </Card>
    </main>
  </div>
</template>
