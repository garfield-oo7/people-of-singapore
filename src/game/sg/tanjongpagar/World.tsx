'use client'

import * as THREE from 'three'
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { C, UI } from '@/lib/palette'
import { BASE } from '../../layout'
import { applyGroundGrade, lights } from '../../materials'
import { asphaltTex, grassTex, paverTex, repeated, roofTileTex } from '../../textures'
import { Box, Cyl, LiteKit } from '../../world/kit'
import { Portal } from '../../world/Portal'
import { RainTree } from '../../world/Trees'
import { StaticMerge } from '../../world/StaticMerge'
import { insidePoly } from '../field'
import { Angsana, Beacon, Bollard, CityBus, KopiTable, LampPools, Linkway, NightLights, ShutterWindow, ShophouseFacade, SignBoard, SignGlow, StoneTable, StreetLamp, StreetName, WaySign, type FacadeSpec, type ShopFront } from '../kit'
import type { Pt } from '../osm'
import { facadeTex, grateTex, towerTex, type SgSign } from '../textures'
import { trellisTexture } from './Oasia'
import { blockAtlas } from './Blocks'
import { terraceAtlas } from './Terraces'
import { buildCity } from './city'
import { Mural } from './Mural'
import { TP_OSM } from './osm.generated'
import { ARC, BUS, TP_SEATS, PARK_TREES, streetRect, GF, HEROES, KOPI_COUNTERS, KOPI_GABLE, KOPI_OPEN, KOPI_TABLES, KOPITIAM, MRT_SIGN, PALMS, PARKED, TERRACE_CARS, PODIUM_PIERS, STONE_TABLES, STOPS, stopPose, inWindow, TP_PORTAL, UF, VOID_COLUMNS, VOID_CORE, VOID_H, ZEBRAS, curb, kerbsAt, type Frontage } from './layout'
import { HeritageShelter, ModernistFront, ParkedCar, ParkTree, StopPole, StreetPalm } from './Street'
import { CRAIG_CORNER, MODERNIST } from './overrides'
import { DebugCam } from '../DebugCam'
import { SG } from '../palette'

