// Public approaches to tenants absent from the OSM snapshot. A fascia way is assigned
// only where the photographed shop name and the address agree (1 December 2026 audit).
import { CHAMPION_BOLO_BUN } from './overrides'

export const streetTenants = [
  { key: 'tp-kream', name: 'KREAM', kind: 'food', x: 8.62, z: -35.65, fascia: null },
  { key: 'tp-torikami', name: 'Torikami', kind: 'food', x: -31.98, z: -156.38, fascia: null },
  { key: 'tp-gangnam-bbq', name: 'Gangnam BBQ', kind: 'food', x: 7.42, z: -17.54, fascia: 172815309 },
  { key: 'tp-champion-bolo-bun', name: 'Champion Bolo Bun', kind: 'cafe', x: 10.51, z: -85.66, fascia: CHAMPION_BOLO_BUN },
] as const
