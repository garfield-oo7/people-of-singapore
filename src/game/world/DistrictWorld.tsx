'use client'

import { Fragment, useLayoutEffect, type ComponentType } from 'react'
import type { RoomDistrict } from '@shared/net/config'
import { isRoomDistrict, type DistrictId } from '../districts/registry'
import { prepareWalking } from '../nav'
import { useGame } from '../store'
import { Traffic } from '../traffic/Traffic'
import type { DistrictTraffic } from '../traffic/simulation'

type Scene = { World: ComponentType; traffic?: DistrictTraffic }

const scenes: Record<RoomDistrict, () => Promise<Scene>> = {
  raffles: () => Promise.all([import('../sg/raffles/World'), import('../sg/raffles/traffic')])
    .then(([{ RafflesWorld }, { rafflesTraffic }]) => ({ World: RafflesWorld, traffic: rafflesTraffic })),
  tanjongpagar: () => Promise.all([import('../sg/tanjongpagar/World'), import('../sg/tanjongpagar/traffic')])
    .then(([{ TanjongPagarWorld }, { tpTraffic }]) => ({ World: TanjongPagarWorld, traffic: tpTraffic })),
  marinabay: () => Promise.all([import('../sg/marinabay/World'), import('../sg/marinabay/traffic')])
    .then(([{ MarinaBayWorld }, { mbTraffic }]) => ({ World: MarinaBayWorld, traffic: mbTraffic })),
  eastcoastpark: () => import('../sg/eastcoastpark/World').then(({ EastCoastParkWorld }) => ({ World: EastCoastParkWorld })),
}

const downloads = new Map<RoomDistrict, { promise: Promise<Scene>; scene?: Scene }>()

export function loadDistrictScene(district: DistrictId): Promise<Scene> {
  if (!isRoomDistrict(district)) return Promise.reject(new Error(`No scene for ${district}`))
  let download = downloads.get(district)
  if (!download) {
    const promise = scenes[district]().then((scene) => {
      downloads.set(district, { promise, scene })
      return scene
    }, (error: unknown) => {
      downloads.delete(district)
      throw error
    })
    download = { promise }
    downloads.set(district, download)
  }
  return download.promise
}

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  const scene = isRoomDistrict(district) && downloads.get(district)?.scene
  useLayoutEffect(() => { prepareWalking(district) }, [district])
  if (!scene) throw new Error(`District scene not loaded: ${district}`)
  const { World, traffic } = scene
  return <Fragment key={district}><World />{traffic && <Traffic plan={traffic} />}</Fragment>
}
