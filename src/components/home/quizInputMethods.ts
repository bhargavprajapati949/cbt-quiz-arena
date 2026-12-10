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
  label: string
  description: string
  icon: Component
  component: Component
}

export const QUIZ_INPUT_METHODS: QuizInputMethod[] = [
  {
    id: 'file',
    label: 'Upload File',
    description: 'Drag and drop your JSON quiz file or click to browse.',
    icon: Upload,
    component: FileQuizInput,
  },
  {
    id: 'link',
    label: 'From Link',
    description: 'Paste a public JSON quiz URL to load it or generate a shareable link.',
    icon: Link,
    component: LinkQuizInput,
  },
  {
    id: 'json',
    label: 'Paste JSON',
    description: 'Paste AI-generated or raw quiz JSON directly — validates automatically.',
    icon: Code,
    component: JsonQuizInput,
  },
]
