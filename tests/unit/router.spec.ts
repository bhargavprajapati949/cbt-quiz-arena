// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

vi.mock('@/views/HomeView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/TestView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/ResultView.vue', () => ({ default: { template: '<div />' } }))

import router from '@/router'
import { useTestSessionStore } from '@/stores/testSession'
import { setLocale } from '@/i18n'

describe('router guards and document titles', () => {
  beforeEach(async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    })
    setActivePinia(createPinia())
    setLocale('en', { persist: false })
    const store = useTestSessionStore()
    store.clearSession()
    await router.push('/')
  })

  it('redirects /result and /test to / when no session is active', async () => {
    await router.push('/result')
    expect(router.currentRoute.value.name).toBe('home')
    expect(document.title).toContain('CBT Quiz Arena')

    await router.push('/test')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('guards /result while test is active and /test once test is completed, syncing localized titles', async () => {
    const store = useTestSessionStore()
    store.isActive = true
    store.isCompleted = false
    store.config.title = 'Physics Test'

    await router.push('/result')
    expect(router.currentRoute.value.name).toBe('test')
    expect(document.title).toBe('Physics Test — CBT Quiz Arena')

    // Change locale dynamically and verify watcher updates title
    setLocale('gu', { persist: false })
    await nextTick()
    expect(document.title).toBe('Physics Test — CBT Quiz Arena')

    // Completed session redirects /test -> /result with fallback title when blank
    store.config.title = '   '
    store.isCompleted = true
    setLocale('en', { persist: false })
    await router.push('/')
    await router.push('/test')
    expect(router.currentRoute.value.name).toBe('result')
    expect(document.title).toBe('Quiz - Result | CBT Quiz Arena')
  })
})
