import { describe, expect, it } from 'vitest'
import { cn } from '@/lib/utils'

describe('cn utility', () => {
  it('merges conditional Tailwind class names cleanly', () => {
    const showPadding = false
    const showText = true
    expect(cn('px-2 py-1', showPadding && 'p-4', showText && 'px-4 text-sm')).toBe('py-1 px-4 text-sm')
  })
})
