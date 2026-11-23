'use client'

import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { C } from '@/lib/palette'
import { fontVar, useFontsReady } from '../../textures'
import type { SgSign } from '../textures'
import { GF, KOPI_GABLE, KOPITIAM } from './layout'

// The kopitiam's own coffee advertisement, hand-painted on its blank gable (TP-1's mural, moved onto
// this kopitiam and painted with its name). All artwork and lettering belong to the fictional shop.

function paint(sign: SgSign) {
  const W = 1280
  const H = 416
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = C.WALL_BUTTER
  g.fillRect(0, 0, W, H)
  g.strokeStyle = C.RAIL_GREEN
  g.lineWidth = 8
  g.strokeRect(13, 13, W - 26, H - 26)
  g.lineWidth = 2
  g.strokeRect(23, 23, W - 46, H - 46)
  const fill = (path: string, color: string) => {
    g.fillStyle = color
    g.fill(new Path2D(path))
  }
  // a coffee cup on a footed saucer, steam rising
  fill('M68 299 Q237 281 434 302 Q410 334 259 341 Q108 337 68 299Z', C.ROOF_TILE)
  fill('M331 177 Q438 137 416 216 Q399 256 336 258 L341 238 Q380 237 391 206 Q402 175 342 196Z', C.RAIL_GREEN)
  fill('M106 162 Q203 189 352 160 Q349 261 293 290 Q224 313 153 280 Q113 243 106 162Z', C.WALL_WHITE)
  fill('M107 165 Q225 124 350 161 Q269 200 107 165Z', C.TRUNK)
  g.strokeStyle = C.RAIL_GREEN
  g.lineWidth = 8
  g.stroke(new Path2D('M118 194 Q231 222 341 185 M151 268 Q222 306 306 270'))
  g.lineWidth = 5
  g.strokeStyle = C.WALL_WHITE
  g.stroke(new Path2D('M181 144 Q212 124 192 99 Q175 78 204 56 M235 144 Q257 130 247 116 Q226 95 250 76'))
  const zh = fontVar('--font-zh')
  const display = fontVar('--font-display')
  const body = fontVar('--font-body')
  g.textAlign = 'center'
  g.fillStyle = C.SIGN_RED
  g.font = `700 84px ${zh}`
  if (sign.zh) g.fillText([...sign.zh].join(' '), 835, 130, 693)
  g.fillStyle = C.RAIL_GREEN
  g.font = `italic 800 92px ${display}`
  g.fillText(sign.en, 840, 236, 703)
  g.fillStyle = C.TRUNK
  g.font = `600 30px ${body}`
  g.fillText('KOPI  ·  TEH  ·  KAYA TOAST  ·  HALF-BOILED EGGS', 840, 300, 690)
  g.font = `700 30px ${zh}`
  g.fillText('咖啡  ·  茶  ·  咖椰吐司', 840, 350, 690)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function Mural({ sign }: { sign: SgSign }) {
  useFontsReady()
  const map = useMemo(() => paint(sign), [sign])
  useEffect(() => () => map.dispose(), [map])
  const top = KOPITIAM.eave - 0.5
  const bottom = GF + 0.4
  const w = Math.min(KOPI_GABLE.w - 0.6, ((top - bottom) * 1280) / 416)
  return (
    <mesh position={[KOPI_GABLE.x, (top + bottom) / 2, KOPI_GABLE.z]} rotation={[0, KOPI_GABLE.yaw, 0]} receiveShadow>
      <planeGeometry args={[w, (w * 416) / 1280]} />
      <meshStandardMaterial map={map} roughness={0.97} />
    </mesh>
  )
}
