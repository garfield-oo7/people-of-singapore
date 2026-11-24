import { SignBoard } from '../kit'
import type { SgSign } from '../textures'
import { GF, KOPI_GABLE, KOPITIAM } from './layout'

export function Mural({ sign }: { sign: SgSign }) {
  const h = KOPITIAM.eave - GF - 0.9
  return <SignBoard spec={sign} w={Math.min(KOPI_GABLE.w - 0.6, h * 3.1)} h={h}
    p={[KOPI_GABLE.x, GF + 0.4 + h / 2, KOPI_GABLE.z]} r={[0, KOPI_GABLE.yaw, 0]} frame={null} />
}
