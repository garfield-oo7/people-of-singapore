import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/palette', () => import('../../lib/palette'))
vi.mock('@shared/net/config', () => import('../../../shared/net/config'))
import { placesOf } from './places'
import type { ShopDistrict } from './shopSigns'
import type { OsmDistrict } from './osm'
import { MB_OSM } from './marinabay/osm.generated'
import { RAFFLES_OSM } from './raffles/osm.generated'
import { TP_OSM } from './tanjongpagar/osm.generated'

const BANNED = ['UOB', 'OCBC', 'HSBC', 'DBS', 'MAYBANK', 'CITIBANK', 'STANDARD CHARTERED', 'BANK OF CHINA', 'CIMB', 'PRUDENTIAL', 'AIA', 'SAMSUNG', 'HITACHI', 'CHEVRON', 'STARBUCKS', 'MCDONALD']

const districts: [ShopDistrict, OsmDistrict][] = [
  ['tanjongpagar', TP_OSM],
  ['raffles', RAFFLES_OSM],
  ['marinabay', MB_OSM],
]

describe.each(districts)('%s map data', (id, d) => {
  it('carries the ODbL attribution', () => {
    expect(d.attribution).toContain('OpenStreetMap contributors')
    expect(d.attribution).toContain('ODbL')
  })

  it('keeps tenant names in the places layer and checks brands against district places', () => {
    for (const b of d.buildings) expect(Object.keys(b)).not.toContain('name')
    const names = [...d.roads.map((r) => r.name), ...d.busStops.map((s) => s.name), ...d.entrances.map((e) => e.station)].filter((n): n is string => !!n)
    expect(names.length).toBeGreaterThan(0)
    const mapped = new Set(placesOf(id).map(p => p.name))
    for (const n of names.filter(name => !mapped.has(name))) for (const banned of BANNED) expect(` ${n.toUpperCase()} `, n).not.toMatch(new RegExp(`[^A-Z]${banned}[^A-Z]`))
  })

  it('keeps a name in its snapshot only on a street, a station exit, a park, or a stop named after a street', () => {
    const snap = JSON.parse(readFileSync(`scripts/osm/data/${id}.snapshot.json`, 'utf8')) as { elements: { type: string; tags?: Record<string, string> }[] }
    const streets = snap.elements.flatMap((e) => (e.type === 'way' && e.tags?.highway && e.tags.name ? [e.tags.name] : []))
    for (const { tags: t } of snap.elements) {
      if (!t?.name) continue
      const ok = t.highway === 'bus_stop' ? streets.some((s) => t.name.includes(s)) : !!(t.highway || t.railway || t.leisure === 'park')
      expect(ok, t.name).toBe(true)
    }
  })
})
