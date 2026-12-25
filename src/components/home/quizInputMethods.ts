import type { Component } from 'vue'
import type { QuizConfig } from '@/types'
import { Upload, Link, Code } from 'lucide-vue-next'
import FileQuizInput from './FileQuizInput.vue'
import LinkQuizInput from './LinkQuizInput.vue'
import JsonQuizInput from './JsonQuizInput.vue'

export type QuizInputMethodId = 'file' | 'link' | 'json'

export interface LoadedQuizPayload {
  methodId: QuizInputMethodId
  config: QuizConfig
  sourceLabel: string
  sourceUrl?: string
}

export interface QuizInputMethod {
  id: QuizInputMethodId
  labelKey: 'fileLabel' | 'linkLabel' | 'jsonLabel'
  descKey: 'fileDesc' | 'linkDesc' | 'jsonDesc'
  icon: Component
  component: Component
}

export const QUIZ_INPUT_METHODS: QuizInputMethod[] = [
  {
    id: 'file',
    labelKey: 'fileLabel',
    descKey: 'fileDesc',
    icon: Upload,
    component: FileQuizInput,
  },
  {
    id: 'link',
    labelKey: 'linkLabel',
    descKey: 'linkDesc',
    icon: Link,
    component: LinkQuizInput,
  },
  {
    id: 'json',
    labelKey: 'jsonLabel',
    descKey: 'jsonDesc',
    icon: Code,
    component: JsonQuizInput,
  },
]
