<script setup lang="ts">
import { useTestSessionStore } from '@/stores/testSession'
import { useI18n } from '@/i18n'
import LanguageSwitcher from '@/components/layout/LanguageSwitcher.vue'
import { Button } from '@/components/ui/button'
import { Moon, Sun, FileText } from 'lucide-vue-next'

defineProps<{
  title?: string
}>()

const store = useTestSessionStore()
const { m } = useI18n()

const toggleDarkMode = () => {
  store.isDarkMode = !store.isDarkMode
}
</script>

<template>
  <header class="no-print sticky top-0 z-50 w-full border-b bg-background shadow-sm">
    <div class="container max-w-5xl mx-auto flex h-14 items-center justify-between px-4 gap-2">
      <!-- Left: Title / Slot -->
      <div class="flex items-center gap-2 min-w-0">
        <FileText class="h-4 w-4 text-muted-foreground shrink-0" />
        <span class="text-sm font-semibold sm:text-base truncate">
          {{ title ?? m.common.brand }}
        </span>
      </div>

      <!-- Right: Actions slot + language switcher + dark mode toggle -->
      <div class="flex items-center gap-1 sm:gap-2 shrink-0">
        <slot name="actions" />

        <LanguageSwitcher />

        <Button
          variant="ghost"
          size="icon"
          class="h-9 w-9 rounded-md"
          :aria-label="store.isDarkMode ? m.common.switchToLight : m.common.switchToDark"
          @click="toggleDarkMode"
        >
          <Sun
            v-if="store.isDarkMode"
            class="h-4 w-4"
          />
          <Moon
            v-else
            class="h-4 w-4"
          />
        </Button>
      </div>
    </div>
  </header>
</template>
