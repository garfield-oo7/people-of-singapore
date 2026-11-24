import { describe, expect, it, vi } from 'vitest'
vi.mock("@/lib/palette", () => import("../../lib/palette"))
vi.mock("@shared/net/config", () => import("../../../shared/net/config"))
import { occupants as raffles, shopUnits as bays } from './raffles/shopUnits'
import { occupants as tp, shopUnits as shops } from './tanjongpagar/shopUnits'

describe('facade occupancy', () => {
  it('accounts for every facade once, including unnamed ones', () => {
    expect(raffles.size).toBe(bays.length)
    expect(tp.size).toBe(shops.length)
    expect(tp.get('172814085')?.place.name).toBe('Fluffy Dessert')
    expect(tp.get('172814091')).toBeNull()
    expect(tp.get('172814080')).toBeNull() // two restaurant pins at 10 Craig Road
    expect([...raffles.values()].some(Boolean)).toBe(true)
  })
})
