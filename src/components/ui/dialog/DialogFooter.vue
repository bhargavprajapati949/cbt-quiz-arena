<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "@/lib/utils"

const props = defineProps<{ class?: HTMLAttributes["class"] }>()
</script>

<template>
  <div
    :class="
      cn(
        'flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end gap-2 min-w-0',
        props.class,
      )
    "
  >
    <slot />
  </div>
</template>
