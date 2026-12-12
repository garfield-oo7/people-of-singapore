import { describe, expect, it, vi } from 'vitest'
vi.mock("@/lib/palette", () => import("../../lib/palette"))
vi.mock("@shared/net/config", () => import("../../../shared/net/config"))
import { esplanadeOccupants, esplanadeShopUnits, occupants as bay, shopUnits as waterfront } from './marinabay/shopUnits'
import { occupants as raffles, shopUnits as bays } from './raffles/shopUnits'
import { occupants as tp, marketOccupant, shopUnits as shops } from './tanjongpagar/shopUnits'

import { readFileSync } from 'node:fs'
import { SHOP_TENANTS } from './shopTenants.generated'
import { insidePoly } from './field'
import { placeCorrections } from './placeCorrections'
import { placesOf } from './places'
import { tenantSign, type ShopDistrict } from './shopSigns'
import { collectShopOccupants, groundFloorShop } from '../../../scripts/osm/shop-tenants'
import { C, UI } from '../../lib/palette'
import { inWalk } from '../../../shared/net/config'
import { SIGN_GLYPHS } from '../glyphs'
import { missingSignCharacters } from '../../../scripts/fonts/sign-coverage'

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
  it('paints only the assigned OSM name and its optional Chinese name with its facade colours', () => {
    for (const occupant of joined) {
      const sign = tenantSign(occupant)
      if (!occupant) {
        expect(sign).toBeNull()
        continue
      }
      const place = placesOf(district).find(p => p.id === occupant.place.id)
      if (place && ['hand:mb-shake-shack', 'hand:tp-champion-bolo-bun', 'hand:tp-gangnam-bbq'].includes(place.id)) {
        expect(sign?.en).toBe(place.name)
        continue
      }
      const tags = raw.elements.find(e => 'osm:' + e.type[0] + e.id === place?.id)!.tags
      expect(sign?.en).toBe(place?.name)
      expect(sign?.zh).toBe(tags['name:zh'])
      expect(sign?.en).toBe(placeCorrections[place!.id]?.name ?? tags.name)
      if (place!.id === 'osm:n6361799518') expect(sign).toMatchObject({ bg: C.FASCIA_BLACK, fg: C.WALL_WHITE, style: 'serif' })
      else if (!['osm:n4745192785', 'osm:n3759789268', 'osm:n3759789270'].includes(place!.id)) {
        expect(sign).toEqual({ en: place!.name, zh: tags['name:zh'], bg: UI.CREAM, fg: C.RAIL_GREEN })
      }
      for (const ch of (sign!.en + (sign!.zh ?? '')).match(/\p{Script=Han}/gu) ?? [])
        expect(SIGN_GLYPHS.zh).toContain(ch)
    }
  })
})

describe('facade occupancy', () => {
  it('assigns each generated shop key at most once in a district', () => {
    for (const rows of Object.values(SHOP_TENANTS)) {
      const keys = rows.map(([key]) => key)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('covers the non-Latin text painted from generated tenant assignments', () => {
    for (const occupant of [...raffles.values(), ...tp.values(), ...bay.values(), ...esplanadeOccupants.values(), marketOccupant]) {
      const sign = tenantSign(occupant)
      if (!sign) continue
      for (const text of [sign.zh, sign.native]) expect(missingSignCharacters(text ?? '', true)).toEqual([])
      for (const text of [sign.en, sign.sub]) expect(missingSignCharacters(text ?? '', false)).toEqual([])
    }
  })

  it('matches the snapshot join in order, including vacant bays', () => {
    const old = collectShopOccupants()
    expect([...raffles]).toEqual([...old.raffles])
    expect([...tp]).toEqual([...old.tanjongpagar])
    expect([...bay]).toEqual([...old.marinabay])
    expect([...esplanadeOccupants]).toEqual([...old.esplanade])
    expect(marketOccupant).toEqual(old.market)
  })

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

  it('shows the current Tanjong Pagar tenants on the correct bays and map pins', () => {
    const places = placesOf('tanjongpagar')
    const boards = (way: number) => tenantSign(tp.get(String(way)))
    for (const old of ['Weber', 'Singkoba', 'Anju']) expect(places.some(p => p.name === old)).toBe(false)
    expect(places.filter(p => p.name === 'Cang-Ai Wedding').map(p => p.id)).toEqual(['osm:n4745192785'])
    expect(places.find(p => p.name === 'KREAM')?.kind).toBe('food')
    const torikami = places.find(p => p.name === 'Torikami')!
    expect(torikami.kind).toBe('food')
    expect(inWalk('tanjongpagar', torikami.x, torikami.z)).toBe(false)
    for (const way of [172815306, 172814249, 172814254, 172815285]) expect(boards(way)).toBeNull()
    expect(boards(172815309)).toMatchObject({ en: 'Gangnam BBQ', style: 'fascia' })
    expect(boards(172814595)).toMatchObject({ en: 'Champion Bolo Bun', style: 'fascia' })
    expect(boards(172814594)).toMatchObject({ en: 'Yakiniku Don-Don', zh: '大阪焼肉', bg: C.SIGN_RED })
    expect(boards(172815307)).toMatchObject({ en: 'Cang-Ai Wedding', bg: C.SIGN_RED })
    expect(boards(172815289)).toMatchObject({ en: 'Cha Rim', sub: 'AUTHENTIC KOREAN BBQ' })
  })

  it('signs evidenced ground-floor tenants and leaves the other waterfront bays unlettered', () => {
    const signed = [...bay.values()].flatMap(o => o ? [o.place.name] : [])
    expect(signed.sort()).toEqual(['MOS Burger', 'OverEasy', 'Palm Beach Seafood', 'Shake Shack', 'Starbucks'])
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
    if (way === undefined) {
      const retained = Object.values(districtBoards).flatMap(map => [...map.values()]).filter(o => o?.place.id === id)
      expect(retained, id).toHaveLength(1)
      expect(tenantSign(retained[0])?.en, id).toBe(correction!.name)
    } else if (way === null) expect(boards, id).toHaveLength(0)
    else {
      expect(used.has(way), id).toBe(false)
      used.add(way)
      if (district === 'tanjongpagar') {
        const unit = shops.find(u => u.key === String(way))!
        if (correction!.entrance) {
          expect([place!.x, place!.z]).toEqual(correction!.entrance)
          expect(Math.hypot(place!.x - (unit.a[0] + unit.b[0]) / 2, place!.z - (unit.a[1] + unit.b[1]) / 2)).toBeLessThan(2)
        } else expect(insidePoly(place!.x, place!.z, unit.poly), id).toBe(true)
      }
      expect(boards.map(([key]) => key), id).toEqual([String(way)])
    }
  }
})

it('keeps shared Raffles Place corrections consistent on both sides of the bay', () => {
  for (const district of ['raffles', 'marinabay'] as const) {
    const labels = placesOf(district).map(p => p.name)
    expect(labels).toEqual(expect.arrayContaining(['Bacha Coffee', 'HighHouse', 'The Whisky Distillery']))
    expect(labels.filter(name => /1-Altitude|^Altimate$|^Me@OUE$/.test(name))).toEqual([])
  }
  expect(placesOf('raffles').filter(p => /The Clan Hotel/.test(p.name)).map(p => p.id)).toEqual(['osm:w713903742'])
  expect(placesOf('tanjongpagar').filter(p => /Mondrian Singapore/.test(p.name)).map(p => p.id)).toEqual(['osm:w975274150'])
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
