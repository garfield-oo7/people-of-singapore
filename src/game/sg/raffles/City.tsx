'use client'

import * as THREE from 'three'
import { useMemo, useEffect } from 'react'
import { lights } from '../../materials'
import type { OsmBuilding, Pt } from '../osm'
import { RAFFLES_OSM } from './osm.generated'
import { foot, pavilionIds, visualHeight } from './layout'

const { areas, buildings, roads } = RAFFLES_OSM
/** Boat Quay's shophouse row on the river */
const onQuay = (b: OsmBuilding) => b.street === 'Boat Quay'

// UVs measure bays and storeys. All towers share one shader, including the
// night windows. Their spandrels, columns and ceiling lights cost no meshes.
function curtainWall() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.59, metalness: 0.12, side: THREE.DoubleSide })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.night = lights
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 bay; varying vec3 world;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nbay=uv; world=position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float night; varying vec2 bay; varying vec3 world;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float pane=0., lit=0.;
        if(bay.y>=0.){
          vec2 cell=fract(bay);
          vec2 aa=clamp(fwidth(bay),.002,.16);
          float frame=smoothstep(.055-aa.x,.055+aa.x,min(cell.x,1.-cell.x));
          float horizontal=smoothstep(.17-aa.y,.17+aa.y,cell.y)*(1.-smoothstep(.94-aa.y,.94+aa.y,cell.y));
          pane=frame*horizontal;
          float stack=fract(sin(dot(floor(bay*vec2(.333,1.)),vec2(12.7,78.1)))*4578.14);
          float reflection= .5+.5*sin(world.x*.13+world.z*.11+world.y*.055);
          vec3 glass=mix(vec3(.065,.14,.17),diffuseColor.rgb*.9,reflection*.68+stack*.2);
          float sill=smoothstep(.85,.94,cell.y)*.1;
          diffuseColor.rgb=mix(diffuseColor.rgb,glass + sill,pane);
          lit=smoothstep(.56,.62,stack)*pane;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=night*lit*mix(vec3(.33,.42,.40),vec3(.88,.53,.23),fract(floor(bay.y)*.381));',
      )
  }
  return m
}

class Faces {
  xyz: number[] = []
  colors: number[] = []
  uv: number[] = []
  tri(a: number[], b: number[], c: number[], color: THREE.Color, uv = [0, -1, 0, -1, 0, -1]) {
    this.xyz.push(...a, ...b, ...c)
    this.colors.push(...color.toArray(), ...color.toArray(), ...color.toArray())
    this.uv.push(...uv)
  }
  roof(p: readonly Pt[], y: number, c: THREE.Color) {
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(
      p.map(([x, z]) => new THREE.Vector2(x, -z)),
      [],
    )) {
      this.tri([p[a][0], y, p[a][1]], [p[b][0], y, p[b][1]], [p[d][0], y, p[d][1]], c)
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeVertexNormals()
    return g
  }
}
const stone = ['#B5CAC9', '#829FAE', '#ABB3AE', '#A8BFCE', '#CEC5B3', '#8DADAD']
const pastel = ['#D9B685', '#A7BBAC', '#D2A092', '#D9C8A6']
function makeCity() {
  const batches = new Map<string, Faces>()
  const terrain = new Faces()
  for (const b of buildings) {
    // This five-storey part sits entirely inside the separately mapped six-storey podium.
    if (pavilionIds.includes(b.id) || b.id === 407705492) continue
    const p = b.poly,
    quay = onQuay(b),
      cx = p.reduce((s, v) => s + v[0], 0) / p.length,
      cz = p.reduce((s, v) => s + v[1], 0) / p.length
    const cell = Math.floor(cx / 120) + ',' + Math.floor(cz / 120)
    const batch = batches.get(cell) ?? new Faces()
    batches.set(cell, batch)
    const color = new THREE.Color((quay ? pastel : stone)[b.id % (quay ? pastel : stone).length])
    if (b.colour && !quay) color.lerp(new THREE.Color(b.colour), 0.55)
    const top = visualHeight(b.height),
      bottom = visualHeight(b.minHeight)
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
    band(ring, ring, bottom, wallTop, color, true)
    // Slender projecting fins emphasise the triangular tower's split crown.
    // Each fin uses the same batch as the shaft, including its bevelled tip.
    if ([325793737, 325793773, 46595418].includes(b.id)) {
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i],
          [ex, ez] = ring[(i + 1) % ring.length]
        const length = Math.hypot(ex - x, ez - z)
        const dx = (ex - x) / length,
          dz = (ez - z) / length
        const count = Math.floor(length / 5.5)
        for (let j = 0; j < count; j++) {
          const t = (j + 0.5) / count,
            fx = x + t * (ex - x),
            fz = z + t * (ez - z)
          const rib: Pt[] = [
            [fx - dx * 0.2, fz - dz * 0.2],
            [fx - dz * 0.54 - dx * 0.13, fz + dx * 0.54 - dz * 0.13],
            [fx - dz * 0.54 + dx * 0.13, fz + dx * 0.54 + dz * 0.13],
            [fx + dx * 0.2, fz + dz * 0.2],
          ]
          band(rib, rib, Math.max(bottom, 8), wallTop, trim)
          batch.roof(rib, wallTop, trim)
        }
      }
    }
    // Two bands stand proud of each tall office shaft. The upper cornice and
    // the intermediate plant room break the silhouette even at grazing angles.
    if (b.height > 85 && bottom < 12 && p.length >= 4) {
      const extended = inset(1.018)
      for (const y of [top * 0.52, top - 2.1]) {
        if (y <= bottom + 0.5) continue
        band(ring, extended, y, y + 0.13, trim)
        band(extended, extended, y + 0.13, y + 0.56, trim)
        band(extended, ring, y + 0.56, y + 0.64, trim)
      }
    }
    const cap = inset(quay ? 0.76 : 0.985)
    band(ring, cap, wallTop, top, quay ? new THREE.Color('#AB694F') : trim)
    batch.roof(cap, top, quay ? new THREE.Color('#AE7058') : trim)
  }
  for (const a of areas) terrain.roof(a.poly, a.kind === 'water' ? 0.08 : 0.015, new THREE.Color(a.kind === 'water' ? '#609C9C' : '#A8B69A'))
  for (const r of roads) {
    const pedestrian = foot(r.kind),
      y = pedestrian ? 0.055 : 0.045
    const c = new THREE.Color(pedestrian ? '#CABDA9' : '#62676C')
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