// Invented shops: Chinese, Korean (Tanjong Pagar is the city's Koreatown), Tamil and Malay where natural.
const SHOP_SIGNS: SgSign[] = [
  { en: 'HUP SENG CLAYPOT', zh: '合成瓦煲饭', bg: C.SIGN_RED, fg: C.WALL_BUTTER },
  { en: 'HAN RIVER BBQ', native: '한강 숯불구이', bg: SG.SIGN_NAVY, fg: UI.CREAM },
  { en: 'KIM HOCK TAILOR', zh: '金福裁缝', bg: C.WALL_BUTTER, fg: UI.INK_SOFT },
  { en: 'FIVE FOOT STUDIO', sub: 'DESIGN · PRINT · RISO', bg: UI.INK_SOFT, fg: C.KERB_YELLOW },
  { en: 'NAM SENG PROVISION', zh: '南成杂货', bg: C.RAIL_GREEN, fg: UI.CREAM },
  { en: 'SINAR CLINIC', zh: '星光诊所', sub: 'GP · FAMILY MEDICINE', bg: C.WALL_WHITE, fg: SG.PERANAKAN_TEAL },
  { en: 'SOJU HOUSE', native: '소주 하우스', bg: C.FLAME, fg: UI.CREAM },
  { en: 'CHOP HOCK LAI', zh: '福来号', sub: 'HARDWARE SINCE 1952', bg: C.TERRACOTTA, fg: UI.CREAM },
  { en: 'PAGAR HERBAL TEA', zh: '巴葛凉茶', bg: SG.SIGN_HERBAL_GREEN, fg: C.WALL_BUTTER },
  { en: 'SRI MURUGAN FLOWERS', native: 'ஸ்ரீ முருகன் பூக்கடை', bg: C.KERB_YELLOW, fg: C.SIGN_RED },
  { en: 'WAN LI ARCHITECTS', bg: C.WALL_WHITE, fg: UI.INK_SOFT },
  { en: 'YONG HUAT TRAVEL', zh: '永发旅行社', bg: SG.PERANAKAN_TEAL, fg: UI.CREAM },
  { en: 'KAYA & KOPI BAKERY', zh: '咖椰面包', bg: C.WALL_BUTTER, fg: C.SIGN_RED },
  { en: 'MAKAN CORNER', sub: 'NASI PADANG · MEE REBUS', bg: C.AUTO_GREEN, fg: UI.CREAM },
  { en: 'GOLDEN LOTUS KARAOKE', zh: '金莲卡拉OK', bg: SG.OXBLOOD, fg: C.KERB_YELLOW },
  { en: 'LITTLE KERB PRESS', sub: 'BOOKS · ZINES', bg: C.WALL_WHITE, fg: C.SIGN_RED },
]
const KOPI_SIGN: SgSign = { en: 'SEVEN STOOLS KOPITIAM', zh: '七凳咖啡店', bg: UI.CREAM, fg: C.SIGN_RED }
const MRT_WAY: SgSign = { en: 'Tanjong Pagar MRT →', zh: '丹戎巴葛地铁站', bg: C.RAIL_GREEN, fg: C.WALL_WHITE, style: 'plate' }
const MRT_WAY_BACK: SgSign = { ...MRT_WAY, en: '← Tanjong Pagar MRT' }
const STALLS: SgSign[] = [
  { en: 'CHICKEN RICE', zh: '海南鸡饭', bg: UI.CREAM, fg: C.SIGN_RED, style: 'light' },
  { en: 'DRINKS', zh: '饮料 · KOPI · TEH', bg: C.KERB_YELLOW, fg: UI.INK_SOFT, style: 'light' },
  { en: 'CHAR KWAY TEOW', zh: '炒粿条', bg: UI.CREAM, fg: SG.SIGN_NAVY, style: 'light' },
  { en: 'NASI LEMAK', sub: 'SAMBAL · OTAH · IKAN BILIS', bg: C.AUTO_GREEN, fg: UI.CREAM, style: 'light' },
]

const FRONTS: ShopFront[] = ['glass', 'pintu', 'shutter', 'glass', 'pintu']

/** Which side of the street and how far along it, for handing out signs in walking order. */
function facadeSpecs(): Map<Frontage, FacadeSpec> {
  const order = [...HEROES].sort((a, b) => Math.sign(a.out[0]) - Math.sign(b.out[0]) || a.o[1] - b.o[1])
  const out = new Map<Frontage, FacadeSpec>()
  let n = 0
  order.forEach((f, i) => {
    const kopi = f === KOPITIAM
    // calm gaps: every third unit has no board
    const sign = kopi ? KOPI_SIGN : i % 3 === 2 ? null : SHOP_SIGNS[n++ % SHOP_SIGNS.length]
    out.set(f, {
      width: f.width,
      squareCasements: f.b.id === CRAIG_CORNER,
      late: f.b.street === 'Tanjong Pagar Road' && f.out[0] < -0.5,
      canopy: kopi || (f.b.street === 'Tanjong Pagar Road' && [112,114,116,118].includes(Number(f.b.no))),
      levels: f.b.levels,
      gf: GF,
      uf: UF,
      arc: ARC,
      wall: f.wall,
      trim: f.trim,
      shutter: f.shutter,
      front: kopi || f.b.id === CRAIG_CORNER ? 'open' : FRONTS[f.seed % FRONTS.length],
      sign,
      seed: f.seed,
    })
  })
  return out
}

const streetW = streetRect.maxX - streetRect.minX
const streetD = streetRect.maxZ - streetRect.minZ
// Continue the ground behind the mapped skyline on each side of the walking field.
const backdropSpan = Math.max(streetW, streetD) * 6
const streetCentre: Pt = [streetRect.minX + streetW / 2, streetRect.minZ + streetD / 2]

