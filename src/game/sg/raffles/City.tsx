'use client'

import * as THREE from 'three'
import { useMemo, useEffect } from 'react'
import { lobby } from '../../../../shared/net/boatQuay'
import { WaterMaterial } from '../../scene/Water'
import { lights } from '../../materials'
import type { OsmBuilding, Pt } from '../osm'
import { SG } from '../palette'
import { RAFFLES_OSM } from './osm.generated'
import { buildings, foot, lobbyOutline, pavilionIds, porticoColumns } from './layout'
import { kerbRuns, pavingY, streetLamps } from './streets'
import { southernSkyline } from './southernSkyline'
import { R } from './palette'
import { addQuayPaving, addFrontage, addStreets, arcadeFront, chuliaPiers, marketArcadeFins, ofcCanopy, ofcGreenWall } from './streetMesh'
import { arcadeEntrance, chevronCrownEastLimit, chuliaPodium, isArcadeFront, northeastSetbacks, ofcPlaza, republicGraniteTop, towerOverrides, westPodium } from './overrides'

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
            vec2 seam=min(cell,1.-cell);
            float mullion=smoothstep(.012-aa.x,.02+aa.x,seam.x);
            float transom=smoothstep(.022-aa.y,.05+aa.y,seam.y);
            vec3 paneColor=vColor.rgb*(.76+.39*reflection+.17*stack);
            vec3 frameColor=mix(vec3(.40,.46,.47),vColor.rgb*1.35,transom);
            diffuseColor.rgb=mix(frameColor,paneColor,mullion*transom)*mix(1.,.42,night);
            lit=.13*stack*mullion*transom;
          }
          if(abs(skin-4.)<.25) {
            float shutter=smoothstep(.16,.2,min(cell.x,1.-cell.x))*smoothstep(.15,.21,min(cell.y,1.-cell.y));
            float slat=.76+.18*smoothstep(.1,.35,fract(cell.y*12.));
            diffuseColor.rgb=mix(vColor.rgb,vColor.rgb*vec3(.33,.49,.40)*slat,shutter);
            lit=0.;
          }
        }
        if(abs(skin-10.)<.25 || abs(skin-11.)<.25) {
          vec2 p=world.xz;
          if(skin<10.5) {
            p=vec2(p.x*.8+p.y*.6,-p.x*.6+p.y*.8)/vec2(.34,.17);
            p.x+=mod(floor(p.y),2.)*.5;
          } else p/=1.4;
          vec2 edge=min(fract(p),1.-fract(p));
          vec2 aa=max(fwidth(p),vec2(.002));
          vec2 tile=smoothstep(vec2(.008)-aa,vec2(.016)+aa,edge);
          diffuseColor.rgb*=mix(.68,1.,min(tile.x,tile.y));
        }
        vec3 skylight=vec3(0.);
        if(abs(skin-12.)<.25) {
          // OFC canopy: a triangular steel grid of pale panes, a few in colour.
          vec2 p=world.xz/${ofcPlaza.pitch.toFixed(2)};
          vec2 q=vec2(p.x-p.y*.57735,p.y*1.1547);
          vec2 f=fract(q);
          float upper=step(1.,f.x+f.y);
          float edge=upper>.5?min(min(1.-f.x,1.-f.y),f.x+f.y-1.):min(min(f.x,f.y),1.-f.x-f.y);
          float aa=max(fwidth(q.x),.002);
          float glazed=smoothstep(.035-aa,.035+aa,edge);
          float pick=fract(sin(dot(floor(q)+upper*.5,vec2(41.3,17.9)))*9137.31);
          // Daylight through the glass: the pale panes are lifted and cooled against the warm bounce from the paving.
          vec3 tint=pick<.025?vec3(.30,.50,.86):pick<.045?vec3(.86,.30,.26):pick<.065?vec3(.38,.66,.36):pick<.085?vec3(.96,.82,.30):pick<.1?vec3(.95,.56,.25):diffuseColor.rgb*vec3(1.1,1.26,1.4);
          diffuseColor.rgb=mix(vec3(.46,.5,.53),tint,glazed)*mix(1.,.45,night);
          skylight=tint*vec3(.3,.36,.44)*glazed*(1.-night);
        }
        if(abs(skin-13.)<.25) {
          // OFC planted wall: broad dark and light patches over a fine leaf grain.
          vec2 p=vec2(world.x+world.z,world.y);
          float blot=sin(p.x*.09+sin(p.y*.21)*1.7)+sin(p.y*.17+p.x*.05)*.8+sin(p.x*.031-p.y*.07)*.9;
          float grain=.5+.25*sin(p.x*3.7+sin(p.y*4.3)*2.)+.25*sin(p.y*5.1-p.x*1.9);
          diffuseColor.rgb=mix(vColor.rgb*.7,vColor.rgb*1.45,smoothstep(-.4,.6,blot))*(.86+.24*grain)*mix(1.,.4,night);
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
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=skylight+night*lit*mix(vec3(.58,.52,.42),vec3(.92,.77,.56),fract(floor(bay.y)*.381));',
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
    if (b.id === ofcPlaza.roof) {
      ofcCanopy(batch, p)
      continue
    }
    const color = new THREE.Color((quay ? pastel : stone)[b.id % (quay ? pastel : stone).length])
    if (b.id === 126012559) color.set(R.PAVILION_IVORY)
    if (b.colour && !quay) color.lerp(new THREE.Color(b.colour), 0.55)
    const override = towerOverrides[b.id]
    if (override) color.set(override.color)
    batch.skin =
      override?.finish === 'punched' || override?.finish === 'stone' ? 1 : override?.finish === 'bands' ? 2 : override?.finish === 'glass' ? 3 : 0
    if (quay) batch.skin = 4
    if (override?.finish === 'screen') batch.skin = 5
    const arcade = b.id === arcadeEntrance.id
    if (arcade) {
      color.set(R.ARCADE_STONE)
      batch.skin = 2
    }
    const top = override?.height ?? b.height,
      bottom = b.minHeight
    const winding = THREE.ShapeUtils.isClockWise(p.map(([x, z]) => new THREE.Vector2(x, z)))
    const ring = winding ? p : [...p].reverse()
    const inset = (s: number): Pt[] => ring.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s])
    const floorsPerMetre = (b.levels || Math.round(b.height / 3.9)) / Math.max(top, 0.1)
    function band(low: readonly Pt[], high: readonly Pt[], y: number, h: number, paint: THREE.Color, windows = false, skip?: (a: Pt, b: Pt) => boolean) {
      let offset = b.id % 29
      // Keep the existing window grid aligned above Singapore Land Tower's podium.
      const v0 = b.id === 46595418 ? y * floorsPerMetre : 0
      const v = v0 + (h - y) * floorsPerMetre
      for (let i = 0; i < low.length; i++) {
        const j = (i + 1) % low.length
        const a = [low[i][0], y, low[i][1]],
          d = [low[j][0], y, low[j][1]]
        const c = [high[j][0], h, high[j][1]],
          e = [high[i][0], h, high[i][1]]
        const bays = Math.max(1, Math.round(Math.hypot(a[0] - d[0], a[2] - d[2]) / (quay ? 2 : 3.1)))
        if (skip?.(low[i], low[j])) {
          offset += bays
          continue
        }
        const u = offset,
          w = u + bays
        batch.tri(a, d, c, paint, windows ? [u, v0, w, v0, w, v] : undefined)
        batch.tri(a, c, e, paint, windows ? [u, v0, w, v, u, v] : undefined)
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
      const wall: Pt[] = [[lobby.minX,lobby.minZ],[lobby.minX,lobby.maxZ],[lobby.maxX,lobby.maxZ],[lobby.maxX,lobby.minZ]]
      band(wall, wall, 0, chuliaPodium.height, new THREE.Color(R.DARK_GLASS), true)
      batch.skin = 11
      batch.cap(ring, chuliaPodium.height, trim, 'down')
      batch.skin = 1
      band(ring, ring, chuliaPodium.height, wallTop, color, true)
      chuliaPiers(batch)
    } else if (override?.finish === 'granite') {
      band(ring, ring, bottom, republicGraniteTop, new THREE.Color(R.ROSE_GRANITE), true)
      upper = inset(0.9)
      band(ring, upper, republicGraniteTop, wallTop, color, true)
    } else if (arcade) {
      band(ring, ring, bottom, wallTop, color, true, isArcadeFront)
      arcadeFront(batch, ring, wallTop, color, (y) => y * floorsPerMetre)
      batch.skin = 2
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
        const length = Math.hypot(ex - x, ez - z)
        const ux = (ex - x) / length, uz = (ez - z) / length
        const at = (u: number, y: number, out: number) => [x + ux * u - uz * out, y, z + uz * u + ux * out]
        const fromZ = (localZ: number) => (localZ - z) / uz
        const face = (l: number, r: number, lo: number, hi: number, out: number, paint: THREE.Color, glazing = false) => {
          const a = at(l, lo, out), b = at(r, lo, out), c = at(r, hi, out), d = at(l, hi, out)
          batch.tri(a, b, c, paint, glazing ? [l / 2.2, lo / 1.8, r / 2.2, lo / 1.8, r / 2.2, hi / 1.8] : undefined)
          batch.tri(a, c, d, paint, glazing ? [l / 2.2, lo / 1.8, r / 2.2, hi / 1.8, l / 2.2, hi / 1.8] : undefined)
        }
        const canopyBottom = 4.1, canopyTop = 4.42
        const recess = new THREE.Color(SG.ONE_RAFFLES_SHOP_RECESS)
        const silver = new THREE.Color(R.PAVILION_CORNICE)
        const lobbyGlass = new THREE.Color(SG.ONE_RAFFLES_PODIUM_GLASS)
        const cladding = new THREE.Color(SG.ONE_RAFFLES_CANOPY_TRIM)
        const northStart = length - 13
        const entry = fromZ(westPodium.entryCentreZ)
        const entryLeft = entry - 4.8, entryRight = entry + 4.8

        face(0, length, 0, canopyTop, 0.035, recess)
        batch.skin = 6
        face(0, entryLeft, 0.28, canopyBottom, 0.12, lobbyGlass, true)
        face(entryRight, northStart, 0.28, canopyBottom, 0.12, lobbyGlass, true)
        face(northStart, length, 0.16, canopyBottom, 0.06, new THREE.Color(R.SEA_GLASS), true)
        face(entryLeft, entryRight, 0.16, 3.6, 0.06, new THREE.Color(SG.ONE_RAFFLES_ENTRY_GLASS), true)
        face(0, length, canopyTop, wallTop, 0.045, lobbyGlass, true)
        // Keep the transom grid aligned across the glass V.
        const center = fromZ(westPodium.sailCentreZ)
        const span = 15, sailTop = 23, sailTip = 4.55, sailTrim = 0.37
        const sailLeft = Math.max(sailTrim / 2, center - span)
        const sailRight = Math.min(length - sailTrim / 2, center + span)
        const left = at(sailLeft, sailTop, 0.08)
        const tip = at(center, sailTip, 0.08)
        const right = at(sailRight, sailTop, 0.08)
        batch.tri(left, tip, right, new THREE.Color(R.PODIUM_GLASS), [
          sailLeft / 2.2, sailTop / 1.8, center / 2.2, sailTip / 1.8, sailRight / 2.2, sailTop / 1.8,
        ])
        batch.skin = 0
        face(entry - 2.1, entry + 2.1, 3.12, 3.23, 0.075, cladding)
        for (const offset of [-2.1, 0, 2.1]) {
          face(entry + offset - 0.06, entry + offset + 0.06, 0.16, 3.23, 0.075, cladding)
        }
        const diagonal = (a: number, ay: number, b: number, by: number, width: number, depth: number, paint: THREE.Color) => {
          const v0 = at(a - width / 2, ay, depth), v1 = at(a + width / 2, ay, depth)
          const v2 = at(b - width / 2, by, depth), v3 = at(b + width / 2, by, depth)
          batch.tri(v0, v1, v3, paint)
          batch.tri(v0, v3, v2, paint)
        }
        diagonal(center, sailTip, sailLeft, sailTop, sailTrim, 0.11, silver)
        diagonal(center, sailTip, sailRight, sailTop, sailTrim, 0.11, silver)
        face(sailLeft, sailRight, sailTop - 0.11, sailTop + 0.11, 0.11, silver)

        const along = (u: number, out: number): Pt => [x + ux * u - uz * out, z + uz * u + ux * out]
        const northDepth = 3.7, canopyDepth = 2.5
        const awning: Pt[] = [
          along(0, 0), along(0, canopyDepth), along(northStart, canopyDepth),
          along(northStart, northDepth), along(length, northDepth), along(length, 0),
        ]
        batch.cap(awning, canopyTop, cladding)
        batch.cap(awning, canopyBottom, cladding, 'down')
        band(awning, awning, canopyBottom, canopyTop, cladding)
        const panel = new THREE.Color(SG.ONE_RAFFLES_SOFFIT_PANEL)
        batch.skin = 8
        for (let column = 0; column < 12; column++) {
          const l = northStart + (column * 13) / 12, r = l + 13 / 12
          for (let row = 0; row < 3; row++) {
            const inner = (row * northDepth) / 3, outer = ((row + 1) * northDepth) / 3
            batch.cap([along(l + 0.045, inner + 0.045), along(l + 0.045, outer - 0.045),
              along(r - 0.045, outer - 0.045), along(r - 0.045, inner + 0.045)], canopyBottom - 0.025, panel, 'down')
          }
        }
        batch.skin = 0

        const gableY = canopyBottom + 0.04, apexY = 10.1, gableOut = canopyDepth + 0.18
        const gable = new THREE.Color(SG.ONE_RAFFLES_ENTRY_GABLE)
        const a = at(entryLeft, gableY, gableOut), b = at(entryRight, gableY, gableOut), peak = at(entry, apexY, gableOut)
        batch.tri(a, b, peak, gable)
        const courseJoint = gable.clone().multiplyScalar(0.67)
        for (let y = gableY + 0.28; y < apexY - 0.2; y += 0.28) {
          const halfWidth = (entryRight - entry) * (apexY - y - 0.04) / (apexY - gableY)
          face(entry - halfWidth, entry + halfWidth, y, y + 0.04, gableOut + 0.012, courseJoint)
        }
        const back = at(entry, apexY, 0.05)
        batch.tri(a, peak, back, cladding)
        batch.tri(a, back, at(entryLeft, gableY, 0.05), cladding)
        batch.tri(b, back, peak, cladding)
        batch.tri(b, at(entryRight, gableY, 0.05), back, cladding)
        diagonal(entryLeft, gableY, entry, apexY, 0.25, gableOut + 0.025, silver)
        diagonal(entryRight, gableY, entry, apexY, 0.25, gableOut + 0.025, silver)
        face(entryLeft, entryRight, gableY - 0.14, gableY, gableOut + 0.025, silver)
      }
    }
    ofcGreenWall(batch, b.id, ring, wallTop)
    addFrontage(batch, b, ring)
    if (quay) {
      batch.pitchedRoof(ring, wallTop, top, new THREE.Color(R.QUAY_ROOF))
    } else {
      const cap = upper !== ring || b.id === 939684168 ? upper : inset(0.985)
      band(upper, cap, wallTop, top, trim)
      batch.cap(cap, top, trim)
    }
  }
  for (const a of areas) if (a.kind !== 'water') terrain.cap(a.poly, 0.015, new THREE.Color(R.LAWN))
  for (const r of roads) {
    const pedestrian = foot(r.kind),
      y = pedestrian ? pavingY.path : pavingY.asphalt
    const c = new THREE.Color(pedestrian ? R.FOOTPATH : R.ROAD)
    for (let i = 1; i < r.pts.length; i++) {
      if (!pedestrian && kerbRuns.some((run) => run.road === r && run.i === i - 1)) continue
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
  addQuayPaving(terrain)
  addStreets(terrain)
  return [...batches.values(), terrain].map((batch) => batch.geometry())
}
export function City() {
  const material = useMemo(curtainWall, [])
  const meshes = useMemo(makeCity, [])
  const river = useMemo(() => {
    const batch = new Faces()
    for (const area of areas) if (area.kind === 'water') batch.cap(area.poly,.08,new THREE.Color(R.RIVER))
    return batch.geometry()
  }, [])
  useEffect(
    () => () => {
      river.dispose()
      material.dispose()
      meshes.forEach((g) => g.dispose())
    },
    [material, meshes, river],
  )
  return (
    <>
      <mesh geometry={river}><WaterMaterial tint={R.RIVER} /></mesh>
      {meshes.map((g, i) => (
        <mesh key={i} geometry={g} material={material} receiveShadow />
      ))}
    </>
  )
}
