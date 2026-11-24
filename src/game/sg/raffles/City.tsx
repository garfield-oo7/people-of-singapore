'use client'

import * as THREE from 'three'
import { useMemo, useEffect } from 'react'
import { lights } from '../../materials'
import type { OsmBuilding, Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'
import { buildings, foot, lobbyOutline, pavilionIds, porticoColumns } from './layout'
import { streetLamps } from './streets'
import { southernSkyline } from './southernSkyline'
import { R } from './palette'
import { addFrontage, addStreets, chuliaPiers, marketArcadeFins } from './streetMesh'
import { chevronCrownEastLimit, chuliaPodium, northeastSetbacks, republicGraniteTop, towerOverrides, westPodium } from './overrides'

const { areas, roads } = RAFFLES_OSM
/** Boat Quay's shophouse row on the river */
const onQuay = (b: OsmBuilding) => ['boat quay', 'circular road', 'circuilar road'].includes(b.street?.toLowerCase() ?? '')

// UVs measure bays and storeys. All towers share one shader, including the
// night windows. Their spandrels, columns and ceiling lights cost no meshes.
function curtainWall() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.59, metalness: 0.12 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.night = lights
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float facade; varying vec2 bay; varying vec3 world; varying float skin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nbay=uv; world=position; skin=facade;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float night; varying vec2 bay; varying vec3 world; varying float skin;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float pane=0., lit=0.;
        if(bay.y>=0.){
          vec2 cell=fract(bay);
          vec2 aa=clamp(fwidth(bay),.002,.16);
          float frame=smoothstep(.055-aa.x,.055+aa.x,min(cell.x,1.-cell.x));
          float horizontal=smoothstep(.17-aa.y,.17+aa.y,cell.y)*(1.-smoothstep(.94-aa.y,.94+aa.y,cell.y));
          if(abs(skin-1.)<.25) {
            frame=smoothstep(.17-aa.x,.17+aa.x,min(cell.x,1.-cell.x));
            horizontal=smoothstep(.24-aa.y,.24+aa.y,min(cell.y,1.-cell.y));
          }
          if(abs(skin-2.)<.25) frame=1.;
          if(abs(skin-3.)<.25) horizontal=1.-smoothstep(.94-aa.y,.94+aa.y,cell.y);
          if(abs(skin-5.)<.25) {
            float diamond=abs(cell.x-.5)+abs(cell.y-.5)*.65;
            frame=1.-smoothstep(.34-aa.x,.34+aa.x,diamond);
            horizontal=1.;
          }
          pane=frame*horizontal;
          float stack=fract(sin(dot(floor(bay*vec2(.16,1.)),vec2(12.7,78.1)))*4578.14);
          float reflection= .5+.5*sin(world.x*.13+world.z*.11+world.y*.055);
          vec3 glass=mix(vec3(.065,.14,.17),diffuseColor.rgb*.9,reflection*.68+stack*.2);
          float sill=smoothstep(.85,.94,cell.y)*.1;
          diffuseColor.rgb=mix(diffuseColor.rgb,glass + sill,pane);
          // R7: warm runs of offices against dark glass and spandrels.
          diffuseColor.rgb *= mix(1., .36, night);
          lit=smoothstep(.40,.49,stack)*pane*mix(.12,.84,stack);
          if(abs(skin-6.)<.25) {
            // Transoms and sky reflections across the mall's green glass sail.
            float seam=smoothstep(.014,.034,min(cell.x,1.-cell.x))*smoothstep(.018,.04,min(cell.y,1.-cell.y));
            diffuseColor.rgb=mix(vColor.rgb*1.75,vColor.rgb*(.85+.25*reflection),seam);
            lit=.05;
          }
          if(abs(skin-4.)<.25) {
            float shutter=smoothstep(.16,.2,min(cell.x,1.-cell.x))*smoothstep(.15,.21,min(cell.y,1.-cell.y));
            float slat=.76+.18*smoothstep(.1,.35,fract(cell.y*12.));
            diffuseColor.rgb=mix(vColor.rgb,vColor.rgb*vec3(.33,.49,.40)*slat,shutter);
            lit=0.;
          }
        }
        if(abs(skin-8.)<.25) lit=1.;
        if(night>0. && world.y<7.) {
          float streetLight=0.;
          ${streetLamps.map(([x,z]) => `streetLight=max(streetLight,1.-smoothstep(1.,10.,distance(world.xz,vec2(${x.toFixed(1)},${z.toFixed(1)}))));`).join('\n')}
          lit+=streetLight*.21*(1.-world.y/8.);
          if(abs(skin-9.)<.25) lit+=.27;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=night*lit*mix(vec3(.58,.52,.42),vec3(.92,.77,.56),fract(floor(bay.y)*.381));',
      )
  }
  return m
}

