'use client'

import { useGame } from '../store'
import { World as TanjongPagarWorld } from './World'
import { TiongBahruWorld } from '../districts/tiongbahru/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'tiongbahru') return <TiongBahruWorld key="tiongbahru" />
  return <TanjongPagarWorld key="tanjongpagar" />
}
