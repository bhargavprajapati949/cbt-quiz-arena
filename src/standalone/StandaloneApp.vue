<script setup lang="ts">
import ResultReport from '@/components/result/ResultReport.vue'

defineProps<{
  exportedAt?: string
}>()
</script>

<template>
  <ResultReport
    standalone
    :exported-at="exportedAt"
  />
</template>
