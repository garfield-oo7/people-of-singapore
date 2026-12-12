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
  kampongglam: () => import('../sg/kampongglam/World').then(({ KampongGlamWorld }) => ({ World: KampongGlamWorld })),
  joochiat: () => import('../sg/joochiat/World').then(({ JooChiatWorld }) => ({ World: JooChiatWorld })),
  tiongbahru: () => import('../sg/tiongbahru/World').then(({ TiongBahruWorld }) => ({ World: TiongBahruWorld })),
  sentosa: () => import('../sg/sentosa/World').then(({ SentosaWorld }) => ({ World: SentosaWorld })),
}

const downloads = new Map<RoomDistrict, { promise: Promise<Scene>; scene?: Scene }>()

export function loadDistrictScene(district: DistrictId): Promise<Scene> {
  if (!isRoomDistrict(district)) return Promise.reject(new Error(`No scene for ${district}`))
  let download = downloads.get(district)
  if (!download) {
    let timer: ReturnType<typeof setTimeout>
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timed out loading ${district}`)), 30_000)
    })
    const promise = Promise.race([scenes[district](), deadline]).finally(() => clearTimeout(timer)).then((scene) => {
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

export function loadedDistrictScene(district: DistrictId) {
  return isRoomDistrict(district) ? downloads.get(district)?.scene : undefined
}

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld({ scene }: { scene: Scene }) {
  const district = useGame((s) => s.district)
  useLayoutEffect(() => { prepareWalking(district) }, [district])
  const { World, traffic } = scene
  return <Fragment key={district}><World />{traffic && <Traffic plan={traffic} />}</Fragment>
}
