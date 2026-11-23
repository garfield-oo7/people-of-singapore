'use client'

import { useGame } from '../store'
import { World as TanjongPagarWorld } from './World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  return <TanjongPagarWorld key="tanjongpagar" />
}
