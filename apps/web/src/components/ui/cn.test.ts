import { describe, expect, it } from 'vite-plus/test'
import { cn } from './cn'

describe('shared component classes', () => {
  it('changes type size independently of ink', () => {
    expect(cn('text-body text-ink', 'text-code')).toBe('text-ink text-code')
    expect(cn('text-code text-ink', 'text-danger-ink')).toBe('text-code text-danger-ink')
  })

  it('respects shell height and padding overrides without removing responsive variants', () => {
    expect(cn('min-h-dvh px-safe md:p-12', false, 'min-h-0 px-3')).toBe('md:p-12 min-h-0 px-3')
  })
})
