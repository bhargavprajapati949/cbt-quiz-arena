import { computed, ref, watch } from 'vue'
import type { LocaleCode, LocaleMeta, TemplateParams, TranslationDict } from './types'
import { en } from './locales/en'
import { gu } from './locales/gu'
import { hi } from './locales/hi'

export type { LocaleCode, LocaleMeta, TemplateParams } from './types'
export type TranslationSchema = TranslationDict<typeof en>

export const LOCALE_STORAGE_KEY = 'locale'

export const SUPPORTED_LOCALES: readonly LocaleMeta[] = [
  {
    code: 'en',
    nativeLabel: 'English',
    shortLabel: 'EN',
    englishLabel: 'English',
    intlLocale: 'en-IN',
    dir: 'ltr',
  },
  {
    code: 'gu',
    nativeLabel: 'ગુજરાતી',
    shortLabel: 'ગુ',
    englishLabel: 'Gujarati',
    // Keep Western Arabic digits (0-9) matching official GSSSB/GPSSB CBT portals.
    intlLocale: 'gu-IN-u-nu-latn',
    dir: 'ltr',
  },
  {
    code: 'hi',
    nativeLabel: 'हिन्दी',
    shortLabel: 'हि',
    englishLabel: 'Hindi',
    intlLocale: 'hi-IN-u-nu-latn',
    dir: 'ltr',
  },
] as const

const LOCALE_MESSAGES: Record<LocaleCode, TranslationSchema> = {
  en,
  gu,
  hi,
}

export const isSupportedLocale = (value: unknown): value is LocaleCode => {
  return SUPPORTED_LOCALES.some((item) => item.code === value)
}

export const getLocaleMeta = (code: LocaleCode): LocaleMeta => {
  return SUPPORTED_LOCALES.find((item) => item.code === code) ?? SUPPORTED_LOCALES[0]
}

const safeReadLocale = (): LocaleCode => {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isSupportedLocale(raw)) return raw
  } catch {
    // Ignore storage errors (e.g. restricted contexts)
  }
  return 'en'
}

const safeWriteLocale = (code: LocaleCode): void => {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, code)
  } catch {
    // Ignore storage errors
  }
}

export const currentLocale = ref<LocaleCode>(safeReadLocale())
// Standalone offline HTML files must never overwrite live localStorage locale.
let persistLocaleEnabled = true

export const disableLocalePersistence = () => {
  persistLocaleEnabled = false
}

export const applyDocumentLocale = (code: LocaleCode) => {
  if (typeof document === 'undefined') return
  const meta = getLocaleMeta(code)
  document.documentElement.lang = meta.code
  document.documentElement.dir = meta.dir
}

applyDocumentLocale(currentLocale.value)

watch(
  currentLocale,
  (code) => {
    applyDocumentLocale(code)
  }
)

export const setLocale = (code: LocaleCode, options?: { persist?: boolean }) => {
  if (!isSupportedLocale(code)) return
  const shouldPersist = options?.persist ?? persistLocaleEnabled
  currentLocale.value = code
  applyDocumentLocale(code)
  if (shouldPersist) {
    safeWriteLocale(code)
  }
}

export const rehydrateLocaleFromStorage = () => {
  if (!persistLocaleEnabled) return
  const stored = safeReadLocale()
  if (stored !== currentLocale.value) {
    currentLocale.value = stored
  }
}

export const tf = (template: string, params?: TemplateParams): string => {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : `{${key}}`
  })
}

export const pluralUnit = (count: number, one: string, many: string): string => {
  return count === 1 ? one : many
}

export const activeMessages = computed<TranslationSchema>(
  () => LOCALE_MESSAGES[currentLocale.value] ?? LOCALE_MESSAGES.en
)

export const formatLocalizedDateTime = (
  isoOrDate: string | Date,
  options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }
): string => {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(date.getTime())) {
    return typeof isoOrDate === 'string' ? isoOrDate : ''
  }
  const meta = getLocaleMeta(currentLocale.value)
  try {
    return date.toLocaleString(meta.intlLocale, options)
  } catch {
    return date.toLocaleString('en-IN', options)
  }
}

export const formatLocalizedTime = (
  timestampMs: number,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
): string => {
  const meta = getLocaleMeta(currentLocale.value)
  try {
    return new Date(timestampMs).toLocaleTimeString(meta.intlLocale, options)
  } catch {
    return new Date(timestampMs).toLocaleTimeString('en-IN', options)
  }
}

export function useI18n() {
  return {
    locale: currentLocale,
    locales: SUPPORTED_LOCALES,
    m: activeMessages,
    tf,
    pluralUnit,
    setLocale,
    formatDateTime: formatLocalizedDateTime,
    formatTime: formatLocalizedTime,
  }
}
