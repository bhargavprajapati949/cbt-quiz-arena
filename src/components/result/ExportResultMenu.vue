<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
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

const isOpen = ref<boolean>(false)
const showAiTooltip = ref<boolean>(false)
const menuRef = ref<HTMLElement | null>(null)

const toggleMenu = () => {
  isOpen.value = !isOpen.value
  if (!isOpen.value) {
    showAiTooltip.value = false
  }
}

const closeMenu = () => {
  isOpen.value = false
  showAiTooltip.value = false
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
      class="gap-1.5"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @click="toggleMenu"
    >
      <Check
        v-if="aiCopied"
        class="h-4 w-4 text-green-600"
      />
      <Download
        v-else
        class="h-4 w-4"
      />
      <span class="hidden sm:inline">
        {{ aiCopied ? 'Copied for AI!' : 'Export Result' }}
      </span>
      <ChevronDown
        class="h-3.5 w-3.5 opacity-70 transition-transform"
        :class="isOpen ? 'rotate-180' : ''"
      />
    </Button>

    <div
      v-if="isOpen"
      role="menu"
      aria-label="Export result options"
      class="absolute right-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover text-popover-foreground shadow-lg p-1.5 z-50"
    >
      <!-- Group 1: Document / Interactive Exports -->
      <div class="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Save Report
      </div>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent"
        @click="triggerAction('downloadPdf')"
      >
        <Printer class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight">
            Download PDF
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            Print-ready document
          </div>
        </div>
      </button>

      <button
        v-if="!standalone"
        type="button"
        role="menuitem"
        :disabled="isExportingHtml"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent disabled:opacity-50 disabled:pointer-events-none"
        @click="triggerAction('downloadHtml')"
      >
        <FileDown class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight">
            {{ isExportingHtml ? 'Exporting HTML...' : 'Download HTML' }}
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            Interactive offline review file
          </div>
        </div>
      </button>

      <div class="my-1.5 border-t border-border" />

      <!-- Group 2: Text & AI Feedback Loop -->
      <div class="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Text &amp; AI Feedback
      </div>

      <div class="relative flex items-center rounded-md transition-colors hover:bg-accent">
        <button
          type="button"
          role="menuitem"
          class="flex-1 flex items-start gap-2.5 px-2.5 py-2 text-left text-sm focus-visible:outline-none focus-visible:bg-accent rounded-l-md"
          @click="triggerAction('downloadTextSummary')"
        >
          <FileText class="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div class="min-w-0 flex-1">
            <div class="font-medium leading-tight">
              Download text summary
            </div>
            <div class="text-xs text-muted-foreground mt-0.5">
              Structured Markdown (.md)
            </div>
          </div>
        </button>

        <!-- (i) Info icon with hover/focus/tap tooltip -->
        <div
          class="relative pr-2 flex items-center"
          @mouseenter="showAiTooltip = true"
          @mouseleave="showAiTooltip = false"
        >
          <button
            type="button"
            class="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="This text summary (.md) can be shared with an AI to review mistakes and generate your next practice test."
            @focus="showAiTooltip = true"
            @blur="showAiTooltip = false"
            @click.stop.prevent="showAiTooltip = !showAiTooltip"
          >
            <Info class="h-3.5 w-3.5" />
          </button>

          <div
            v-if="showAiTooltip"
            role="tooltip"
            class="absolute top-full right-0 mt-1.5 w-64 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md z-[60] leading-relaxed"
          >
            This text output (.md) is structured so you can share it with an AI (ChatGPT, Gemini, Claude) to analyze mistakes and generate your next test.
          </div>
        </div>
      </div>

      <button
        type="button"
        role="menuitem"
        class="w-full flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:bg-accent"
        @click="triggerAction('copyForAi')"
      >
        <Sparkles class="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
        <div class="min-w-0 flex-1">
          <div class="font-medium leading-tight flex items-center gap-1.5">
            <span>Copy for AI</span>
            <Copy class="h-3 w-3 text-muted-foreground" />
          </div>
          <div class="text-xs text-muted-foreground mt-0.5">
            Copy Markdown summary to clipboard
          </div>
        </div>
      </button>
    </div>
  </div>
</template>
