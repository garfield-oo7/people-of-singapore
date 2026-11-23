'use client'

import { TanjongPagarWorld } from '../sg/tanjongpagar/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  return <TanjongPagarWorld key="tanjongpagar" />
}
