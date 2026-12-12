import { expect, it } from 'vitest'
import { Group, PointLight } from 'three'
import { lightsOn, lookAt } from '../../scene/daylight'
import { countLampsAtMount, updateLampPools } from './lampPools'

it.each<[number, number, boolean]>([
  [12, 0, false], [16, 46, false], [16, 50, true],
  [18, 46, true], [18, 50, true], [23, 59, true],
  [0, 1, true], [7, 25, true], [7, 31, false],
])('chooses the light count for an arrival at %i:%i SGT', (hour, minute, counted) => {
  expect(countLampsAtMount(hour + minute / 60)).toBe(counted)
})

it.each([18 + 47 / 60 + 23 / 3600, 7 + 27 / 60 + 57 / 3600])(
  'keeps counted lamps dark below the visibility cutoff at %f SGT', hour => {
    const edge = lightsOn(lookAt(hour).night)
    expect(edge).toBeGreaterThan(0)
    expect(edge).toBeLessThan(0.001)
    const group = new Group()
    const lamps = Array.from({ length: 4 }, () => new PointLight())
    group.add(...lamps)
    for (const level of [0.1, edge, 0.001, 0.1]) {
      updateLampPools(group, level, false)
      const stockIntensity = group.visible ? lamps[0].intensity : 0
      expect(group.visible).toBe(level > 0.001)
      updateLampPools(group, level, true)
      expect(group.visible).toBe(true)
      expect(lamps.map(lamp => lamp.intensity)).toEqual(Array(4).fill(stockIntensity))
    }
  },
)
