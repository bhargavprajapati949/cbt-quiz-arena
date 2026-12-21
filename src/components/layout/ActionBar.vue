<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { useCbtEngine } from '@/composables/useCbtEngine'
import { Save, Flag, ChevronLeft, Eraser, Send } from 'lucide-vue-next'

const {
  isFirstQuestion,
  isLastQuestion,
  saveAndNext,
  markForReviewAndNext,
  clearResponse,
  previousQuestion,
} = useCbtEngine()
</script>

<template>
  <div class="no-print sticky bottom-0 z-40 border-t bg-background shadow-[0_-2px_10px_rgba(0,0,0,0.08)]">
    <!-- Official GSSSB/GPSSB alignment: Left = Mark for Review & Next, Clear Response | Right = Previous, Save & Next -->
    <div class="grid grid-cols-2 gap-2 p-2.5 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-3">
      <!-- Left Group -->
      <div class="contents sm:flex sm:items-center sm:gap-2">
        <Button
          type="button"
          class="min-h-[40px] bg-purple-600 hover:bg-purple-700 text-white gap-1.5 text-xs sm:text-sm"
          @click="markForReviewAndNext"
        >
          <Flag class="h-4 w-4 shrink-0" />
          <span class="truncate">
            <span class="sm:hidden">{{ isLastQuestion ? 'Mark' : 'Mark &amp; Next' }}</span>
            <span class="hidden sm:inline">{{ isLastQuestion ? 'Mark for Review' : 'Mark for Review &amp; Next' }}</span>
          </span>
        </Button>

        <Button
          type="button"
          variant="outline"
          class="min-h-[40px] border-red-400 text-red-600 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/30 gap-1.5 text-xs sm:text-sm"
          @click="clearResponse"
        >
          <Eraser class="h-4 w-4 shrink-0" />
          <span class="truncate">Clear Response</span>
        </Button>
      </div>

      <!-- Right Group -->
      <div class="contents sm:flex sm:items-center sm:gap-2">
        <Button
          type="button"
          variant="outline"
          class="min-h-[40px] gap-1 text-xs sm:text-sm"
          :disabled="isFirstQuestion"
          @click="previousQuestion"
        >
          <ChevronLeft class="h-4 w-4 shrink-0" />
          <span>Previous</span>
        </Button>

        <Button
          type="button"
          class="min-h-[40px] bg-green-600 hover:bg-green-700 text-white gap-1.5 text-xs sm:text-sm"
          @click="saveAndNext"
        >
          <template v-if="isLastQuestion">
            <Send class="h-4 w-4 shrink-0" />
            <span class="sm:hidden">Submit</span>
            <span class="hidden sm:inline">Save &amp; Preview Submit</span>
          </template>
          <template v-else>
            <Save class="h-4 w-4 shrink-0" />
            <span>Save &amp; Next</span>
          </template>
        </Button>
      </div>
    </div>
  </div>
</template>
