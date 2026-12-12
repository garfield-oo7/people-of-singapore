import { describe, expect, it } from 'vitest'
import { TALK_RANGE, talkTo } from './talk'

const facingAhead = 0 // +z
const at = (x: number, z = 0) => ({ x, y: 0, z })

describe('talkTo', () => {
  it('keeps one person through a side-by-side near-tie while you shuffle', () => {
    const people = new Map([
      ['arvind', at(-0.5, 1.6)],
      ['joel', at(0.5, 1.6)],
    ])
    let current: string | null = null
    const picks: (string | null)[] = []
    for (let i = 0; i < 7; i++) {
      current = talkTo(at(i % 2 ? -0.07 : 0.07), facingAhead, people, current)?.id ?? null
      picks.push(current)
    }
    expect(new Set(picks).size).toBe(1)
    expect(picks[0]).not.toBeNull()
  })

  it('holds through the street repro: 14 cm steps between two residents, then a clear step to one', () => {
    const people = new Map([
      ['arvind', at(1, 7)],
      ['joel', at(3, 7)],
    ])
    const facingThem = Math.PI // -z
    let current: string | null = null
    const picks: (string | null)[] = []
    for (const x of [1.93, 2.07, 1.93, 2.07, 1.93, 2.07, 1.93]) {
      current = talkTo(at(x, 8.65), facingThem, people, current)?.id ?? null
      picks.push(current)
    }
    expect(picks).toEqual(Array(7).fill('arvind'))
    expect(talkTo(at(2.65, 8.65), facingThem, people, current)?.id).toBe('joel')
    expect(talkTo(at(2.65, 13.5), facingThem, people, 'joel')).toBeNull()
  })

  it('hands over to someone clearly better placed', () => {
    const people = new Map([
      ['arvind', at(-2.4, 0.5)],
      ['joel', at(0.5, 1.6)],
    ])
    expect(talkTo(at(0), facingAhead, people, 'arvind')?.id).toBe('joel')
  })

  it('still prefers someone in front over someone closer behind', () => {
    const people = new Map([
      ['behind', at(0, -1.2)],
      ['ahead', at(0, 1.8)],
    ])
    expect(talkTo(at(0), facingAhead, people, null)?.id).toBe('ahead')
  })

  it('holds who you talk to just past range, but never picks a newcomer there', () => {
    const edge = new Map([['arvind', at(0, TALK_RANGE + 0.15)]])
    expect(talkTo(at(0), facingAhead, edge, 'arvind')?.id).toBe('arvind')
    expect(talkTo(at(0), facingAhead, edge, null)).toBeNull()
  })

  it('lets go as soon as they are far or gone', () => {
    expect(talkTo(at(0), facingAhead, new Map([['arvind', at(0, TALK_RANGE + 0.4)]]), 'arvind')).toBeNull()
    expect(talkTo(at(0), facingAhead, new Map([['joel', at(0.5, 1.6)]]), 'arvind')?.id).toBe('joel')
    expect(talkTo(at(0), facingAhead, new Map(), 'arvind')).toBeNull()
  })

  it('drops the previous greeting when the resident is on a different floor', () => {
    const people = new Map([['above', { x: 0, y: 3.2, z: 0 }], ['near', at(0, 1.5)]])
    expect(talkTo(at(0), facingAhead, people, 'above')?.id).toBe('near')
  })

  it('ignores the portal', () => {
    expect(talkTo(at(0), facingAhead, new Map([['portal', at(0, 1)]]), null)).toBeNull()
  })
})
