import type { PlaceKind } from '../../travel/target'
import type { Plot } from './layout'

type BusinessKind = Extract<PlaceKind, 'shop' | 'food' | 'cafe' | 'bar'>
type Front = { x: number; z: number; yaw: number; width: number; awning: number }

/** One surveyed frontage drives both the painted sign and a stop outside the awning. */
export function shop(key: string, name: string, kind: BusinessKind, front: Front, setback = 2.25) {
  const { x, z, yaw } = front
  return {
    front,
    stop: {
      key,
      name,
      kind,
      rank: 30,
      x: x + Math.sin(yaw) * setback,
      z: z + Math.cos(yaw) * setback,
      arrivalLookAt: { x, z },
    },
  }
}
export type Shop = ReturnType<typeof shop>

/** Snap the projected address along the street to the centre of a modelled bay. */
export function bay(b: Plot, along: number): Front {
  const { x0, x1, z0, z1, yaw } = b
  const side = Math.abs(Math.sin(yaw)) > 0.5
  const start = side ? z0 : x0
  const width = ((side ? z1 : x1) - start) / b.units
  const centre = start + (Math.floor((along - start) / width) + 0.5) * width
  return {
    x: side ? (Math.sin(yaw) > 0 ? x1 : x0) : centre,
    z: side ? centre : (Math.cos(yaw) > 0 ? z1 : z0),
    width,
    yaw,
    awning: b.kind === 'flat' ? 1.37 : 1.09,
  }
}
