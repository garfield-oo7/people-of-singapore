'use client'

import { HeritageWorld } from '../heritage/World'
import { p } from '../heritage/palette'
import { lampMat } from '../../materials'
import { Box } from '../../world/kit'
import { SignBoard } from '../kit'
import { estate } from './blocks'
import * as layout from './layout'

export function TiongBahruWorld() {
  const market = layout.destinations[0].name.toUpperCase()
  return (
    <HeritageWorld layout={layout} build={estate}>
      {[-30, 0].flatMap((z) => [-8, -13, -18, -23].map((x) => <Box key={x + ',' + z} p={[x, 4.04, z]} s={[0.33, 0.09, 2.4]} material={lampMat()} />))}
      <SignBoard
        spec={{ en: market, style: 'fascia', fg: p.plaster, bg: p.rail }}
        w={8}
        h={1.14}
        p={[-5.73, 4.83, -30]}
        r={[0, Math.PI / 2, 0]}
        frame={p.plaster}
      />
      <SignBoard
        spec={{ en: market, style: 'fascia', fg: p.market, bg: p.plaster }}
        w={14.5}
        h={2.08}
        p={[-5.45, 6.65, 3]}
        r={[0, Math.PI / 2, 0]}
        frame={p.market}
      />
    </HeritageWorld>
  )
}
