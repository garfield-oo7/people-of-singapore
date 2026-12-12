import { SignBoard } from '../kit'
import { p } from './palette'
import type { Shop } from './shops'

const colours = { cafe: p.wood, bar: p.iron, shop: p.rail, food: p.tile }

export function ShopSigns({ shops }: { shops: Shop[] }) {
  return shops.map(({ front, stop }) => {
    const { x, z, yaw, width, awning } = front
    return (
      <SignBoard
        key={stop.key}
        spec={{ en: stop.name, style: 'fascia', fg: p.plaster, bg: colours[stop.kind] }}
        w={width - 0.44}
        h={0.6}
        p={[x + Math.sin(yaw) * awning, 3.03, z + Math.cos(yaw) * awning]}
        r={[0, yaw, 0]}
        frame={p.plaster}
      />
    )
  })
}
