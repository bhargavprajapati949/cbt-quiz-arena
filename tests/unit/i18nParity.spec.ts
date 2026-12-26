import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/locales/en'
import { gu } from '@/i18n/locales/gu'
import { hi } from '@/i18n/locales/hi'
import { tf } from '@/i18n'

const flatten = (obj: Record<string, unknown>, prefix = ''): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const [key, val] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof val === 'string') {
      out[path] = val
    } else if (val && typeof val === 'object') {
      Object.assign(out, flatten(val as Record<string, unknown>, path))
    }
  }
  return out
}

const placeholders = (str: string): string[] => {
  return Array.from(new Set([...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))).sort()
}

describe('i18n locale parity', () => {
  it('keeps identical keys, non-empty values, and matching {placeholders} across en, gu, and hi', () => {
    const enMap = flatten(en as unknown as Record<string, unknown>)
    const guMap = flatten(gu as unknown as Record<string, unknown>)
    const hiMap = flatten(hi as unknown as Record<string, unknown>)

    const enKeys = Object.keys(enMap).sort()
    expect(Object.keys(guMap).sort()).toEqual(enKeys)
    expect(Object.keys(hiMap).sort()).toEqual(enKeys)

    for (const key of enKeys) {
      expect(guMap[key].trim().length, `Empty gu value: ${key}`).toBeGreaterThan(0)
      expect(hiMap[key].trim().length, `Empty hi value: ${key}`).toBeGreaterThan(0)
      expect(placeholders(guMap[key]), `gu placeholders: ${key}`).toEqual(placeholders(enMap[key]))
      expect(placeholders(hiMap[key]), `hi placeholders: ${key}`).toEqual(placeholders(enMap[key]))
    }
  })

  it('interpolates template placeholders cleanly', () => {
    expect(tf(gu.home.loadedBanner, { label: 'Demo', count: 5, unit: 'પ્રશ્નો' })).toBe(
      '"Demo" લોડ થયું — 5 પ્રશ્નો'
    )
    expect(tf(hi.home.loadedBanner, { label: 'Demo', count: 5, unit: 'प्रश्न' })).toBe(
      '"Demo" लोड हुआ — 5 प्रश्न'
    )
  })
})
