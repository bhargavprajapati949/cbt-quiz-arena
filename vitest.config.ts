import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.spec.ts'],
    clearMocks: true,
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage/unit',
      reporter: ['text', 'text-summary', 'html', 'lcov', 'json-summary'],
      include: [
        'src/lib/**/*.ts',
        'src/composables/**/*.ts',
        'src/stores/**/*.ts',
        'src/i18n/index.ts',
        'src/router/**/*.ts',
      ],
      exclude: [
        'src/**/*.d.ts',
        'src/types/**',
        'src/i18n/types.ts',
      ],
    },
  },
})
