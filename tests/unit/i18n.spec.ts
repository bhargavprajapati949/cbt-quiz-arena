// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('i18n runtime helpers', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })

  it('reads stored locale safely, handles storage exceptions, and supports disableLocalePersistence', async () => {
    localStorage.setItem('locale', 'gu')
    let i18n = await import('@/i18n')
    expect(i18n.currentLocale.value).toBe('gu')
    expect(document.documentElement.lang).toBe('gu')

    // Invalid locale ignored
    i18n.setLocale('fr' as 'en')
    expect(i18n.currentLocale.value).toBe('gu')
    expect(i18n.getLocaleMeta('fr' as 'en').code).toBe('en')

    // Rehydrate unchanged vs changed
    i18n.rehydrateLocaleFromStorage()
    localStorage.setItem('locale', 'hi')
    i18n.rehydrateLocaleFromStorage()
    expect(i18n.currentLocale.value).toBe('hi')

    // Persist writes to localStorage; disable prevents writes & rehydrate
    i18n.setLocale('en')
    expect(localStorage.getItem('locale')).toBe('en')
    i18n.disableLocalePersistence()
    localStorage.setItem('locale', 'gu')
    i18n.rehydrateLocaleFromStorage()
    expect(i18n.currentLocale.value).toBe('en')
    i18n.setLocale('hi')
    expect(localStorage.getItem('locale')).toBe('gu')

    // Storage throwing on read & write
    vi.resetModules()
    const origGet = Storage.prototype.getItem
    const origSet = Storage.prototype.setItem
    Storage.prototype.getItem = () => {
      throw new Error('blocked')
    }
    Storage.prototype.setItem = () => {
      throw new Error('blocked')
    }
    try {
      i18n = await import('@/i18n')
      expect(i18n.currentLocale.value).toBe('en')
      i18n.setLocale('gu', { persist: true })
      expect(i18n.currentLocale.value).toBe('gu')
    } finally {
      Storage.prototype.getItem = origGet
      Storage.prototype.setItem = origSet
    }
  })

  it('handles tf, pluralUnit, date/time formatting fallbacks, and useI18n', async () => {
    const i18n = await import('@/i18n')
    expect(i18n.tf('Hello world')).toBe('Hello world')
    expect(i18n.tf('Hello {name} {missing}', { name: 'Ada' })).toBe('Hello Ada {missing}')
    expect(i18n.pluralUnit(1, 'min', 'mins')).toBe('min')
    expect(i18n.pluralUnit(2, 'min', 'mins')).toBe('mins')

    expect(i18n.formatLocalizedDateTime('not-a-date')).toBe('not-a-date')
    expect(i18n.formatLocalizedDateTime(new Date(Number.NaN))).toBe('')
    expect(i18n.formatLocalizedDateTime('2026-01-05T10:30:00Z').length).toBeGreaterThan(0)
    expect(i18n.formatLocalizedTime(Date.now()).length).toBeGreaterThan(0)

    const origDateStr = Date.prototype.toLocaleString
    const origTimeStr = Date.prototype.toLocaleTimeString
    let calls1 = 0
    let calls2 = 0
    Date.prototype.toLocaleString = function (loc?: string | string[], opts?: Intl.DateTimeFormatOptions) {
      calls1++
      if (calls1 === 1) throw new RangeError('bad locale')
      return origDateStr.call(this, loc, opts)
    }
    Date.prototype.toLocaleTimeString = function (loc?: string | string[], opts?: Intl.DateTimeFormatOptions) {
      calls2++
      if (calls2 === 1) throw new RangeError('bad locale')
      return origTimeStr.call(this, loc, opts)
    }
    try {
      expect(i18n.formatLocalizedDateTime('2026-01-05T10:30:00Z').length).toBeGreaterThan(0)
      expect(i18n.formatLocalizedTime(Date.now()).length).toBeGreaterThan(0)
    } finally {
      Date.prototype.toLocaleString = origDateStr
      Date.prototype.toLocaleTimeString = origTimeStr
    }

    const ctx = i18n.useI18n()
    expect(ctx.locales).toHaveLength(3)
    expect(ctx.m.value.common.brand).toBe('CBT Quiz Arena')
    i18n.currentLocale.value = 'unknown' as 'en'
    expect(ctx.m.value.common.brand).toBe('CBT Quiz Arena')
    i18n.currentLocale.value = 'en'
  })
})
