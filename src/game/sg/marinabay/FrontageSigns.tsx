import { starbucksBay } from './frontageLayout'
import { Box } from '../../world/kit'
import { shakeDoor } from './terraceLayout'
import { BrewerkzBlinds, DiningTerraces } from './DiningTerraces'
import { StaticMerge } from '../../world/StaticMerge'
import { SignBoard } from '../kit'
import { tenantSign } from '../shopSigns'
import { ESPLANADE_FASCIA_Y, FULLERTON_FASCIA_Y } from './frontage'
import { MB } from './palette'
import { esplanadeIdentity, esplanadeOccupants, esplanadeShopUnits, occupants, shakeShackBay, shopUnits } from './shopUnits'

function ShakeShackPassage({ name }: { name: string }) {
  return (
    <group position={[shakeDoor.x, 0, shakeDoor.z]} rotation-y={shakeDoor.yaw}>
      <Box s={[shakeDoor.right - shakeDoor.left, 3.7, shakeDoor.depth]}
        p={[(shakeDoor.right + shakeDoor.left) / 2, 1.85, -shakeDoor.depth / 2]} c={MB.paneA} />
      {[[shakeDoor.left, -0.72], [0.72, shakeDoor.right]].map(([a, b]) => <group key={a} position-x={(a + b) / 2}>
        <Box s={[b - a, 2.45, 0.12]} p={[0, 1.225, 0.035]} c={MB.shackGreen} />
        <Box s={[b - a, 1.25, 0.12]} p={[0, 3.075, 0.035]} c={MB.slabA} />
      </group>)}
      <Box s={[1.4, 2.45, 0.04]} p={[0, 1.225, 0.025]} c={MB.kioskGlass} />
      <Box s={[0.04, 0.48, 0.08]} p={[0.49, 1.14, 0.1]} c={MB.handrail} />
      <SignBoard spec={{ en: name.toUpperCase(), fg: MB.shackLettering, bg: MB.shackGreen, style: 'fascia' }}
        p={[4.3, 1.84, 0.111]} w={5.5} h={0.66} frame={null} depth={0.01} />
    </group>
  )
}

export function FrontageSigns() {
  return <>
    <BrewerkzBlinds />
    <StaticMerge castShadow={false}>
      <DiningTerraces />

      {[
        { bays: shopUnits, tenants: occupants, y: FULLERTON_FASCIA_Y },
        { bays: esplanadeShopUnits, tenants: esplanadeOccupants, y: ESPLANADE_FASCIA_Y },
      ].flatMap(({ bays, tenants, y }) => bays.map(bay => {
        const spec = tenantSign(tenants.get(bay.key))
        if (spec && bay.key === shakeShackBay) {
          return <group key={bay.key}>
            <ShakeShackPassage name={spec.en} />
            <group position={[bay.x, y, bay.z]} rotation-y={bay.yaw}>
              {[Math.PI / 2, -Math.PI / 2].map((yaw, i) =>
                <SignBoard key={yaw} spec={spec} w={1.3} h={0.53} p={[bay.w / 2 - 0.55, 0, 0.65]}
                  r={[0, yaw, 0]} frame={i === 0 ? MB.mullion : null} />)}
              <SignBoard spec={{ ...spec, en: spec.en.toUpperCase(), fg: MB.signText, style: 'decal' }}
                w={2.4} h={0.36} p={[0, -1.5, 0.08]} frame={null} />
            </group>
          </group>
        }
        if (spec && bay.key === starbucksBay) {
          // At the north end of this bay, visible beyond the terrace in the March views.
          return <group key={bay.key} position={[bay.x, y, bay.z]} rotation-y={bay.yaw}>
            <SignBoard spec={{ en: spec.en.toUpperCase(), bg: MB.mask, fg: MB.signText, style: 'fascia' }}
              w={2.5} h={0.41} p={[bay.w * 0.28, -0.35, 0.09]} frame={null} />
          </group>
        }
        if (spec && bay.key === '407926390/4/1') {
          return <group key={bay.key} position={[bay.x, y, bay.z]} rotation-y={bay.yaw}>
            <SignBoard spec={{ en: spec.en.toUpperCase(), bg: MB.mask, fg: MB.signText, style: 'fascia' }}
              w={3.4} h={0.46} p={[0, 0, 0.07]} frame={null} />
            {[-Math.PI / 2, Math.PI / 2].map(yaw =>
              <SignBoard key={yaw} spec={{ en: spec.en.toUpperCase(), bg: MB.mosGreen, fg: MB.signText, style: 'fascia' }}
                w={1.18} h={0.49} p={[bay.w / 2 - 0.95, -0.15, 0.82]} r={[0, yaw, 0]} frame={null} />)}
          </group>
        }
        return spec && (
          <SignBoard
            key={bay.key}
            spec={spec}
            w={Math.min(bay.w - 0.2, 3.9)}
            h={0.52}
            p={[bay.x, y, bay.z]}
            r={[0, bay.yaw, 0]}
            frame={null}
          />
        )
      }))}
      {esplanadeIdentity.name && (
        <SignBoard
          spec={{ en: esplanadeIdentity.name, bg: MB.signBacking, fg: MB.signText }}
          w={12}
          h={1.72}
          p={[esplanadeIdentity.point[0], 5.8, esplanadeIdentity.point[1]]}
          r={[0, esplanadeIdentity.yaw, 0]}
          frame={null}
        />
      )}
    </StaticMerge>
  </>
}
