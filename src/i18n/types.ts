export type LocaleCode = 'en' | 'gu' | 'hi'

export interface LocaleMeta {
  code: LocaleCode
  nativeLabel: string
  shortLabel: string
  englishLabel: string
  intlLocale: string
  dir: 'ltr' | 'rtl'
}

export type TranslationDict<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends readonly string[]
      ? readonly string[]
      : T[K] extends object
        ? TranslationDict<T[K]>
        : T[K]
}

export type TemplateParams = Record<string, string | number>
