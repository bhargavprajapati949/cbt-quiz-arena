<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n, getLocaleMeta } from '@/i18n'
import type { LocaleCode } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Check, ChevronDown, Globe } from 'lucide-vue-next'

withDefaults(defineProps<{
  compact?: boolean
}>(), {
  compact: false,
})

const { locale, locales, m, setLocale } = useI18n()

const isOpen = ref(false)
const wrapperRef = ref<HTMLElement | null>(null)

const currentMeta = computed(() => getLocaleMeta(locale.value))

const chooseLocale = (code: LocaleCode) => {
  setLocale(code)
  isOpen.value = false
}

const handlePointerDown = (event: PointerEvent) => {
  if (!isOpen.value || !wrapperRef.value) return
  if (!wrapperRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  document.addEventListener('keydown', handleKeyDown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handlePointerDown)
  document.removeEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <div
    ref="wrapperRef"
    class="relative"
  >
    <Button
      type="button"
      variant="ghost"
      size="sm"
      class="h-9 px-2 gap-1 rounded-md text-xs font-medium"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      :aria-label="`${m.common.selectLanguage}: ${currentMeta.nativeLabel}`"
      @click="isOpen = !isOpen"
    >
      <Globe class="h-4 w-4 shrink-0 text-muted-foreground" />
      <span :class="compact ? 'inline' : 'hidden sm:inline'">{{ currentMeta.nativeLabel }}</span>
      <span
        v-if="!compact"
        class="sm:hidden"
      >{{ currentMeta.shortLabel }}</span>
      <ChevronDown
        class="h-3 w-3 shrink-0 opacity-70 transition-transform"
        :class="isOpen ? 'rotate-180' : ''"
      />
    </Button>

    <div
      v-if="isOpen"
      role="menu"
      :aria-label="m.common.selectLanguage"
      class="absolute right-0 top-full mt-1.5 w-36 rounded-lg border bg-popover text-popover-foreground shadow-lg p-1 z-50"
    >
      <button
        v-for="item in locales"
        :key="item.code"
        type="button"
        role="menuitemradio"
        :aria-checked="locale === item.code"
        :lang="item.code"
        class="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent"
        :class="locale === item.code ? 'bg-accent/60 font-medium' : ''"
        @click="chooseLocale(item.code)"
      >
        <span>{{ item.nativeLabel }}</span>
        <Check
          v-if="locale === item.code"
          class="h-3.5 w-3.5 text-primary shrink-0"
        />
      </button>
    </div>
  </div>
</template>
