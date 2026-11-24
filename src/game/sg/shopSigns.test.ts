import { describe, expect, it, vi } from 'vitest'
vi.mock("@/lib/palette", () => import("../../lib/palette"))
vi.mock("@shared/net/config", () => import("../../../shared/net/config"))
import { occupants as raffles, shopUnits as bays } from './raffles/shopUnits'
import { occupants as tp, marketOccupant, shopUnits as shops } from './tanjongpagar/shopUnits'

import { readFileSync } from 'node:fs'
import { placesOf } from './places'
import { tenantSign, type ShopDistrict } from './shopSigns'
import { C, UI } from '../../lib/palette'
import { SIGN_GLYPHS } from '../glyphs'

describe.each(['raffles', 'tanjongpagar'] as ShopDistrict[])('%s tenant signs', district => {
  const joined = district === 'raffles' ? [...raffles.values()] : [...tp.values(), marketOccupant]
  const raw: { elements: { id: number; type: string; tags: Record<string, string> }[] } =
    JSON.parse(readFileSync(`scripts/osm/data/${district}.places.json`, 'utf8'))
  it('paints only the assigned OSM name and its optional Chinese name in one house style', () => {
    for (const occupant of joined) {
      const sign = tenantSign(occupant)
      if (!occupant) {
        expect(sign).toBeNull()
        continue
      }
      const place = placesOf(district).find(p => p.id === occupant.place.id)
      const tags = raw.elements.find(e => 'osm:' + e.type[0] + e.id === place?.id)!.tags
      expect(sign?.en).toBe(place?.name)
      expect(sign).toEqual({ en: tags.name, zh: tags['name:zh'], bg: UI.CREAM, fg: C.RAIL_GREEN })
      for (const ch of (sign!.en + (sign!.zh ?? '')).match(/\p{Script=Han}/gu) ?? [])
        expect(SIGN_GLYPHS.zh).toContain(ch)
    }
  })
})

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
