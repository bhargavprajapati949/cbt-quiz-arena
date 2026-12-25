<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileDown,
  FileText,
  Info,
  Printer,
  Sparkles,
} from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  standalone?: boolean
  isExportingHtml?: boolean
  aiCopied?: boolean
}>(), {
  standalone: false,
  isExportingHtml: false,
  aiCopied: false,
})

const emit = defineEmits<{
  downloadPdf: []
  downloadHtml: []
  downloadTextSummary: []
  copyForAi: []
}>()

const { m } = useI18n()

const isOpen = ref<boolean>(false)
const showAiInfo = ref<boolean>(false)
const menuRef = ref<HTMLElement | null>(null)
let hoverOpenedAt = 0

const handleInfoMouseEnter = () => {
  if (!showAiInfo.value) {
    hoverOpenedAt = Date.now()
  }
  showAiInfo.value = true
}

const handleInfoClick = () => {
  // Ignore click immediately following hover-open so clicking (i) doesn't toggle it closed.
  if (showAiInfo.value && Date.now() - hoverOpenedAt < 400) {
    return
  }
  showAiInfo.value = !showAiInfo.value
}

const aiInfoText = () => m.value.result.exportMenu.aiInfo

const toggleMenu = () => {
  isOpen.value = !isOpen.value
  if (!isOpen.value) {
    showAiInfo.value = false
  }
}

const closeMenu = () => {
  isOpen.value = false
  showAiInfo.value = false
}

const handleDocumentPointerDown = (event: PointerEvent) => {
  if (!isOpen.value || !menuRef.value) return
  if (!menuRef.value.contains(event.target as Node)) {
    closeMenu()
  }
}

const handleDocumentKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) {
    closeMenu()
  }
}

const triggerAction = (action: 'downloadPdf' | 'downloadHtml' | 'downloadTextSummary' | 'copyForAi') => {
  if (action === 'downloadHtml' && props.isExportingHtml) return
  closeMenu()
  switch (action) {
    case 'downloadPdf':
      emit('downloadPdf')
      break
    case 'downloadHtml':
      emit('downloadHtml')
      break
    case 'downloadTextSummary':
      emit('downloadTextSummary')
      break
    case 'copyForAi':
      emit('copyForAi')
      break
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeyDown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeyDown)
})
</script>

<template>
  <div
    ref="menuRef"
    class="relative"
  >
    <Button
      type="button"
      variant="outline"
      class="h-9 sm:h-10 gap-1.5"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      :aria-label="aiCopied ? m.result.exportMenu.ariaCopied : m.result.exportMenu.ariaDefault"
      @click="toggleMenu"
    >
      <Check
        v-if="aiCopied"
        class="h-4 w-4 text-green-600 dark:text-green-400"
      />
      <Download
        v-else
        class="h-4 w-4"
      />
      <span class="hidden sm:inline">
        {{ aiCopied ? m.result.exportMenu.copiedLabel : m.result.exportMenu.buttonLabel }}
      </span>
      <ChevronDown
        class="h-3.5 w-3.5 opacity-70 transition-transform"
        :class="isOpen ? 'rotate-180' : ''"
      />
    </Button>

    <!-- Viewport-safe fixed sheet on narrow mobile screens, right-aligned dropdown on sm+ -->
    <div
      v-if="isOpen"
      role="menu"
      :aria-label="m.result.exportMenu.ariaDefault"
      class="fixed left-3 right-3 top-[3.75rem] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 rounded-lg border bg-popover text-popover-foreground shadow-lg p-1.5 z-50"
    >
      <!-- Group 1: Document / Interactive Exports -->
      <div class="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {{ m.result.exportMenu.groupSave }}
      </div>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent"
        @click="triggerAction('downloadPdf')"
      >
        <Printer class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight">
            {{ m.result.exportMenu.pdfTitle }}
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            {{ m.result.exportMenu.pdfDesc }}
          </div>
        </div>
      </button>

      <button
        type="button"
        role="menuitem"
        :disabled="isExportingHtml"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent disabled:opacity-50 disabled:pointer-events-none"
        @click="triggerAction('downloadHtml')"
      >
        <FileDown class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight">
            {{
              isExportingHtml
                ? m.result.exportMenu.htmlExporting
                : standalone
                  ? m.result.exportMenu.htmlSaveUpdated
                  : m.result.exportMenu.htmlDownload
            }}
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            {{ standalone ? m.result.exportMenu.htmlDescStandalone : m.result.exportMenu.htmlDescLive }}
          </div>
        </div>
      </button>

      <div class="my-1.5 border-t border-border" />

      <!-- Group 2: Text & AI Feedback Loop -->
      <div class="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {{ m.result.exportMenu.groupAi }}
      </div>

      <div class="rounded-md transition-colors hover:bg-accent">
        <div class="flex items-center">
          <button
            type="button"
            role="menuitem"
            class="flex-1 flex items-start gap-2.5 px-2.5 py-2.5 text-left text-sm focus-visible:outline-none focus-visible:bg-accent rounded-l-md"
            @click="triggerAction('downloadTextSummary')"
          >
            <FileText class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
            <div class="min-w-0 flex-1">
              <div class="font-medium leading-tight">
                {{ m.result.exportMenu.mdTitle }}
              </div>
              <div class="text-xs text-muted-foreground mt-0.5">
                {{ m.result.exportMenu.mdDesc }}
              </div>
            </div>
          </button>

          <!-- (i) Info button — expands inline note below so it never obscures "Copy for AI" -->
          <button
            type="button"
            class="mr-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="aiInfoText()"
            :aria-expanded="showAiInfo"
            @mouseenter="handleInfoMouseEnter"
            @mouseleave="showAiInfo = false"
            @focus="showAiInfo = true"
            @blur="showAiInfo = false"
            @click.stop.prevent="handleInfoClick"
          >
            <Info class="h-4 w-4" />
          </button>
        </div>

        <p
          v-if="showAiInfo"
          role="tooltip"
          class="mx-2.5 mb-2 rounded-md border bg-background px-2.5 py-2 text-xs text-muted-foreground leading-relaxed"
        >
          {{ aiInfoText() }}
        </p>
      </div>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent"
        @click="triggerAction('copyForAi')"
      >
        <Sparkles class="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight flex items-center gap-1.5">
            <span>{{ m.result.exportMenu.copyAiTitle }}</span>
            <Copy class="h-3 w-3 text-muted-foreground" />
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            {{ m.result.exportMenu.copyAiDesc }}
          </div>
        </div>
      </button>
    </div>
  </div>
</template>
