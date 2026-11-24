'use client'

import { useLayoutEffect } from 'react'
import { prepareWalking } from '../nav'
import { useGame } from '../store'
import { RafflesWorld } from '../sg/raffles/World'
import { TanjongPagarWorld } from '../sg/tanjongpagar/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  useLayoutEffect(() => { prepareWalking(district) }, [district])
  if (district === 'raffles') return <RafflesWorld key="raffles" />
  return <TanjongPagarWorld key="tanjongpagar" />
}