function useCityMaterials() {
  return useMemo(() => {
    const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
    applyGroundGrade(painted)
    const towers = new THREE.MeshStandardMaterial({ vertexColors: true, map: towerTex(false), emissive: SG.EMISSIVE_BASE, emissiveMap: towerTex(true), emissiveIntensity: 0, roughness: 0.8 })
    const fronts = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeTex(), roughness: 0.85 })
    const roofs = new THREE.MeshStandardMaterial({ map: roofTileTex(), color: SG.ROOF_TINT, roughness: 0.8 })
    const flats = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const pavers = new THREE.MeshStandardMaterial({ map: paverTex(), roughness: 0.9 })
    const asphalt = new THREE.MeshStandardMaterial({ map: repeated(asphaltTex(), streetW / 10, streetD / 10), roughness: 0.92 })
    const outer = new THREE.MeshStandardMaterial({ color: SG.OUTER_GROUND, roughness: 0.95 })
    const grass = new THREE.MeshStandardMaterial({ map: grassTex(), roughness: 0.95 })
    const terraces = new THREE.MeshStandardMaterial({ vertexColors: true, map: terraceAtlas(), emissive: SG.EMISSIVE_BASE, emissiveMap: terraceAtlas(true), emissiveIntensity: 0, roughness: 0.85 })
    const blocks = new THREE.MeshStandardMaterial({ map: blockAtlas(), emissive: SG.EMISSIVE_BASE, emissiveMap: blockAtlas(true), emissiveIntensity: 0, roughness: 0.78 })
    const trellis = new THREE.MeshStandardMaterial({ map: trellisTexture(), alphaTest: 0.18, side: THREE.DoubleSide, roughness: 0.85 })
    return { trellis, blocks, terraces, grass, painted, towers, fronts, roofs, flats, plain, paint, pavers, asphalt, outer }
  }, [])
}

function TowerNight({ m }: { m: THREE.MeshStandardMaterial }) {
  useFrame(() => {
    m.emissiveIntensity = lights.value * 1.15
  })
  return null
}

/** Lamps every ~24 m along the kerbs inside the window, set back on the pavement, arms over the road. */
function lampPoses(loops: Pt[][]) {
  const poses: { x: number; z: number; yaw: number }[] = []
  const stops = STOPS.map(stopPose)
  const blocked = (x: number, z: number) =>
    TP_OSM.buildings.some((b) => insidePoly(x, z, b.poly)) ||
    stops.some((s) => Math.hypot(s.x - x, s.z - z) < 6) ||
    ZEBRAS.some(c => Math.hypot(c.x - x, c.z - z) < 6) ||
    Math.hypot(MRT_SIGN.x - x, MRT_SIGN.z - z) < 3
  for (const l of loops) {
    let acc = 12
    for (let i = 0; i < l.length; i++) {
      const a = l[i]
      const b = l[(i + 1) % l.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1e-3) continue
      const nx = (b[1] - a[1]) / len
      const nz = -(b[0] - a[0]) / len
      for (let t = 0; t < len; t += 1) {
        acc += 1
        if (acc < 24) continue
        const x = a[0] + ((b[0] - a[0]) * t) / len - nx * 0.7
        const z = a[1] + ((b[1] - a[1]) * t) / len - nz * 0.7
        if (!inWindow(x, z, -1) || blocked(x, z) || curb(x, z) < 0.4) continue
        poses.push({ x, z, yaw: Math.atan2(nx, nz) })
        acc = 0
      }
    }
  }
  return poses
}

