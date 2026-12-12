'use client'

import * as THREE from 'three'
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { isTouch } from '../../device'
import { C, UI } from '@/lib/palette'
import { BASE } from '../../layout'
import { applyGroundGrade, lights } from '../../materials'
import { asphaltTex, grassTex, paverTex, repeated, roofTileTex } from '../../textures'
import { Box, Cyl, LiteKit } from '../../world/kit'
import { Portal } from '../../world/Portal'
import { RainTree } from '../../world/Trees'
import { StaticMerge } from '../../world/StaticMerge'
import { intersectsMeshBins, intersectsMeshBox, triangleBinBounds } from '../../world/culling'
import { insidePoly, pathBounds } from '../field'
import { Angsana, Beacon, Bollard, GrillTable, LampPools, Linkway, NightLights, ShutterWindow, ShophouseFacade, SignBoard, SignGlow, StoneTable, StreetLamp, StreetName, WaySign, type FacadeSpec, type ShopFront } from '../kit'
import type { Pt } from '../osm'
import { facadeTex, grateTex, towerTex, type SgSign } from '../textures'
import { trellisTexture } from './Oasia'
import { blockAtlas } from './Blocks'
import { terraceAtlas } from './Terraces'
import { buildCity } from './city'
import { pinnacleTexture } from './Pinnacle'
import { occupants, marketOccupant } from './shopUnits'
import { tenantSign } from '../shopSigns'
import { Mural } from './Mural'
import { TP_OSM } from './osm.generated'
import { ARC, TP_SEATS, PARK_TREES, streetRect, GF, HEROES, BANQUETTES, CORNER_GABLE, DINING_DEPTH, BBQ_TABLES, BBQ_CORNER, MRT_SIGN, PALMS, PARKED, TERRACE_CARS, PODIUM_PIERS, STONE_TABLES, STOPS, stopPose, inWindow, TP_PORTAL, UF, VOID_COLUMNS, VOID_CORE, VOID_H, ZEBRAS, curb, kerbsAt, type Frontage } from './layout'
import { CraigVergeShrubs, HeritageShelter, ModernistFront, ParkedCar, ParkTree, StopPole, StreetPalm } from './Street'
import { CHAMPION_BOLO_BUN, CRAIG_CORNER, MODERNIST, SPAWN_SHOP } from './overrides'
import { DebugCam } from '../DebugCam'
import { SG } from '../palette'

const cornerSign = tenantSign(occupants.get(String(BBQ_CORNER.b.id)))
const marketSign = tenantSign(marketOccupant)
const MRT_WAY: SgSign = { en: 'Tanjong Pagar MRT →', zh: '丹戎巴葛地铁站', bg: C.RAIL_GREEN, fg: C.WALL_WHITE, style: 'plate' }
const MRT_WAY_BACK: SgSign = { ...MRT_WAY, en: '← Tanjong Pagar MRT' }
const FRONTS: ShopFront[] = ['glass', 'pintu', 'shutter', 'glass', 'pintu']

