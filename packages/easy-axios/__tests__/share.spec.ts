import { describe, expect, it, vi } from 'vitest'
import { getStaleKeyValue } from '../src/share'

describe('share', () => {
  it('getStaleKey', () => {
    expect(getStaleKeyValue(() => 1)).toBe(1)
    expect(getStaleKeyValue(() => {
      throw new Error('hello')
    })).contains('__M_stale_error')
  })
})
