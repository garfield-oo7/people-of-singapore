import { StaticMerge } from '../../world/StaticMerge'
import { SignBoard } from '../kit'
import { tenantSign } from '../shopSigns'
import { ESPLANADE_FASCIA_Y, FULLERTON_FASCIA_Y } from './frontage'
import { MB } from './palette'
import { esplanadeIdentity, esplanadeOccupants, esplanadeShopUnits, occupants, shopUnits } from './shopUnits'

export function FrontageSigns() {
  return (
    <StaticMerge castShadow={false}>
      {[
        { bays: shopUnits, tenants: occupants, y: FULLERTON_FASCIA_Y },
        { bays: esplanadeShopUnits, tenants: esplanadeOccupants, y: ESPLANADE_FASCIA_Y },
      ].flatMap(({ bays, tenants, y }) => bays.map(bay => {
        const spec = tenantSign(tenants.get(bay.key))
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
  )
}