function facadeSpecs(): Map<Frontage, FacadeSpec> {
  const out = new Map<Frontage, FacadeSpec>()
  HEROES.forEach(f => {
    const grillRoom = f === BBQ_CORNER
    out.set(f, {
      width: f.width,
      squareCasements: f.b.id === CRAIG_CORNER,
      late: f.b.street === 'Tanjong Pagar Road' && f.out[0] < -0.5,
      canopy: grillRoom || (f.b.street === 'Tanjong Pagar Road' && [112,114,116,118].includes(Number(f.b.no))),
      levels: f.b.levels,
      gf: GF,
      uf: UF,
      arc: ARC,
      wall: f.wall,
      trim: f.trim,
      shutter: f.shutter,
      front: f.b.id === SPAWN_SHOP ? 'glazed-entry' : grillRoom || f.b.id === CRAIG_CORNER ? 'open' : FRONTS[f.seed % FRONTS.length],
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
  const materials = useMemo(() => {
    const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
    applyGroundGrade(painted)
    const towers = new THREE.MeshStandardMaterial({ vertexColors: true, map: towerTex(false), emissive: SG.EMISSIVE_BASE, emissiveMap: towerTex(true), emissiveIntensity: 0, roughness: 0.8 })
    const pinnacle = new THREE.MeshStandardMaterial({ vertexColors: true, map: pinnacleTexture(false), emissive: SG.EMISSIVE_BASE, emissiveMap: pinnacleTexture(true), emissiveIntensity: 0, roughness: 0.85 })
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
    return { trellis, blocks, terraces, grass, painted, towers, pinnacle, fronts, roofs, flats, plain, paint, pavers, asphalt, outer }
  }, [])
  useEffect(() => () => {
    const { asphalt, terraces, blocks, trellis } = materials
    for (const map of [asphalt.map, terraces.map, terraces.emissiveMap, blocks.map, blocks.emissiveMap, trellis.map]) {
      map?.dispose()
    }
  }, [materials])
  return materials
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
  const buildings = TP_OSM.buildings.map(({ poly }) => ({ poly, bounds: pathBounds(poly, 1e-9) }))
  const blocked = (x: number, z: number) =>
    buildings.some(({ poly, bounds }) => x >= bounds.minX && x <= bounds.maxX &&
      z >= bounds.minZ && z <= bounds.maxZ && insidePoly(x, z, poly)) ||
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

function BarbecueDiningRoom() {
  const f = BBQ_CORNER
  const W = f.width
  // Upholstered banquettes line the rear of the dining room.
  return (
    <group position={[f.o[0], 0, f.o[1]]} rotation={[0, f.yaw, 0]}>
      {BANQUETTES.map(({ along, width, depth }, i) => (
        <group key={i} position={[along, 0, -DINING_DEPTH]}>
          <Box s={[width, 1.05, 0.18]} p={[0, 0.7, 0.13]} c={C.WOOD} />
          <Box s={[width, 0.45, depth]} p={[0, 0.41, depth / 2]} c={SG.OXBLOOD} />
        </group>
      ))}
      <Box s={[W - 0.4, 0.04, DINING_DEPTH - ARC]} p={[W / 2, 0.165, -(ARC + DINING_DEPTH) / 2]} c={C.KOTA} rough={0.5} grade={false} shadow={false} />
      {/* Folded timber-framed lights at the jambs leave the entrance and arcade open. */}
      {[0.28, W - 0.28].map(x => <group key={x} position={[x, 1.65, -0.3]}>
        <Box s={[0.28, 2.9, 0.52]} c={C.WOOD} />
        <Box s={[0.22, 2.45, 0.54]} c={C.GLASS} />
      </group>)}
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
  const scene = useThree((state) => state.scene)
  const towerCulling = useMemo(() => {
    if (!isTouch) return
    const bins = triangleBinBounds(city.towers, 45)
    return function (this: THREE.Mesh, frustum: THREE.Frustum | THREE.FrustumArray) {
      if (!frustum.intersectsObject(this)) return false
      const isShadow = scene.children.some((object) =>
        object instanceof THREE.DirectionalLight && object.shadow.getFrustum() === frustum)
      return !isShadow || intersectsMeshBins(this, frustum, bins)
    }
  }, [city, scene])
  const boxCulling = isTouch ? intersectsMeshBox : undefined
  const m = useCityMaterials()
  const specs = useMemo(facadeSpecs, [])
  const lamps = useMemo(() => lampPoses(city.kerbLoops), [city])
  const pools = useMemo(() => lamps.map((l): Pt => [l.x + Math.sin(l.yaw) * 1.85, l.z + Math.cos(l.yaw) * 1.85]), [lamps])
  const corner = kerbsAt(10)
  const backdrop = useMemo(() => new THREE.PlaneGeometry(backdropSpan, backdropSpan).rotateX(-Math.PI / 2), [])
  const asphalt = useMemo(() => new THREE.PlaneGeometry(streetW, streetD).rotateX(-Math.PI / 2), [])
  useEffect(() => () => {
    const { arcades, kerbLoops: _, ...geometry } = city
    backdrop.dispose()
    asphalt.dispose()
    for (const mesh of Object.values(geometry)) mesh.dispose()
    for (const { facade, trim } of arcades) {
      facade.dispose()
      trim.dispose()
    }
  }, [city, backdrop, asphalt])
  return (
    <>
      <mesh geometry={backdrop} material={m.outer} position={[streetCentre[0], -0.06, streetCentre[1]]} receiveShadow />
      <mesh geometry={asphalt} material={m.asphalt} position={[streetCentre[0], 0, streetCentre[1]]} receiveShadow />
      <mesh geometry={city.farRoads} material={m.plain} receiveShadow />
      <mesh geometry={city.pavement} material={m.pavers} receiveShadow />
      <mesh geometry={city.parks} material={m.grass} receiveShadow />
      <mesh geometry={city.kerbs} material={m.plain} receiveShadow />
      <mesh geometry={city.paint} material={m.paint} receiveShadow />
      <mesh geometry={city.distantWalls} material={m.painted} receiveShadow />
      <mesh geometry={city.distantRoofs} material={m.roofs} receiveShadow />
      <mesh geometry={city.walls} material={m.painted} castShadow receiveShadow />
      <mesh geometry={city.roofs} material={m.roofs} castShadow receiveShadow />
      <mesh geometry={city.trellis} material={m.trellis} intersectsFrustum={boxCulling} receiveShadow />
      <mesh geometry={city.blocks} material={m.blocks} castShadow receiveShadow />
      <mesh geometry={city.terraces} material={m.terraces} receiveShadow />
      <mesh geometry={city.fronts} material={m.fronts} receiveShadow />
      <mesh geometry={city.towers} material={m.towers} intersectsFrustum={towerCulling} castShadow receiveShadow />
      <mesh name="Pinnacle@Duxton towers" geometry={city.pinnacle} material={m.pinnacle} />
      <mesh geometry={city.flats} material={m.flats} receiveShadow />
      {city.arcades.map(({ fronts, centre, facade, trim }) => (
        <ArcadeDetail key={fronts[0].b.id} centre={centre} near={
          <StaticMerge chunkSize={106} chunkOffset={53} castShadow={false}>
            <LiteKit.Provider value>
              {fronts.map(f => (
                <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}>
                  <ShophouseFacade s={specs.get(f)!} />
                  {f.b.id === CRAIG_CORNER && (
                    <group position={[f.width / 2, GF + 0.41, 0.08]}>
                      <Box s={[f.width / 7.2 + 0.22, 0.37, 0.15]} c={f.trim} />
                      {[-1, 1].map(side => <Box
                        key={side}
                        s={[f.width / 14.4 - 0.03, 0.3, 0.06]}
                        p={[side * f.width / 28.8, 0, 0.07]}
                        c={f.shutter}
                      />)}
                    </group>
                  )}
                </group>
              ))}
            </LiteKit.Provider>
          </StaticMerge>
        } far={<>
          <mesh geometry={facade} material={m.terraces} intersectsFrustum={boxCulling} receiveShadow />
          <mesh geometry={trim} material={m.flats} intersectsFrustum={boxCulling} receiveShadow />
        </>} />
      ))}
      <StaticMerge chunkSize={106} chunkOffset={53} castShadow={false}>
        <LiteKit.Provider value>
          {HEROES.filter(f => f.b.id === CRAIG_CORNER).map(f => <CraigCorner key={f.b.id} f={f} />)}
          {HEROES.filter(f=>f.b.id===MODERNIST).map(f=>
            <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}><ModernistFront f={f}/></group>
          )}
          {HEROES.map(f => {
            const sign = tenantSign(occupants.get(String(f.b.id)))
            if (!sign || f.width < 2) return null
            const aboveTiles = f.b.id === CHAMPION_BOLO_BUN
            return <group key={f.b.id} position={[f.o[0],0,f.o[1]]} rotation={[0,f.yaw,0]}>
              <SignBoard spec={sign} w={Math.min(f.width - 0.9, 5.6)} h={aboveTiles ? 0.42 : 0.62}
                p={[f.width / 2, aboveTiles ? GF + 0.47 : GF - 0.92, 0.08]} frame={null} depth={0.02} />
            </group>
          })}
        </LiteKit.Provider>
      </StaticMerge>
      <StaticMerge chunkSize={106} chunkOffset={53} boxCulling>
        <LiteKit.Provider value>
          <BarbecueDiningRoom />
          {BBQ_TABLES.map(([x, z], i) => (
            <GrillTable key={i} p={[x, BASE, z]} />
          ))}
          <group position={[CORNER_GABLE.x,GF,CORNER_GABLE.z]} rotation={[0,CORNER_GABLE.yaw,0]}>
            <Box s={[CORNER_GABLE.w,0.15,1.1]} p={[0,0.05,0.48]} r={[0.22,0,0]} c={C.RAIL_GREEN} />
          </group>
          {cornerSign && <Mural sign={cornerSign} />}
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
          {marketSign && <SignBoard spec={marketSign} w={9.5} h={1} p={[-23.48,5.55,101.88]} r={[0,1.452,0]} frame={null}/>}
          <VoidDeck />
          <Plaza />
          <CraigVergeShrubs />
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
              <StreetLamp shadow={!isTouch} />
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
      <TowerNight m={m.pinnacle} />
      <TowerNight m={m.terraces} />
      <TowerNight m={m.blocks} />
      <Portal pose={TP_PORTAL} />
      {process.env.NODE_ENV !== 'production' && <DebugCam />}
    </>
  )
}
