'use client'

import * as THREE from 'three'
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { C } from '@/lib/palette'
import { canopyGeo, plane } from '../geometry'
import { lampMat, leafMat, lights, mat, roomGlassMat } from '../materials'
import { rng, useFontsReady } from '../textures'
import { Box, Cyl, Door, Shutter, type V3 } from '../world/kit'
import type { Pt } from './osm'
import { louvreTex, signAtlas, signCell, tileTex, type SgSign } from './textures'

// Singapore street forms, built from the kit's bevelled pieces (design.md §6.1).

const INK = '#2B2F45'

// --- signs ---------------------------------------------------------------------------------------

let signMaterial: THREE.MeshStandardMaterial | null = null
/** Every sign shares one material over one atlas; at night the boards glow a little (lightboxes, lit fascias). */
function signMat() {
  const map = signAtlas()
  return (signMaterial ??= new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: '#FFFFFF', emissiveMap: map, emissiveIntensity: 0 }))
}
export function SignGlow() {
  useFrame(() => {
    if (signMaterial) signMaterial.emissiveIntensity = lights.value * 0.55
  })
  return null
}

const signGeos = new Map<string, THREE.PlaneGeometry>()
function signGeo(w: number, h: number, uv: [number, number, number, number]) {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${uv.join(',')}`
  let g = signGeos.get(key)
  if (!g) {
    g = new THREE.PlaneGeometry(w, h)
    const [u0, v0, u1, v1] = uv
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2))
    signGeos.set(key, g)
  }
  return g
}

/** A painted board facing local +Z. */
export function SignBoard({ spec, w, h, p, r, frame = INK, depth = 0.1 }: { spec: SgSign; w: number; h: number; p: V3; r?: V3; frame?: string | null; depth?: number }) {
  useFontsReady()
  const uv = useMemo(() => signCell(spec), [spec])
  const material = signMat()
  return (
    <group position={p} rotation={r}>
      {frame && <Box s={[w + 0.12, h + 0.12, depth]} c={frame} rough={0.6} grade={false} />}
      <mesh geometry={signGeo(w, h, uv)} material={material} position={[0, 0, depth / 2 + 0.006]} />
    </group>
  )
}

// --- windows and shutters ----------------------------------------------------------------------

const louvres = new Map<string, THREE.MeshStandardMaterial>()
const louvreMat = (c: string) => {
  let m = louvres.get(c)
  if (!m) louvres.set(c, (m = new THREE.MeshStandardMaterial({ map: louvreTex(), color: c, roughness: 0.8 })))
  return m
}

const arches = new Map<string, { glass: THREE.BufferGeometry; ring: THREE.BufferGeometry }>()
/** A half-round fanlight and its moulding, for an arch-headed window w wide. */
function archGeo(w: number) {
  const k = w.toFixed(2)
  let a = arches.get(k)
  if (!a) arches.set(k, (a = { glass: new THREE.CircleGeometry(w / 2, 12, 0, Math.PI), ring: new THREE.RingGeometry(w / 2, w / 2 + 0.14, 12, 1, 0, Math.PI) }))
  return a
}

let winN = 0
/**
 * A tall French window with timber louvred shutters folded back against the wall. Local +Z = out.
 * Arched: a half-round fanlight under a moulded arch instead of the flat plaster hood.
 */
export function ShutterWindow({ p, w = 1.0, h = 2.1, color, frame, closed = false, arched = false }: { p: V3; w?: number; h?: number; color: string; frame: string; closed?: boolean; arched?: boolean }) {
  const glass = useMemo(() => {
    const n = winN++
    const r = Math.abs(Math.sin(n * 91.7 + 17.3) * 43758.5453) % 1
    return r < 0.45 ? roomGlassMat('warm') : r < 0.6 ? roomGlassMat('tube') : mat(C.GLASS, { rough: 0.15, metal: 0.4, grade: false })
  }, [])
  const lm = louvreMat(color)
  const t = 0.12
  return (
    <group position={p}>
      <Box s={[w + t * 2, t, 0.16]} p={[0, h / 2 + t / 2, 0.06]} c={frame} />
      <Box s={[t, h, 0.16]} p={[-w / 2 - t / 2, 0, 0.06]} c={frame} />
      <Box s={[t, h, 0.16]} p={[w / 2 + t / 2, 0, 0.06]} c={frame} />
      <Box s={[w + 0.4, 0.1, 0.3]} p={[0, -h / 2 - 0.05, 0.12]} c={frame} />
      <mesh geometry={plane(w, h)} material={glass} position={[0, 0, 0.01]} />
      {closed ? (
        <>
          <Box s={[w / 2 - 0.02, h - 0.04, 0.05]} p={[-w / 4, 0, 0.05]} material={lm} />
          <Box s={[w / 2 - 0.02, h - 0.04, 0.05]} p={[w / 4, 0, 0.05]} material={lm} />
        </>
      ) : (
        <>
          <Box s={[w / 2, h - 0.04, 0.05]} p={[-w / 2 - t - w / 4 - 0.02, 0, 0.05]} material={lm} />
          <Box s={[w / 2, h - 0.04, 0.05]} p={[w / 2 + t + w / 4 + 0.02, 0, 0.05]} material={lm} />
        </>
      )}
      {arched ? (
        <>
          <mesh geometry={archGeo(w).glass} material={glass} position={[0, h / 2 + 0.12, 0.01]} />
          <mesh geometry={archGeo(w).ring} material={mat(frame)} position={[0, h / 2 + 0.12, 0.15]} />
          <Box s={[0.18, 0.22, 0.2]} p={[0, h / 2 + 0.12 + w / 2 + 0.2, 0.1]} c={C.WALL_WHITE} />
        </>
      ) : (
        // plaster fanlight hood
        <Box s={[w + 0.5, 0.36, 0.18]} p={[0, h / 2 + 0.36, 0.08]} c={frame} radius={0.08} />
      )}
      {/* glazed lozenge tile in the spandrel under the sill */}
      <mesh geometry={plane(0.34, 0.34)} material={mat(C.WALL_WHITE)} position={[0, -h / 2 - 0.42, 0.012]} rotation={[0, 0, Math.PI / 4]} />
      <mesh geometry={plane(0.17, 0.17)} material={mat(color)} position={[0, -h / 2 - 0.42, 0.02]} rotation={[0, 0, Math.PI / 4]} />
    </group>
  )
}

const tileGeos = new Map<string, THREE.BufferGeometry>()
/** A horizontal tiled floor (w × d), tiles 0.6 m. */
export function TileFloor({ w, d, p }: { w: number; d: number; p: V3 }) {
  const geo = useMemo(() => {
    const k = `${w.toFixed(2)}|${d.toFixed(2)}`
    let g = tileGeos.get(k)
    if (!g) {
      g = new THREE.PlaneGeometry(w, d)
      g.rotateX(-Math.PI / 2)
      const uv = g.getAttribute('uv') as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.6), uv.getY(i) * (d / 0.6))
      tileGeos.set(k, g)
    }
    return g
  }, [w, d])
  return <mesh geometry={geo} material={tileMat()} position={p} receiveShadow />
}
let tiles: THREE.MeshStandardMaterial | null = null
const tileMat = () => (tiles ??= new THREE.MeshStandardMaterial({ map: tileTex(), roughness: 0.55 }))

// --- the shophouse facade ----------------------------------------------------------------------

export type ShopFront = 'glass' | 'pintu' | 'shutter' | 'open'

export type FacadeSpec = {
  width: number
  levels: number
  /** ground-floor and upper-floor heights, five-foot way depth */
  gf: number
  uf: number
  arc: number
  wall: string
  trim: string
  shutter: string
  front: ShopFront
  sign: SgSign | null
  seed: number
}

/**
 * The street face of a shophouse in its facade frame (x along the front 0..width, +z out to the street).
 * The body walls come from the footprint; this adds the five-foot way, the shopfront, the louvred
 * upper windows, pilasters and cornices.
 */
export function ShophouseFacade({ s }: { s: FacadeSpec }) {
  const { width: W, gf, uf, arc, trim, levels } = s
  const r = rng(s.seed)
  const eave = gf + (levels - 1) * uf
  const nWin = W > 5.2 ? 3 : W > 3.2 ? 2 : 1
  const els: React.ReactNode[] = []
  let k = 0
  // five-foot way: columns at both party walls, tiled floor, beam over the opening
  for (const x of [0.28, W - 0.28]) {
    els.push(
      <group key={k++} position={[x, 0, -0.28]}>
        <Box s={[0.5, gf, 0.5]} p={[0, gf / 2, 0]} c={trim} />
        <Box s={[0.66, 0.22, 0.66]} p={[0, 0.26, 0]} c={C.CONCRETE_AGED} />
        <Box s={[0.66, 0.2, 0.66]} p={[0, gf - 0.55, 0]} c={trim} />
      </group>,
    )
  }
  els.push(<TileFloor key={k++} w={W - 0.2} d={arc - 0.05} p={[W / 2, 0.165, -arc / 2]} />)
  els.push(<Box key={k++} s={[W, 0.7, 0.3]} p={[W / 2, gf - 0.2, -0.1]} c={trim} />)
  if (s.sign) els.push(<SignBoard key={k++} spec={s.sign} w={Math.min(W - 0.9, 5.6)} h={0.62} p={[W / 2, gf - 0.92, 0.04]} frame={INK} depth={0.08} />)
  // shopfront at the back of the five-foot way
  const sf = -arc
  if (s.front === 'glass') {
    els.push(<Box key={k++} s={[W - 0.6, 0.35, 0.12]} p={[W / 2, 3.0, sf + 0.06]} c={INK} />)
    const panes = Math.max(2, Math.round((W - 0.8) / 1.4))
    const pw = (W - 0.8) / panes
    for (let i = 0; i < panes; i++) {
      const cx = 0.4 + (i + 0.5) * pw
      els.push(<GlassPane key={k++} p={[cx, 1.55, sf + 0.02]} w={pw - 0.12} h={2.6} warm={i % 2 === 0} />)
      els.push(<Box key={k++} s={[0.08, 2.75, 0.12]} p={[0.4 + i * pw, 1.55, sf + 0.06]} c={INK} />)
    }
  } else if (s.front === 'pintu') {
    // centre doorway with pintu pagar half-doors, barred windows either side
    els.push(<Door key={k++} p={[W / 2, 0.15, sf]} w={1.5} h={2.6} c={C.WOOD} frame={trim} />)
    els.push(<Box key={k++} s={[0.66, 1.2, 0.06]} p={[W / 2 - 0.38, 1.25, sf + 0.4]} r={[0, 0.5, 0]} c={s.shutter} rough={0.7} />)
    els.push(<Box key={k++} s={[0.66, 1.2, 0.06]} p={[W / 2 + 0.38, 1.25, sf + 0.4]} r={[0, -0.5, 0]} c={s.shutter} rough={0.7} />)
    for (const x of [W * 0.2, W * 0.8]) {
      if (W < 4) break
      els.push(<GlassPane key={k++} p={[x, 1.7, sf + 0.02]} w={0.9} h={1.3} warm />)
      for (let b = -2; b <= 2; b++) els.push(<Box key={k++} s={[0.04, 1.3, 0.04]} p={[x + b * 0.18, 1.7, sf + 0.08]} c={C.GRILLE} grade={false} shadow={false} />)
    }
  } else if (s.front === 'shutter') {
    els.push(<Shutter key={k++} p={[W / 2, 1.55 + (r() < 0.5 ? 0.6 : 0), sf + 0.04]} w={W - 0.9} h={r() < 0.5 ? 1.9 : 2.9} />)
    els.push(<GlassPane key={k++} p={[W / 2, 1.4, sf + 0.01]} w={W - 0.9} h={2.6} warm />)
  }
  // a striped canvas awning over the five-foot way on some units
  if (r() < 0.2) {
    const n = Math.max(6, Math.round(W / 0.45))
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? C.WALL_WHITE : s.shutter
      els.push(<Box key={k++} s={[W / n + 0.01, 0.06, 1.05]} p={[(W * (i + 0.5)) / n, gf + 0.05, 0.5]} r={[0.23, 0, 0]} c={c} grade={false} />)
      els.push(<Box key={k++} s={[W / n, 0.2, 0.05]} p={[(W * (i + 0.5)) / n, gf - 0.15, 1.02]} c={c} grade={false} shadow={false} />)
    }
  }
  // upper floors
  const arched = r() < 0.6
  for (let f = 1; f < levels; f++) {
    const y0 = gf + (f - 1) * uf
    els.push(<Box key={k++} s={[W + 0.06, 0.24, 0.3]} p={[W / 2, y0 + 0.02, 0.1]} c={trim} />)
    const closed = r() < 0.3
    for (let i = 0; i < nWin; i++) {
      const x = (W * (i + 0.5)) / nWin
      const w = nWin === 3 ? Math.min(0.85, W / 7.2) : 1.0
      els.push(<ShutterWindow key={k++} p={[x, y0 + (arched ? 1.5 : 1.65), 0]} w={w} h={arched ? 1.8 : 2.0} color={s.shutter} frame={trim} closed={closed && i !== 1} arched={arched} />)
    }
    if (r() < 0.25) els.push(<Box key={k++} s={[0.8, 0.5, 0.32]} p={[W * 0.5, y0 + 0.55, 0.18]} c="#ECE8E0" rough={0.55} grade={false} />)
  }
  // pilasters and the eave cornice
  if (levels > 1) {
    for (const x of [0.16, W - 0.16]) {
      els.push(<Box key={k++} s={[0.32, eave - gf, 0.2]} p={[x, gf + (eave - gf) / 2, 0.08]} c={trim} />)
      // a white fillet down the pilaster, with a capital under the cornice
      els.push(<mesh key={k++} geometry={plane(0.12, eave - gf - 0.6)} material={mat(C.WALL_WHITE)} position={[x, gf + (eave - gf - 0.6) / 2 + 0.1, 0.185]} />)
      els.push(<Box key={k++} s={[0.44, 0.2, 0.3]} p={[x, eave - 0.4, 0.12]} c={C.WALL_WHITE} />)
    }
  }
  els.push(<Box key={k++} s={[W + 0.1, 0.4, 0.5]} p={[W / 2, eave - 0.05, 0.16]} c={trim} />)
  // red lanterns at some doors
  if (r() < 0.3) {
    for (const x of [W * 0.3, W * 0.7]) {
      els.push(<Cyl key={k++} rt={0.2} rb={0.2} h={0.42} p={[x, gf - 1.4, -arc * 0.45]} c={C.SIGN_RED} rough={0.6} grade={false} />)
      els.push(<Cyl key={k++} rt={0.12} h={0.06} p={[x, gf - 1.16, -arc * 0.45]} c={C.KERB_YELLOW} grade={false} shadow={false} />)
    }
  }
  return <>{els}</>
}

function GlassPane({ p, w, h, warm }: { p: V3; w: number; h: number; warm?: boolean }) {
  return <mesh geometry={plane(w, h)} material={warm ? roomGlassMat('warm') : roomGlassMat('tube')} position={p} />
}

// --- street furniture ----------------------------------------------------------------------------

/** Singapore bus shelter: a long flat roof on posts, back glass, a perforated bench and the stop plate. Local +Z faces the road. */
export function BusShelter({ code, name }: { code: string; name: string }) {
  const L = 8.4
  const D = 2.1
  return (
    <group>
      <Box s={[L, 0.18, D + 0.5]} p={[0, 2.85, 0.15]} c={C.STEEL} metal={0.3} rough={0.45} />
      <Box s={[L + 0.05, 0.42, 0.14]} p={[0, 2.7, D / 2 + 0.42]} c={INK} rough={0.5} />
      {[-L / 2 + 0.4, -L / 6, L / 6, L / 2 - 0.4].map((x) => (
        <Box key={x} s={[0.14, 2.8, 0.14]} p={[x, 1.4, -D / 2 + 0.15]} c={C.GRILLE} metal={0.4} rough={0.5} grade={false} />
      ))}
      {[-L / 3, 0, L / 3].map((x) => (
        <mesh key={x} position={[x, 1.45, -D / 2 + 0.08]} material={mat(C.GLASS, { rough: 0.1, metal: 0.4, grade: false })}>
          <planeGeometry args={[L / 3 - 0.2, 2.1]} />
        </mesh>
      ))}
      <Box s={[4.2, 0.08, 0.5]} p={[-1.2, 0.62, -D / 2 + 0.55]} c={C.STEEL} metal={0.4} rough={0.4} />
      {[-3, 0.6].map((x) => (
        <Box key={x} s={[0.08, 0.6, 0.45]} p={[x, 0.32, -D / 2 + 0.55]} c={C.GRILLE} grade={false} />
      ))}
      {/* route board */}
      <Box s={[1.4, 1.9, 0.12]} p={[2.9, 1.25, -D / 2 + 0.25]} c="#ECE8E0" rough={0.5} grade={false} />
      <SignBoard spec={{ en: name, sub: 'BUS STOP', bg: INK, fg: '#FFF6E5' }} w={3.6} h={0.36} p={[-1.6, 2.7, D / 2 + 0.5]} frame={null} depth={0.02} />
      {/* the stop pole at the kerb with its number plate */}
      <group position={[L / 2 + 0.6, 0, D / 2 + 0.2]}>
        <Cyl rt={0.06} h={3.2} p={[0, 1.6, 0]} c={C.STEEL} metal={0.5} rough={0.4} grade={false} />
        <SignBoard spec={{ en: code, zh: 'BUS STOP', bg: '#FFFFFF', fg: INK, style: 'plate' }} w={0.9} h={0.6} p={[0, 2.85, 0.08]} frame={C.STEEL} depth={0.04} />
      </group>
    </group>
  )
}

/** An MRT entrance canopy over a stair: glass sides, a curved metal roof, a pylon with generic "MRT" lettering. Local +Z = the open end. */
export function MrtEntrance() {
  const W = 4.6
  const L = 9
  const H = 3.4
  const glass = mat('#7FA3BE', { rough: 0.1, metal: 0.4, grade: false })
  const steps = Array.from({ length: 12 }, (_, i) => i)
  return (
    <group>
      {/* the stair going down, seen through the opening */}
      <Box s={[W - 0.6, 0.2, L - 1]} p={[0, 0.06, -0.5]} c={C.CONCRETE_AGED} shadow={false} />
      {steps.map((i) => (
        <Box key={i} s={[W - 0.8, 0.12, 0.34]} p={[0, 0.17 - i * 0.012, L / 2 - 1.6 - i * 0.6]} c={i % 2 ? '#C9C2B4' : '#B8B0A0'} grade={false} shadow={false} />
      ))}
      <Box s={[W - 0.7, 0.05, L - 2.2]} p={[0, 0.17, -1.2]} c="#3A3D46" grade={false} shadow={false} />
      {/* side walls: glass on a stone plinth */}
      {[-1, 1].map((sd) => (
        <group key={sd} position={[(sd * W) / 2, 0, 0]}>
          <Box s={[0.3, 1.0, L]} p={[0, 0.5, 0]} c={C.CONCRETE_WARM} />
          <mesh position={[sd * 0.02, 2.2, 0]} rotation={[0, (sd * Math.PI) / 2, 0]} material={glass}>
            <planeGeometry args={[L, 2.4]} />
          </mesh>
          {[-L / 2 + 0.2, 0, L / 2 - 0.2].map((z) => (
            <Box key={z} s={[0.16, H, 0.16]} p={[0, H / 2, z]} c={C.STEEL} metal={0.4} rough={0.4} grade={false} />
          ))}
        </group>
      ))}
      <Box s={[W, 2.4, 0.3]} p={[0, 2.2, -L / 2]} c={C.CONCRETE_WARM} />
      {/* curved roof: a shallow vault of slats */}
      {Array.from({ length: 7 }, (_, i) => {
        const a = (i - 3) * 0.16
        return <Box key={i} s={[W / 6.2, 0.14, L + 0.8]} p={[Math.sin(a) * 4.6, H + Math.cos(a) * 0.6 - 0.6 + 0.12, 0]} r={[0, 0, -a]} c={C.STEEL} metal={0.35} rough={0.4} />
      })}
      <Box s={[W + 0.4, 0.3, 0.3]} p={[0, H + 0.05, L / 2 + 0.35]} c={INK} />
      <SignBoard spec={{ en: 'TANJONG PAGAR', zh: '丹戎巴葛', bg: INK, fg: '#FFF6E5' }} w={3.6} h={0.5} p={[0, H - 0.35, L / 2 + 0.2]} frame={null} depth={0.03} />
      {/* pylon */}
      <group position={[W / 2 + 1.2, 0, L / 2 - 0.5]}>
        <Box s={[0.9, 4.6, 0.5]} p={[0, 2.3, 0]} c={INK} rough={0.5} />
        <SignBoard spec={{ en: 'MRT', bg: C.SIGN_RED, fg: '#FFF6E5', style: 'light' }} w={0.76} h={0.6} p={[0, 4.0, 0.27]} frame={null} depth={0.02} />
        <SignBoard spec={{ en: 'MRT', bg: C.SIGN_RED, fg: '#FFF6E5', style: 'light' }} w={0.76} h={0.6} p={[0, 4.0, -0.27]} r={[0, Math.PI, 0]} frame={null} depth={0.02} />
        <SignBoard spec={{ en: 'TANJONG PAGAR', zh: '丹戎巴葛', bg: '#FFFFFF', fg: INK, style: 'plate' }} w={0.8} h={1.0} p={[0, 2.9, 0.27]} frame={null} depth={0.02} />
      </group>
    </group>
  )
}

/** Belisha beacon: black-and-white pole, amber globe (lit at night). */
export function Beacon() {
  return (
    <group>
      {Array.from({ length: 6 }, (_, i) => (
        <Cyl key={i} rt={0.07} h={0.45} p={[0, 0.25 + i * 0.45, 0]} c={i % 2 ? '#F3EDE1' : C.KERB_BLACK} rough={0.5} grade={false} />
      ))}
      <mesh position={[0, 2.95, 0]} material={beaconMat()}>
        <sphereGeometry args={[0.22, 16, 12]} />
      </mesh>
    </group>
  )
}
let beacon: THREE.MeshStandardMaterial | null = null
const beaconMat = () => (beacon ??= new THREE.MeshStandardMaterial({ color: '#F2B230', roughness: 0.35, emissive: '#FFB020', emissiveIntensity: 0.25 }))

/** Concrete bollard with a reflective band. */
export function Bollard({ p }: { p: V3 }) {
  return (
    <group position={p}>
      <Cyl rt={0.13} rb={0.15} h={0.9} p={[0, 0.45, 0]} c={C.CONCRETE_WARM} />
      <Cyl rt={0.135} h={0.1} p={[0, 0.72, 0]} c={C.KERB_YELLOW} grade={false} shadow={false} />
    </group>
  )
}

/** Tall LED street lamp; the arm reaches over the road along local +Z. */
export function StreetLamp() {
  return (
    <group>
      <Cyl rt={0.09} rb={0.14} h={8.6} p={[0, 4.3, 0]} c="#9CA3AB" metal={0.45} rough={0.45} grade={false} />
      <Box s={[0.1, 0.1, 1.9]} p={[0, 8.45, 0.9]} r={[0.12, 0, 0]} c="#9CA3AB" metal={0.45} rough={0.45} grade={false} />
      <Box s={[0.4, 0.13, 0.8]} p={[0, 8.3, 1.85]} material={lampMat()} />
    </group>
  )
}

/** Lamps and beacons follow the night. */
export function NightLights() {
  useFrame(() => {
    const on = lights.value
    lampMat().emissiveIntensity = on * 7
    beaconMat().emissiveIntensity = 0.25 + on * 2.2
  })
  return null
}

const poolVert = 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'
const poolFrag =
  'uniform float night; varying vec2 q; void main(){ float a = max(0., 1. - dot(q, q)); gl_FragColor = vec4(1., .886, .69, night * .3 * a * a); }'

/** Every warm pool under the street lamps in one draw; the night clock fades them in. */
export function LampPools({ at, r }: { at: readonly Pt[]; r: number }) {
  const geo = useMemo(() => {
    const xyz: number[] = []
    const uv: number[] = []
    for (const [x, z] of at)
      for (const [u, v] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
        xyz.push(x + u * r, 0.03, z + v * r)
        uv.push(u, v)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    return g
  }, [at, r])
  const material = useMemo(
    () => new THREE.ShaderMaterial({ uniforms: { night: lights }, vertexShader: poolVert, fragmentShader: poolFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  )
  useEffect(() => () => (geo.dispose(), material.dispose()), [geo, material])
  return <mesh geometry={geo} material={material} renderOrder={1} frustumCulled={false} />
}

/** Street-name blade on a post, as in the conservation areas: green plate, the name in Chinese over English. */
export function StreetName({ en, zh }: { en: string; zh: string }) {
  const spec: SgSign = { en, zh, bg: C.RAIL_GREEN, fg: C.WALL_WHITE, style: 'plate' }
  return (
    <group>
      <Cyl rt={0.045} h={3.1} p={[0, 1.55, 0]} c={C.STEEL} metal={0.5} rough={0.4} grade={false} />
      <SignBoard spec={spec} w={1.6} h={0.5} p={[0, 2.85, 0]} frame={C.WALL_WHITE} depth={0.04} />
      <SignBoard spec={spec} w={1.6} h={0.5} p={[0, 2.85, -0.002]} r={[0, Math.PI, 0]} frame={null} depth={0.04} />
    </group>
  )
}

/** A city bus pulled in at a stop, long axis along local Z, front at +Z. */
export function CityBus() {
  return (
    <group>
      <Box s={[2.4, 2.4, 10]} p={[0, 1.62, 0]} c={C.WALL_MINT} />
      <Box s={[2.44, 1.1, 9.8]} p={[0, 2.16, 0]} c={C.GLASS} rough={0.2} />
      <Box s={[2.38, 0.27, 9.9]} p={[0, 2.92, 0]} c={C.KOTA} />
      <Box s={[1.55, 0.26, 2.7]} p={[0, 3.12, -1]} c={C.STEEL} />
      <Box s={[2.14, 0.85, 0.07]} p={[0, 2.28, 5.0]} c={C.GLASS} rough={0.2} />
      <SignBoard spec={{ en: '80  CITY', zh: '市区', bg: C.GRILLE, fg: C.WALL_BUTTER, style: 'light' }} w={1.6} h={0.42} p={[0, 2.5, 5.0]} frame={null} depth={0.04} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box s={[0.07, 0.19, 9.5]} p={[side * 1.2, 0.96, 0]} c={C.RAIL_GREEN} grade={false} />
          {[-3.1, 3.1].map((v) => (
            <Cyl key={v} rt={0.5} h={0.3} p={[side * 1.08, 0.5, v]} r={[0, 0, Math.PI / 2]} c={C.GRILLE} />
          ))}
          <Box s={[0.35, 0.2, 0.06]} p={[side * 0.89, 0.92, 5.0]} c={C.SIGN_RED} grade={false} />
        </group>
      ))}
    </group>
  )
}

/** Angsana: a broad, flat, drooping crown on a short buttressed trunk. */
export function Angsana({ p, s = 1, seed }: { p: V3; s?: number; seed: number }) {
  const geo = useMemo(() => {
    const r = rng(seed)
    const b: number[][] = []
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + r() * 0.3
      const rad = 3.6 + r() * 1.0
      b.push([Math.cos(a) * rad, 5.0 + r() * 0.5, Math.sin(a) * rad, 1.6 + r() * 0.5])
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + r()
      b.push([Math.cos(a) * 1.8, 5.9 + r() * 0.3, Math.sin(a) * 1.8, 1.9])
    }
    return canopyGeo(b, { seed, deep: C.LEAF_DEEP, mid: C.LEAF_MID, light: C.LEAF_LIGHT, flower: C.KERB_YELLOW, flowerAmt: 0.05, flat: 0.45 })
  }, [seed])
  return (
    <group position={p} scale={s}>
      <Cyl rt={0.28} rb={0.5} h={4.8} p={[0, 2.4, 0]} c={C.TRUNK} rough={0.9} />
      {[0, 2.1, 4.2].map((a) => (
        <Cyl key={a} rt={0.12} rb={0.05} h={2.6} p={[Math.sin(a) * 0.9, 4.6, Math.cos(a) * 0.9]} r={[Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6]} c={C.TRUNK} rough={0.9} />
      ))}
      <mesh geometry={geo} material={leafMat()} castShadow receiveShadow />
    </group>
  )
}

/** Covered linkway between two points: posts and a flat roof with a shallow fall. */
export function Linkway({ a, b, y = 0.15 }: { a: [number, number]; b: [number, number]; y?: number }) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1])
  const n = Math.max(1, Math.round(len / 4.5))
  return (
    <group position={[a[0], y, a[1]]} rotation={[0, yaw, 0]}>
      <Box s={[2.6, 0.14, len + 0.4]} p={[0, 2.95, len / 2]} r={[0, 0, 0.06]} c="#5E6E7A" metal={0.3} rough={0.5} />
      <Box s={[0.16, 0.3, len + 0.4]} p={[1.3, 2.86, len / 2]} c={C.WALL_WHITE} />
      {Array.from({ length: n + 1 }, (_, i) => (
        <Cyl key={i} rt={0.07} h={2.9} p={[-0.95, 1.45, (i * len) / n]} c={C.WALL_WHITE} metal={0.2} rough={0.5} grade={false} />
      ))}
    </group>
  )
}

/** Void-deck stone table with four stools (the chequerboard top is the point). */
export function StoneTable({ p }: { p: V3 }) {
  return (
    <group position={p}>
      <Cyl rt={0.18} rb={0.26} h={0.72} p={[0, 0.36, 0]} c={C.CONCRETE_WARM} />
      <Cyl rt={0.62} h={0.08} p={[0, 0.76, 0]} c="#D9D2C3" rough={0.6} />
      {[0.7, 2.27, 3.84, 5.41].map((a) => (
        <Cyl key={a} rt={0.18} rb={0.22} h={0.45} p={[Math.sin(a) * 1.0, 0.225, Math.cos(a) * 1.0]} c={C.CONCRETE_WARM} />
      ))}
    </group>
  )
}

/** Kopitiam marble table with stools. */
export function KopiTable({ p }: { p: V3 }) {
  return (
    <group position={p}>
      <Cyl rt={0.04} h={0.74} p={[0, 0.37, 0]} c={C.GRILLE} metal={0.5} rough={0.4} grade={false} />
      <Cyl rt={0.45} h={0.05} p={[0, 0.76, 0]} c="#F3EDE1" rough={0.35} grade={false} />
      {[0, 1.57, 3.14, 4.71].map((a) => (
        <Cyl key={a} rt={0.17} h={0.46} p={[Math.sin(a) * 0.7, 0.23, Math.cos(a) * 0.7]} c={a < 2 ? C.SIGN_RED : '#2F6F84'} rough={0.5} grade={false} />
      ))}
    </group>
  )
}
