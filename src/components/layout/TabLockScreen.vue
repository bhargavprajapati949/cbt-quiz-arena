<script setup lang="ts">
import { computed } from 'vue'
import type { ActiveTabLockInfo, TabLockStatus } from '@/composables/useSingleTabLock'
import { useI18n } from '@/i18n'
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

const { m, tf } = useI18n()

const primaryButtonLabel = computed<string>(() => {
  return !props.stayInactiveChosen && props.otherTabInfo?.route === 'test'
    ? m.value.tabLock.moveTestBtn
    : m.value.tabLock.useThisTabBtn
})

const otherTabSummary = computed<string>(() => {
  if (!props.otherTabInfo) return m.value.tabLock.summaryDefault
  const title = props.otherTabInfo.quizTitle?.trim()
  switch (props.otherTabInfo.route) {
    case 'test':
      if (props.otherTabInfo.isPaused) {
        return title
          ? tf(m.value.tabLock.summaryTestPausedNamed, { title })
          : m.value.tabLock.summaryTestPausedUnnamed
      }
      return title
        ? tf(m.value.tabLock.summaryTestNamed, { title })
        : m.value.tabLock.summaryTestUnnamed
    case 'result':
      return title
        ? tf(m.value.tabLock.summaryResultNamed, { title })
        : m.value.tabLock.summaryResultUnnamed
    default:
      return m.value.tabLock.summaryHome
  }
})
</script>

<template>
  <div class="min-h-screen bg-background flex flex-col">
    <PageHeader :title="m.common.brand" />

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
              {{ m.tabLock.titleInactive }}
            </template>
            <template v-else-if="status === 'displaced'">
              {{ m.tabLock.titleDisplaced }}
            </template>
            <template v-else>
              {{ m.tabLock.titleBlocked }}
            </template>
          </CardTitle>

          <CardDescription class="leading-relaxed">
            <template v-if="stayInactiveChosen">
              {{ m.tabLock.descInactive }}
            </template>
            <template v-else-if="status === 'displaced'">
              {{ m.tabLock.descDisplaced }}
            </template>
            <template v-else>
              {{ otherTabSummary }} {{ m.tabLock.descBlockedSuffix }}
            </template>
          </CardDescription>
        </CardHeader>

        <CardContent class="space-y-2.5 pt-2">
          <p
            v-if="otherTabClosed"
            class="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-200 text-center"
          >
            {{ tf(m.tabLock.otherTabClosedHint, { button: primaryButtonLabel }) }}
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
            {{ m.tabLock.keepOtherBtn }}
          </Button>
        </CardContent>
      </Card>
    </main>
  </div>
</template>
