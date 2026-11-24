import { SignBoard } from '../kit'
import type { SgSign } from '../textures'
import { GF, CORNER_GABLE, BBQ_CORNER } from './layout'

export function Mural({ sign }: { sign: SgSign }) {
  const h = BBQ_CORNER.eave - GF - 0.9
  return <SignBoard spec={sign} w={Math.min(CORNER_GABLE.w - 0.6, h * 3.1)} h={h}
    p={[CORNER_GABLE.x, GF + 0.4 + h / 2, CORNER_GABLE.z]} r={[0, CORNER_GABLE.yaw, 0]} frame={null} />
}
