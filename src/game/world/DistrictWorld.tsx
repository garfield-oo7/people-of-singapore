'use client'

import { useLayoutEffect } from 'react'
import { prepareWalking } from '../nav'
import { useGame } from '../store'
import { mbTraffic } from '../sg/marinabay/traffic'
import { MarinaBayWorld } from '../sg/marinabay/World'
import { RafflesWorld } from '../sg/raffles/World'
import { rafflesTraffic } from '../sg/raffles/traffic'
import { Traffic } from '../traffic/Traffic'
import { tpTraffic } from '../sg/tanjongpagar/traffic'
import { TanjongPagarWorld } from '../sg/tanjongpagar/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  useLayoutEffect(() => { prepareWalking(district) }, [district])
  if (district === 'marinabay') return <><MarinaBayWorld /><Traffic key="marinabay-traffic" plan={mbTraffic} /></>
  if (district === 'raffles') return <><RafflesWorld key="raffles" /><Traffic key="raffles-traffic" plan={rafflesTraffic} /></>
  return <><TanjongPagarWorld key="tanjongpagar" /><Traffic key="tanjongpagar-traffic" plan={tpTraffic} /></>
}