function Kopitiam() {
  const f = KOPITIAM
  const W = f.width
  // stalls along the back of the open floor, facing the street
  return (
    <group position={[f.o[0], 0, f.o[1]]} rotation={[0, f.yaw, 0]}>
      {KOPI_COUNTERS.map(({ along, width, depth }, i) => (
        <group key={i} position={[along, 0, -KOPI_OPEN]}>
          <Box s={[width, 1.05, 0.9]} p={[0, 0.68, 0.45]} c={SG.STALL_COUNTER} rough={0.4} grade={false} />
          <Box s={[width, 0.06, depth]} p={[0, 1.22, depth / 2]} c={C.STEEL} metal={0.5} rough={0.35} grade={false} />
          <SignBoard spec={STALLS[i]} w={width - 0.2} h={0.55} p={[0, 2.85, 0.12]} frame={C.STEEL} depth={0.06} />
        </group>
      ))}
      <Box s={[W - 0.4, 0.04, KOPI_OPEN - ARC]} p={[W / 2, 0.165, -(ARC + KOPI_OPEN) / 2]} c={C.KOTA} rough={0.5} grade={false} shadow={false} />
      {/* ceiling fans */}
      {[0.3, 0.7].map((u) => (
        <group key={u} position={[W * u, GF - 0.5, -KOPI_OPEN / 2]}>
          <Box s={[1.3, 0.04, 0.16]} c={C.WOOD} grade={false} shadow={false} />
          <Box s={[0.16, 0.04, 1.3]} c={C.WOOD} grade={false} shadow={false} />
          <Box s={[0.06, 0.5, 0.06]} p={[0, 0.25, 0]} c={C.GRILLE} grade={false} shadow={false} />
        </group>
      ))}
    </group>
  )
}

function VoidDeck() {
  const [cx, cz] = VOID_CORE
  return (
    <>
      {VOID_COLUMNS.map(([x, z], i) => (
        <Box key={i} s={[0.8, VOID_H, 0.8]} p={[x, VOID_H / 2, z]} c={C.WALL_WHITE} />
      ))}
      {/* lift lobby core with the letterbox wall and notice board */}
      <Box s={[5.2, VOID_H, 4.4]} p={[cx, VOID_H / 2, cz]} c={C.WALL_BUTTER} />
      <Box s={[3.4, 1.4, 0.12]} p={[cx, 1.25, cz - 2.24]} c={C.STEEL} metal={0.4} rough={0.45} grade={false} />
      <SignBoard spec={{ en: 'BLK 7 · LIFT LOBBY', zh: '第七座 电梯', bg: SG.SIGN_NAVY, fg: C.WALL_WHITE, style: 'plate' }} w={2.2} h={0.5} p={[cx, 2.6, cz - 2.26]} frame={null} depth={0.02} />
      <SignBoard spec={{ en: 'NOTICE BOARD', zh: '布告栏', sub: 'RESIDENTS’ COMMITTEE', bg: C.RAIL_GREEN, fg: UI.CREAM }} w={1.4} h={0.6} p={[cx + 2.64, 1.6, cz]} r={[0, Math.PI / 2, 0]} frame={C.WOOD} depth={0.04} />
      {STONE_TABLES.map(([x,z]) => <StoneTable key={x} p={[x, BASE, z]} />)}
    </>
  )
}

function Plaza() {
  const [, eastK] = kerbsAt(28, -8)
  return (
    <>
      <group position={[MRT_SIGN.x, BASE, MRT_SIGN.z]} rotation={[0, MRT_SIGN.yaw, 0]}>
        <WaySign front={MRT_WAY} back={MRT_WAY_BACK} />
      </group>
      <Linkway a={[MRT_SIGN.x, MRT_SIGN.z - 1.5]} b={[MRT_SIGN.x, 21.5]} />
      <Angsana p={[-30, BASE, 26]} s={1.05} seed={901} detail={2} />
      <Angsana p={[-21, BASE, 41]} s={0.9} seed={902} detail={2} />
      <RainTree p={[-52, BASE, 20]} s={1.1} seed={903} detail={2} />
      {[0, 1, 2, 3, 4].map((i) => (
        <Bollard key={i} p={[eastK - 0.6 - 14.5, BASE, 24 + i * 1.6]} />
      ))}
    </>
  )
}

function Crossing({ crossing }: { crossing: (typeof ZEBRAS)[number] }) {
  const { x, z, n, u, a, b } = crossing
  return (
    <>
      {[a - 0.6, b + 0.6].map((s) => (
        <group key={s} position={[x + n[0] * s - u[0] * 2, BASE, z + n[1] * s - u[1] * 2]}>
          <Beacon />
        </group>
      ))}
    </>
  )
}

