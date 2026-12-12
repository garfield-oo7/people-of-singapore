'use client'

import { HeritageWorld } from '../heritage/World'
import { p } from '../heritage/palette'
import { lampMat } from '../../materials'
import { Box } from '../../world/kit'
import { SignBoard } from '../kit'
import { estate } from './blocks'
import * as layout from './layout'

export function TiongBahruWorld() {
  const corner = layout.marketFront(layout.rotunda.radius + 0.24)
  const market = layout.landmarks[0].name.toUpperCase()
  return (
    <HeritageWorld layout={layout} build={estate}>
      {[-30, 0].flatMap((z) => [-8, -13, -18, -23].map((x) => <Box key={x + ',' + z} p={[x, 4.04, z]} s={[0.33, 0.09, 2.4]} material={lampMat()} />))}
      <SignBoard
        spec={{ en: market, style: 'fascia', fg: p.awning[0], bg: p.plaster }}
        w={10.4}
        h={1.28}
        p={[corner.x, 4.94, corner.z]}
        r={[0, layout.rotunda.yaw, 0]}
        frame={p.plaster}
      />
    </HeritageWorld>
  )
}