class Faces {
  xyz: number[] = []
  colors: number[] = []
  uv: number[] = []
  skin = 0
  skins: number[] = []
  tri(a: number[], b: number[], c: number[], color: THREE.Color, uv = [0, -1, 0, -1, 0, -1]) {
    this.skins.push(this.skin, this.skin, this.skin)
    this.xyz.push(...a, ...b, ...c)
    this.colors.push(...color.toArray(), ...color.toArray(), ...color.toArray())
    this.uv.push(...uv)
  }
  cap(p: readonly Pt[], y: number, c: THREE.Color, facing: 'up' | 'down' = 'up') {
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(
      p.map(([x, z]) => new THREE.Vector2(x, -z)),
      [],
    )) {
      const second = p[facing === 'down' ? d : b]
      const third = p[facing === 'down' ? b : d]
      this.tri([p[a][0], y, p[a][1]], [second[0], y, second[1]], [third[0], y, third[1]], c)
    }
  }
  // The longest party wall runs inland. Split the roof across it at
  // mid-depth so the ridge and both eaves follow the quay.
  pitchedRoof(ring: Pt[], eaves: number, ridge: number, color: THREE.Color) {
    const edges = ring.map(([x, z], i) => new THREE.Vector2(ring[(i + 1) % ring.length][0] - x, ring[(i + 1) % ring.length][1] - z))
    const axis = edges.reduce((a, b) => (a.lengthSq() > b.lengthSq() ? a : b)).normalize()
    const along = ([x, z]: Pt) => x * axis.x + z * axis.y
    const offsets = ring.map(along),
      min = Math.min(...offsets),
      max = Math.max(...offsets)
    const mid = (min + max) / 2
    const height = (p: Pt) => eaves + (ridge - eaves) * (1 - Math.abs(along(p) - mid) / (mid - min))
    for (const side of [-1, 1]) {
      const face: Pt[] = []
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length],
          a = along(p) - mid,
          b = along(q) - mid
        if (side * a >= 0) face.push(p)
        if (a * b < 0) {
          const t = a / (a - b)
          face.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
        }
      })
      const vertices = face.map((p) => [p[0], height(p), p[1]])
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(
        face.map(([x, z]) => new THREE.Vector2(x, -z)),
        [],
      ))
        this.tri(vertices[a], vertices[b], vertices[c], color)
      face.forEach((p, i) => {
        const j = (i + 1) % face.length
        if (Math.abs(along(p) - mid) < 0.001 && Math.abs(along(face[j]) - mid) < 0.001) return
        this.tri([p[0], eaves, p[1]], [face[j][0], eaves, face[j][1]], vertices[j], color)
        this.tri([p[0], eaves, p[1]], vertices[j], vertices[i], color)
      })
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('facade', new THREE.Float32BufferAttribute(this.skins, 1))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeVertexNormals()
    return g
  }
}
const stone = R.OFFICE_STONE
const pastel = R.QUAY_PASTEL
function makeCity() {
  const batches = new Map<string, Faces>()
  const terrain = new Faces()
  for (const b of [...buildings, ...southernSkyline]) {
    if (pavilionIds.includes(b.id)) continue
    const p = b.poly,
      quay = onQuay(b),
      cx = p.reduce((s, v) => s + v[0], 0) / p.length,
      cz = p.reduce((s, v) => s + v[1], 0) / p.length
    const cell = Math.floor(cx / 120) + ',' + Math.floor(cz / 120)
    const batch = batches.get(cell) ?? new Faces()
    batches.set(cell, batch)
    const color = new THREE.Color((quay ? pastel : stone)[b.id % (quay ? pastel : stone).length])
    if (b.colour && !quay) color.lerp(new THREE.Color(b.colour), 0.55)
    const override = towerOverrides[b.id]
    if (override) color.set(override.color)
    batch.skin =
      override?.finish === 'punched' || override?.finish === 'stone' ? 1 : override?.finish === 'bands' ? 2 : override?.finish === 'glass' ? 3 : 0
    if (quay) batch.skin = 4
    if (override?.finish === 'screen') batch.skin = 5
    const top = override?.height ?? b.height,
      bottom = b.minHeight
    const winding = THREE.ShapeUtils.isClockWise(p.map(([x, z]) => new THREE.Vector2(x, z)))
    const ring = winding ? p : [...p].reverse()
    const inset = (s: number): Pt[] => ring.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s])
    function band(low: readonly Pt[], high: readonly Pt[], y: number, h: number, paint: THREE.Color, windows = false) {
      let offset = b.id % 29
      for (let i = 0; i < low.length; i++) {
        const j = (i + 1) % low.length
        const a = [low[i][0], y, low[i][1]],
          d = [low[j][0], y, low[j][1]]
        const c = [high[j][0], h, high[j][1]],
          e = [high[i][0], h, high[i][1]]
        const bays = Math.max(1, Math.round(Math.hypot(a[0] - d[0], a[2] - d[2]) / (quay ? 2 : 3.1)))
        const v = ((b.levels || Math.round(b.height / 3.9)) * (h - y)) / Math.max(top, 0.1)
        const u = offset,
          w = u + bays
        batch.tri(a, d, c, paint, windows ? [u, 0, w, 0, w, v] : undefined)
        batch.tri(a, c, e, paint, windows ? [u, 0, w, v, u, v] : undefined)
        offset += bays
      }
    }
    const trim = color.clone().multiplyScalar(1.12)
    const wallTop = Math.max(bottom, top - (quay ? 1.7 : 0.55))
    let upper = ring
    if (b.id === 1157548671) {
      // CapitaLand's design fact sheet gives the City Room opening as 18 m.
      const lobby = inset(0.55)
      band(lobby, lobby, bottom, 18, new THREE.Color(R.LOBBY_GLASS), true)
      band(ring, ring, 18, wallTop, color, true)
      batch.cap(ring, 18, trim, 'down')
      marketArcadeFins(batch, ring)
    } else if (b.id === chuliaPodium.id) {
      const lobby = inset(chuliaPodium.insetScale)
      band(lobby, lobby, 0, chuliaPodium.height, new THREE.Color(R.DARK_GLASS), true)
      batch.cap(ring, chuliaPodium.height, trim, 'down')
      band(ring, ring, chuliaPodium.height, wallTop, color, true)
      chuliaPiers(batch, ring)
    } else if (override?.finish === 'granite') {
      band(ring, ring, bottom, republicGraniteTop, new THREE.Color(R.ROSE_GRANITE), true)
      upper = inset(0.9)
      band(ring, upper, republicGraniteTop, wallTop, color, true)
    } else {
      band(ring, ring, bottom, wallTop, color, true)
    }
    if (northeastSetbacks.has(b.id)) {
      batch.cap(ring, bottom, new THREE.Color(R.ALUMINIUM), 'down')
      if (b.id === 580002801) {
        // Glazed return below the projecting 77 m floor, recessed towards the support.
        const shoulder = inset(0.87)
        band(shoulder, ring, bottom - 7.9, bottom, new THREE.Color(R.BLUE_GLASS), true)
      }
    }
    if (override?.finish === 'bands') {
      // The curved west end continues down to a recessed glass rotunda.
      batch.cap(ring, bottom, trim, 'down')
      const lobby = winding ? lobbyOutline : [...lobbyOutline].reverse()
      band(lobby, lobby, 0, bottom, new THREE.Color(R.SEA_GLASS), true)
      for (const [x, z] of porticoColumns) {
        const pier: Pt[] = [
          [x - 0.24, z - 0.24],
          [x - 0.24, z + 0.24],
          [x + 0.24, z + 0.24],
          [x + 0.24, z - 0.24],
        ]
        band(pier, pier, 0, bottom, trim)
      }
      const rim = inset(1.025)
      band(rim, rim, top - 0.6, top, trim)
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length
        const [x, z] = ring[i],
          [ex, ez] = ring[j]
        if (x > chevronCrownEastLimit) continue
        for (const t of [0, 0.5]) {
          const fx = x + (ex - x) * t,
            fz = z + (ez - z) * t
          const rib: Pt[] = [
            [fx, fz],
            [fx + 0.24, fz],
            [fx + 0.24 + (cx - fx) * 0.2, fz + (cz - fz) * 0.2],
            [fx + (cx - fx) * 0.2, fz + (cz - fz) * 0.2],
          ]
          band(rib, rib, top, top + 1.85, trim)
          batch.cap(rib, top + 1.85, trim)
        }
      }
    }
    if (override?.finish === 'podium') {
      // R8: the long east-facing edge carries the shopfronts and glass V.
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i],
          [ex, ez] = ring[(i + 1) % ring.length]
        if (Math.abs(ez - z) < westPodium.minFrontage || x < westPodium.parkSideX || ex < westPodium.parkSideX) continue
        const at = (t: number, y: number, out: number) => [x + (ex - x) * t + out, y, z + (ez - z) * t]
        const shop = new THREE.Color(R.SEA_GLASS)
        const front = [at(0, 0, 0.08), at(1, 0, 0.08), at(1, 3.9, 0.08), at(0, 3.9, 0.08)]
        batch.tri(front[0], front[1], front[2], shop, [0, 0, 28, 0, 28, 1])
        batch.tri(front[0], front[2], front[3], shop, [0, 0, 28, 1, 0, 1])
        const green = new THREE.Color(R.PODIUM_GLASS)
        // R8 shows one bay of the long podium: vertical glazing in a silver V frame.
        // Locate it towards T1 at the north end of the park frontage.
        const center = (westPodium.sailCentreZ - z) / (ez - z)
        const span = 15 / Math.abs(ez - z)
        const left = at(center - span, 23, 0.14),
          tip = at(center, 4.4, 0.14),
          right = at(center + span, 23, 0.14)
        batch.skin = 6
        batch.tri(left, tip, right, green, [0, 6, 5, 0, 10, 6])
        batch.tri(right, tip, left, green, [10, 6, 5, 0, 0, 6])
        batch.skin = 0
        for (const side of [-1, 1]) {
          const a = at(center + side * span, 23, 0.21),
            b = at(center, 4.4, 0.21)
          const c = at(center + side * 0.0035, 4.4, 0.21),
            d = at(center + side * (span + 0.0035), 23, 0.21)
          for (const [v1, v2, v3] of [
            [a, b, c],
            [a, c, d],
          ]) {
            batch.tri(v1, v2, v3, trim)
            batch.tri(v3, v2, v1, trim)
          }
        }
        const awning: Pt[] = [
          [x, z],
          [ex, ez],
          [ex + 2.5, ez],
          [x + 2.5, z],
        ]
        batch.cap(awning, 4.2, trim)
        batch.cap(awning, 3.9, trim, 'down')
        band(awning, awning, 3.9, 4.2, trim)
      }
    }
    addFrontage(batch, b, ring)
    if (quay) {
      batch.pitchedRoof(ring, wallTop, top, new THREE.Color(R.QUAY_ROOF))
    } else {
      const cap = upper !== ring ? upper : inset(0.985)
      band(upper, cap, wallTop, top, trim)
      batch.cap(cap, top, trim)
    }
  }
  for (const a of areas) terrain.cap(a.poly, a.kind === 'water' ? 0.08 : 0.015, new THREE.Color(a.kind === 'water' ? R.RIVER : R.LAWN))
  for (const r of roads) {
    const pedestrian = foot(r.kind),
      y = pedestrian ? 0.055 : 0.045
    const c = new THREE.Color(pedestrian ? R.FOOTPATH : R.ROAD)
    for (let i = 1; i < r.pts.length; i++) {
      const [x, z] = r.pts[i - 1],
        [ex, ez] = r.pts[i],
        length = Math.hypot(ex - x, ez - z)
      if (!length) continue
      const dx = (((ez - z) / length) * r.width) / 2,
        dz = ((-(ex - x) / length) * r.width) / 2
      terrain.tri([x + dx, y, z + dz], [x - dx, y, z - dz], [ex + dx, y, ez + dz], c)
      terrain.tri([ex + dx, y, ez + dz], [x - dx, y, z - dz], [ex - dx, y, ez - dz], c)
    }
  }
  addStreets(terrain)
  return [...batches.values(), terrain].map((batch) => batch.geometry())
}
export function City() {
  const material = useMemo(curtainWall, [])
  const meshes = useMemo(makeCity, [])
  useEffect(
    () => () => {
      material.dispose()
      meshes.forEach((g) => g.dispose())
    },
    [material, meshes],
  )
  return (
    <>
      {meshes.map((g, i) => (
        <mesh key={i} geometry={g} material={material} receiveShadow />
      ))}
    </>
  )
}
