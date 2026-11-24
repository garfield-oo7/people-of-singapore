import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FRESH_AFTER_MS, freshReads } from './fresh'

describe('reading the directory again when Find or the map opens', () => {
  let reads = 0
  let open = true
  const make = () => freshReads(() => reads++, () => open)

  beforeEach(() => {
    vi.useFakeTimers()
    reads = 0
    open = true
  })
  afterEach(() => vi.useRealTimers())

  it('reads at once when the last read is old enough', () => {
    const f = make()
    f.opened()
    expect(reads).toBe(1)
    vi.advanceTimersByTime(FRESH_AFTER_MS)
    f.opened()
    expect(reads).toBe(2)
  })

  it('reopened inside the window, reads once more when the window ends while a panel is still open', () => {
    const f = make()
    f.opened() // read 1
    vi.advanceTimersByTime(1000)
    f.opened() // someone publishes a goal just now; this open would have skipped
    f.opened()
    f.opened()
    expect(reads).toBe(1)
    vi.advanceTimersByTime(FRESH_AFTER_MS - 1001)
    expect(reads).toBe(1)
    vi.advanceTimersByTime(1)
    expect(reads).toBe(2) // one trailing read, however many opens
    vi.advanceTimersByTime(FRESH_AFTER_MS * 3)
    expect(reads).toBe(2)
  })

  it('skips the trailing read when every panel has closed', () => {
    const f = make()
    f.opened()
    f.opened()
    open = false
    vi.advanceTimersByTime(FRESH_AFTER_MS)
    expect(reads).toBe(1)
    open = true
    f.opened() // the next open reads at once
    expect(reads).toBe(2)
  })

  it('an open that reads at once, at the end of the window, replaces the trailing read', () => {
    const f = make()
    f.opened() // read 1
    vi.advanceTimersByTime(1000)
    f.opened() // plans the trailing read
    vi.setSystemTime(Date.now() + FRESH_AFTER_MS) // the window has ended, but the trailing timer has not run yet
    f.opened()
    expect(reads).toBe(2)
    vi.advanceTimersByTime(FRESH_AFTER_MS)
    expect(reads).toBe(2)
  })

  it('plans nothing after it stops', () => {
    const f = make()
    f.opened()
    f.opened()
    f.stop()
    vi.advanceTimersByTime(FRESH_AFTER_MS)
    expect(reads).toBe(1)
  })
})