function Drains({ loops }: { loops: Pt[][] }) {
  // grated monsoon drains along the west kerb of Tanjong Pagar Road, between the stops and the corner
  const m = useMemo(() => new THREE.MeshStandardMaterial({ map: grateTex(), roughness: 0.6, metalness: 0.3 }), [])
  const [x0] = kerbsAt(-2)
  return (
    <mesh position={[x0 - 0.55, BASE + 0.006, -2]} rotation={[-Math.PI / 2, 0, Math.PI / 2]} material={m} receiveShadow>
      <planeGeometry args={[34, 0.45]} />
    </mesh>
  )
}

/** 2 Craig Road in the 2012 street photograph. The exposed return follows the alley. */
function CraigCorner({ f }: { f: Frontage }) {
  const a = f.b.poly.at(-1)!, b = f.b.poly[0]
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const upper = GF + 1.65
  return <>
    <group position={[a[0], 0, a[1]]} rotation={[0, Math.atan2(-dz, dx), 0]}>
      {[4, 11, 16].map(u => (
        <group key={u} position={[u, 0, -0.05]}>
          <group rotation={[0, Math.PI, 0]}>
            <ShutterWindow p={[0, upper, 0.06]} color={C.WOOD} frame={C.CONCRETE_AGED} closed w={1.05} h={1.9} />
            {u === 16 &&
              <ShutterWindow p={[0, upper + UF, 0.06]} color={C.WOOD} frame={C.CONCRETE_AGED} closed w={1.05} h={1.9} />}
          </group>
          <>
            <Box s={[2.5, 2.8, 0.07]} p={[0, 1.6, 0]} c={C.CONCRETE_AGED} />
            <Box s={[0.34, GF, 0.21]} p={[1.32, GF / 2, 0]} c={C.WALL_MINT} />
          </>
        </group>
      ))}
    </group>
    <group position={[f.o[0], 0, f.o[1]]} rotation={[0, f.yaw, 0]}>
      <Box s={[f.width - 0.6, 2.75, 0.08]} p={[f.width / 2, 1.56, -ARC + 0.055]} c={C.WOOD} />
      <Box s={[f.width - 1.4, 2.3, 0.08]} p={[f.width / 2, 1.36, -ARC + 0.12]} c={UI.INK_SOFT} />
      {[0.28, f.width - 0.28].map(x =>
        <Box key={x} s={[0.52, GF - 0.5, 0.52]} p={[x, (GF - 0.5) / 2, -0.28]} c={C.WALL_MINT} />)}
      <group position={[0, GF - 0.16, 0.44]} rotation={[0.23, 0, 0]}>
        <Box s={[f.width, 0.13, 1.06]} p={[f.width / 2, 0, 0]} c={C.RAIL_GREEN} />
        {Array.from({ length: Math.floor(f.width / 0.22) }, (_, i) =>
          <Cyl key={i} rt={0.075} h={1.08} p={[(i + 0.5) * 0.22, 0.05, 0]} r={[Math.PI / 2, 0, 0]} c={C.RAIL_GREEN} seg={6} />)}
      </group>
    </group>
  </>
}

/** Switch each short row independently as the pedestrian moves down the pavement. */
function ArcadeDetail({ centre: [x,z], near, far }: { centre: Pt; near: ReactNode; far: ReactNode }) {
  const lod = useRef<THREE.LOD>(null!)
  const street = useRef<THREE.Group>(null!)
  const distant = useRef<THREE.Group>(null!)
  useLayoutEffect(() => {
    const object = lod.current
    object.addLevel(street.current, 0)
    object.addLevel(distant.current, 21, 0.08)
    return () => { object.levels.length = 0 }
  }, [])
  return (
    <lOD ref={lod} position={[x,0,z]}>
      <group ref={street} position={[-x,0,-z]}>{near}</group>
      <group ref={distant} position={[-x,0,-z]}>{far}</group>
    </lOD>
  )
}

