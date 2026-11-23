import { describe, expect, it, vi } from 'vitest'

// this repo's vitest has no path aliases; point them at the real modules
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { bannerTag, nextStage, skipStage, type Trip, type TripStage } from './trip'
import type { MapPlace } from './target'

// The walk-to trip, as the player lives it: the camera flies 2.4 s, circles 1.6 s, you walk until you're
// within 2.3 m, FOUND stays up 2.2 s. Move keys skip the fly-over.

const place: MapPlace = { id: 'hand:fullerton', district: 'raffles', name: 'The Fullerton', kind: 'landmark', x: 0, z: 0, rank: 9 }
const toPlace: Trip = { target: { kind: 'place', place }, via: null }
const toPerson: Trip = { target: { kind: 'person', id: 'weiling' }, via: null }

/** Runs the machine at 60 fps with a walk that closes in at `speed` m/s from `from` m; the stages it went through and when. */
function play(from: number, speed: number, maxSecs = 30) {
  const seen: [TripStage | null, number][] = [['fly', 0]]
  let stage: TripStage | null = 'fly'
  let since = 0
  let dist = from
  for (let t = 0; t < maxSecs && stage; t += 1 / 60) {
    since += 1 / 60
    if (stage === 'walk') dist -= speed / 60
    const next: TripStage | null = nextStage(stage, since, dist)
    if (next !== stage) {
      seen.push([next, +t.toFixed(2)])
      stage = next
      since = 0
    }
  }
  return seen
}

describe('nextStage', () => {
  it('flies for 2.4 s, holds for 1.6 s, walks until 2.3 m away, shows FOUND for 2.2 s, then ends', () => {
    const seen = play(20, 6.8)
    expect(seen.map(([s]) => s)).toEqual(['fly', 'hold', 'walk', 'found', null])
    const at = Object.fromEntries(seen.map(([s, t]) => [String(s), t]))
    expect(at.hold).toBeCloseTo(2.4, 1)
    expect(at.walk).toBeCloseTo(4.0, 1)
    // 17.7 m to cover at 6.8 m/s
    expect(at.found).toBeCloseTo(4.0 + 17.7 / 6.8, 1)
    expect(at.null - at.found).toBeCloseTo(2.2, 1)
  })

  it('keeps walking while you are further than 2.3 m', () => {
    expect(nextStage('walk', 100, 2.31)).toBe('walk')
    expect(nextStage('walk', 0, 2.29)).toBe('found')
  })

  it('never finds you during the fly-over, however close you start', () => {
    expect(nextStage('fly', 1, 0)).toBe('fly')
    expect(nextStage('hold', 1, 0)).toBe('hold')
  })
})

describe('skipStage', () => {
  it('jumps the fly-over and the hold to walking, and leaves walking and FOUND alone', () => {
    expect(skipStage('fly')).toBe('walk')
    expect(skipStage('hold')).toBe('walk')
    expect(skipStage('walk')).toBe('walk')
    expect(skipStage('found')).toBe('found')
  })
})

describe('bannerTag', () => {
  it('heads to a place from the start, and says FOUND on arrival', () => {
    expect(['fly', 'hold', 'walk'].map((s) => bannerTag(toPlace, s as TripStage))).toEqual(['HEADING TO', 'HEADING TO', 'HEADING TO'])
    expect(bannerTag(toPlace, 'found')).toBe('FOUND')
  })

  it('locates a person during the fly-over, then heads to them', () => {
    expect(['fly', 'hold', 'walk', 'found'].map((s) => bannerTag(toPerson, s as TripStage))).toEqual(['LOCATING', 'LOCATING', 'HEADING TO', 'FOUND'])
  })

  it('names the district when the way there is through the portal', () => {
    expect(bannerTag({ ...toPerson, via: 'tanjongpagar' }, 'walk')).toBe('TO THE PORTAL → TANJONG PAGAR')
    expect(bannerTag({ ...toPlace, via: 'tanjongpagar' }, 'fly')).toBe('TO THE PORTAL → TANJONG PAGAR')
  })
})
