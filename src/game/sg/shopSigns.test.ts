import { describe, expect, it, vi } from 'vitest'
vi.mock("@/lib/palette", () => import("../../lib/palette"))
vi.mock("@shared/net/config", () => import("../../../shared/net/config"))
import { esplanadeOccupants, esplanadeShopUnits, occupants as bay, shopUnits as waterfront } from './marinabay/shopUnits'
import { occupants as raffles, shopUnits as bays } from './raffles/shopUnits'
import { occupants as tp, marketOccupant, shopUnits as shops } from './tanjongpagar/shopUnits'

import { readFileSync } from 'node:fs'
import { insidePoly } from './field'
import { placeCorrections } from './placeCorrections'
import { placesOf } from './places'
import { groundFloorShop, tenantSign, type ShopDistrict } from './shopSigns'
import { C, UI } from '../../lib/palette'
import { SIGN_GLYPHS } from '../glyphs'

const districtBoards = { raffles, tanjongpagar: tp, marinabay: bay }
const districts = Object.keys(districtBoards) as ShopDistrict[]

describe.each(districts)('%s tenant signs', district => {
  const joined = [
    ...districtBoards[district].values(),
    ...(district === 'tanjongpagar' ? [marketOccupant] : []),
    ...(district === 'marinabay' ? esplanadeOccupants.values() : []),
  ]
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
      expect(sign).toEqual({ en: placeCorrections[place!.id]?.name ?? tags.name, zh: tags['name:zh'], bg: UI.CREAM, fg: C.RAIL_GREEN })
      for (const ch of (sign!.en + (sign!.zh ?? '')).match(/\p{Script=Han}/gu) ?? [])
        expect(SIGN_GLYPHS.zh).toContain(ch)
    }
  })
})

describe('facade occupancy', () => {
  it('accounts for every facade once, including unnamed ones', () => {
    expect(raffles.size).toBe(bays.length)
    expect(bay.size).toBe(waterfront.length)
    expect(esplanadeOccupants.size).toBe(esplanadeShopUnits.length)
    expect(tp.size).toBe(shops.length)
    expect(tp.get('172814085')).toBeNull() // Fluffy Dessert's former unit
    expect(tp.get('172814091')).toBeNull()
    expect(tp.get('172814080')).toBeNull() // two restaurant pins at 10 Craig Road
    expect([...raffles.values()].some(Boolean)).toBe(true)
  })

  it('signs evidenced ground-floor tenants and leaves the other waterfront bays unlettered', () => {
    const signed = [...bay.values()].flatMap(o => o ? [o.place.name] : [])
    expect(signed.sort()).toEqual(['Brewerkz', 'MOS Burger', 'OverEasy Bar and Diner', 'Palm Beach', 'Starbucks'])
    expect(bay.get('407926371/4/1')).toBeNull()
    expect([...esplanadeOccupants.values()].map(o => o?.place.name)).toEqual(["Harry's Esplanade", 'City Scoot @ Esplanade'])
  })
})

it('applies every correction to the district map and its assigned facade', () => {
  const used = new Set<number>()
  for (const [id, correction] of Object.entries(placeCorrections)) {
    const district = districts.find(d => {
      const file = JSON.parse(readFileSync(`scripts/osm/data/${d}.places.json`, 'utf8'))
      return file.elements.some((e: { type: string; id: number }) => 'osm:' + e.type[0] + e.id === id)
    }) as ShopDistrict
    expect(district, id).toBeDefined()
    const place = placesOf(district).find(p => p.id === id)
    const boards = [...districtBoards[district]].filter(([, o]) => o?.place.id === id)
    expect(Boolean(place), id).toBe(!correction!.closed)
    if (correction!.name && place) expect(place.name).toBe(correction!.name)
    const way = correction!.building
    if (way === null) expect(boards, id).toHaveLength(0)
    else {
      expect(used.has(way), id).toBe(false)
      used.add(way)
      if (district === 'tanjongpagar') {
        const unit = shops.find(u => u.key === String(way))!
        expect(insidePoly(place!.x, place!.z, unit.poly), id).toBe(true)
      }
      expect(boards.map(([key]) => key), id).toEqual([String(way)])
    }
  }
})

it('reserves ground-floor boards for street-level businesses', () => {
  expect(groundFloorShop({ shop: 'bakery' })).toBe(true)
  expect(groundFloorShop({ level: '0', 'addr:unit': '#01-01' })).toBe(true)
  expect(groundFloorShop({ office: 'architect', level: '0' })).toBe(false)
  expect(groundFloorShop({ level: '1' })).toBe(false)
  expect(groundFloorShop({ level: '-1' })).toBe(false)
  expect(groundFloorShop({ 'addr:floor': '2' })).toBe(false)
  expect(groundFloorShop({ 'addr:unit': '#02-01' })).toBe(false)
  expect(groundFloorShop({ 'addr:unit': '2-01' })).toBe(false)
  expect(groundFloorShop({ 'addr:full': '8 Craig Road #B1-02' })).toBe(false)
})
