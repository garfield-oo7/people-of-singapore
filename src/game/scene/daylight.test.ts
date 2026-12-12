import { describe, expect, it } from 'vitest'
import { cityHour, clockText, KEYS, lightsOn, lookAt, parseTime, phaseAt } from './daylight'

describe('the clock', () => {
  it('runs on Singapore time wherever you are', () => {
    // 05:10 UTC = 13:10 SGT
    expect(clockText(cityHour(Date.UTC(2026, 9, 11, 5, 10)))).toBe('1:10 PM')
    // 20:00 UTC = 04:00 SGT the next day
    expect(clockText(cityHour(Date.UTC(2026, 9, 11, 20, 0)))).toBe('4:00 AM')
  })

  it('has no daylight saving: the same UTC hour reads the same in June and December', () => {
    expect(cityHour(Date.UTC(2026, 5, 21, 3, 0))).toBe(11)
    expect(cityHour(Date.UTC(2026, 11, 21, 3, 0))).toBe(11)
  })

  it('reads like a clock', () => {
    expect(clockText(0)).toBe('12:00 AM')
    expect(clockText(12.5)).toBe('12:30 PM')
    expect(clockText(19.25)).toBe('7:15 PM')
  })

  it('?time= takes HH:MM or HH, nothing else', () => {
    expect(parseTime('19:30')).toBe(19.5)
    expect(parseTime('6')).toBe(6)
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('7pm')).toBeNull()
    expect(parseTime(null)).toBeNull()
  })
})

describe('the light', () => {
  it('hits each key exactly at its hour', () => {
    for (const [h, look] of KEYS.slice(0, -1)) expect(lookAt(h)).toEqual(look)
  })

  it('blends between keys', () => {
    const l = lookAt(19.85)
    expect(l.night).toBeGreaterThan(0.6)
    expect(l.night).toBeLessThan(1)
    expect(l.sky).toMatch(/^#[0-9A-F]{6}$/)
  })

  it('is dark at night and light by day', () => {
    expect(lookAt(23).night).toBe(1)
    expect(lookAt(2).night).toBe(1)
    expect(lookAt(13).night).toBe(0)
    expect(lookAt(13).sunI).toBeGreaterThan(lookAt(23).sunI * 2)
  })

  it('follows Singapore’s sun: up around 07:00, down around 19:10', () => {
    // still night at 06:00, the street lamps on
    expect(lookAt(6).night).toBeGreaterThan(0.9)
    expect(lightsOn(lookAt(6).night)).toBe(1)
    // morning by 07:30, lamps off
    expect(lookAt(7.5).night).toBeLessThan(0.5)
    expect(lightsOn(lookAt(7.5).night)).toBe(0)
    // full day at noon
    expect(lookAt(12).night).toBe(0)
    // 19:10 is dusk: getting dark, lamps coming on
    const dusk = lookAt(19 + 10 / 60)
    expect(dusk.night).toBeGreaterThan(0.3)
    expect(dusk.night).toBeLessThan(1)
    expect(lightsOn(dusk.night)).toBeGreaterThan(0)
    // night by 20:30
    expect(lookAt(20.5).night).toBe(1)
  })

  it('the city lights are off by day, coming on at dusk, full at night', () => {
    expect(lightsOn(lookAt(13).night)).toBe(0)
    const dusk = lightsOn(lookAt(19.3).night)
    expect(dusk).toBeGreaterThan(0)
    expect(dusk).toBeLessThan(1)
    expect(lightsOn(lookAt(23).night)).toBe(1)
  })

  it('moves the sun west through midday and keeps the night continuous across midnight', () => {
    const x = [11, 12, 13, 14, 15, 16].map(h => lookAt(h).sunDir[0])
    expect(x.every((v, i) => i === 0 || v < x[i - 1])).toBe(true)
    expect(lookAt(23.999)).toEqual(lookAt(0))
  })

  it('names the hour', () => {
    expect([4, 8, 13, 18, 21].map(phaseAt)).toEqual(['night', 'morning', 'day', 'evening', 'night'])
  })
})