export function TanjongPagarWorld() {
  const city = useMemo(buildCity, [])
  const m = useCityMaterials()
  const specs = useMemo(facadeSpecs, [])
  const lamps = useMemo(() => lampPoses(city.kerbLoops), [city])
  const pools = useMemo(() => lamps.map((l): Pt => [l.x + Math.sin(l.yaw) * 1.85, l.z + Math.cos(l.yaw) * 1.85]), [lamps])
  const corner = kerbsAt(10)
  return (
    <>
      <mesh geometry={useMemo(() => new THREE.PlaneGeometry(backdropSpan, backdropSpan).rotateX(-Math.PI / 2), [])} material={m.outer} position={[streetCentre[0], -0.06, streetCentre[1]]} receiveShadow />
      <mesh geometry={useMemo(() => new THREE.PlaneGeometry(streetW, streetD).rotateX(-Math.PI / 2), [])} material={m.asphalt} position={[streetCentre[0], 0, streetCentre[1]]} receiveShadow />
      <mesh geometry={city.farRoads} material={m.plain} receiveShadow />
      <mesh geometry={city.pavement} material={m.pavers} receiveShadow />
      <mesh geometry={city.parks} material={m.grass} receiveShadow />
      <mesh geometry={city.kerbs} material={m.plain} receiveShadow />
      <mesh geometry={city.paint} material={m.paint} receiveShadow />
      <mesh geometry={city.distantWalls} material={m.painted} receiveShadow />
      <mesh geometry={city.distantRoofs} material={m.roofs} receiveShadow />
      <mesh geometry={city.walls} material={m.painted} castShadow receiveShadow />
      <mesh geometry={city.roofs} material={m.roofs} castShadow receiveShadow />
      <mesh geometry={city.trellis} material={m.trellis} receiveShadow />
      <mesh geometry={city.blocks} material={m.blocks} castShadow receiveShadow />
      <mesh geometry={city.terraces} material={m.terraces} receiveShadow />
      <mesh geometry={city.fronts} material={m.fronts} receiveShadow />
      <mesh geometry={city.towers} material={m.towers} castShadow receiveShadow />
      <mesh geometry={city.flats} material={m.flats} receiveShadow />
      {city.arcades.map(({ fronts, centre, facade, trim }) => (
        <ArcadeDetail key={fronts[0].b.id} centre={centre} near={
          <StaticMerge chunkSize={106} chunkOffset={53} castShadow={false}>
            <LiteKit.Provider value>
              {fronts.map(f => (
                <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}>
                  <ShophouseFacade s={specs.get(f)!} />
                </group>
              ))}
            </LiteKit.Provider>
          </StaticMerge>
        } far={<>
          <mesh geometry={facade} material={m.terraces} receiveShadow />
          <mesh geometry={trim} material={m.flats} receiveShadow />
        </>} />
      ))}
      <StaticMerge chunkSize={106} chunkOffset={53} castShadow={false}>
        <LiteKit.Provider value>
          {HEROES.filter(f => f.b.id === CRAIG_CORNER).map(f => <CraigCorner key={f.b.id} f={f} />)}
          {HEROES.filter(f=>f.b.id===MODERNIST).map(f=>
            <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}><ModernistFront f={f}/></group>
          )}
          {HEROES.filter(f => !f.detailedKit && (f.b.street === 'Tanjong Pagar Road' || f.b.street === 'Tras Street' || f.b.street === 'Duxton Road')).map(f => {
            const sign = specs.get(f)?.sign
            if (!sign || f.width < 2 || (f.b.street !== 'Tanjong Pagar Road' && f.seed % 3)) return null
            return <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}>
              <SignBoard spec={sign} w={Math.min(f.width-0.6,5)} h={0.52} p={[f.width/2,GF-0.48,-0.1]} frame={null} depth={0.02} />
            </group>
          })}
        </LiteKit.Provider>
      </StaticMerge>
      <StaticMerge chunkSize={106} chunkOffset={53}>
        <LiteKit.Provider value>
          <Kopitiam />
          {KOPI_TABLES.map(([x, z], i) => (
            <KopiTable key={i} p={[x, BASE, z]} />
          ))}
          <group position={[BUS.x, 0, BUS.z]} rotation={[0, BUS.yaw, 0]}>
            <CityBus />
          </group>
          <group position={[KOPI_GABLE.x,GF,KOPI_GABLE.z]} rotation={[0,KOPI_GABLE.yaw,0]}>
            <Box s={[KOPI_GABLE.w,0.15,1.1]} p={[0,0.05,0.48]} r={[0.22,0,0]} c={C.RAIL_GREEN} />
          </group>
          <Mural sign={KOPI_SIGN} />
          {STOPS.map((s) => {
            const p = stopPose(s)
            return (
              <group key={s.id} position={[p.x, BASE, p.z]} rotation={[0, p.yaw, 0]}>
                {s.ref === '05421' ? <HeritageShelter /> : <StopPole code="05429" />}
              </group>
            )
          })}
          {PALMS.map(([x,z]) => <group key={z} position={[x,BASE,z]}><StreetPalm /></group>)}
          {[...PARKED,...TERRACE_CARS].map(({x,z,yaw},i) => <group key={z} position={[x,0,z]} rotation={[0,yaw,0]}><ParkedCar color={[C.WALL_WHITE,C.STEEL,C.SIGN_RED,C.GRILLE][i%4]} /></group>)}
          {PODIUM_PIERS.map(([x,z]) => <Box key={x} s={[0.76,5.3,0.76]} p={[x,2.65,z]} c={C.CONCRETE_WARM} />)}
          <SignBoard spec={{en:'TANJONG PAGAR PLAZA',sub:'MARKET & FOOD CENTRE',zh:'巴刹与熟食中心',bg:C.WALL_BUTTER,fg:SG.OXBLOOD,style:'plate'}} w={9.5} h={1} p={[-23.48,5.55,101.88]} r={[0,1.452,0]} frame={null}/>
          <VoidDeck />
          <Plaza />
          {PARK_TREES.map(([x,z], i) => <group key={x} position={[x,BASE,z]} scale={0.86+i%3*0.12}><ParkTree seed={i%4} /></group>)}
          {TP_SEATS.filter(s => s.parkBench).map(bench =>
            <group key={bench.z} position={[bench.x, BASE, bench.z]} rotation={[0, bench.yaw, 0]}>
              {[-0.16, 0, 0.16].map(z => <Box key={z} s={[bench.w, 0.07, 0.14]} p={[0, bench.h-0.035, z]} c={C.WOOD} />)}
              {[-0.62, 0.62].map(x => <Box key={x} s={[0.09, bench.h-0.07, 0.4]} p={[x,(bench.h-0.07)/2,0]} c={C.STEEL} />)}
            </group>
          )}
          {ZEBRAS.map(c => <Crossing key={c.id} crossing={c} />)}
          {lamps.map((l, i) => (
            <group key={i} position={[l.x, BASE, l.z]} rotation={[0, l.yaw, 0]}>
              <StreetLamp />
            </group>
          ))}
          <group position={[corner[0] - 1.2, BASE, 12.5]} rotation={[0, Math.PI / 2, 0]}>
            <StreetName en="Tanjong Pagar Rd" zh="丹戎巴葛路" />
          </group>
          <group position={[corner[0] - 3.4, BASE, 13.2]}>
            <StreetName en="Craig Rd" zh="克力路" />
          </group>
          <Drains loops={city.kerbLoops} />
        </LiteKit.Provider>
      </StaticMerge>
      <LampPools at={pools} r={4.6} />
      <NightLights />
      <SignGlow />
      <TowerNight m={m.towers} />
      <TowerNight m={m.terraces} />
      <TowerNight m={m.blocks} />
      <Portal pose={TP_PORTAL} />
      {process.env.NODE_ENV !== 'production' && <DebugCam />}
    </>
  )
}
