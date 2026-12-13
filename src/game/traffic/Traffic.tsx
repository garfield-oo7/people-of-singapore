'use client'

import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DynamicDrawUsage, Frustum, InstancedBufferAttribute, Matrix4, Object3D, Sphere, type InstancedMesh } from 'three'
import { C } from '@/lib/palette'
import { isTouch } from '../device'
import { lights } from '../materials'
import { bodies, player } from '../people/bodies'
import { registerMovingVehicleBodies, type MovingVehicleBody } from './collision'
import { lanePose } from './lanes'
import { spawnTraffic, STEP, stepTraffic, VEHICLES, type DistrictTraffic, type VehicleKind } from './simulation'
import { vehicleGeometry, vehicleMaterial } from './vehicleGeometry'

const KINDS: readonly VehicleKind[] = ['car', 'taxi', 'bus']
const CAR_COLORS = [C.WALL_WHITE, C.WALL_POWDER, C.CONCRETE_WARM, C.STEEL].map((hex) => new Color(hex))

export function Traffic({ plan }: { plan: DistrictTraffic }) {
  const runs = useMemo(() => plan.movingEnabled
    ? plan.routes.map((route) => ({ route, fleet: spawnTraffic(route, isTouch) }))
    : [], [plan])
  const clock = useRef(0)
  const movingBodies = useMemo<MovingVehicleBody[]>(() => [], [plan])
  const batches = useMemo(() => KINDS.flatMap((kind) => {
    const moving = runs.flatMap(({ route, fleet }) => fleet.filter((v) => v.kind === kind).map((v) => ({ lane: route.lane, v })))
    const parked = kind === 'car' ? plan.parked : []
    const count = moving.length + parked.length
    if (!count) return []
    const geometry = vehicleGeometry(kind)
    const lamps = new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage)
    geometry.setAttribute('lampEnabled', lamps)
    return [{ kind, moving, parked, count, geometry, lamps }]
  }), [plan, runs])
  const night = useMemo(() => ({ value: 0 }), [])
  const material = useMemo(() => vehicleMaterial(night), [night])
  const meshes = useRef(new Map<VehicleKind, InstancedMesh>())
  const scratch = useMemo(() => ({
    pose: new Object3D(), sphere: new Sphere(), frustum: new Frustum(), view: new Matrix4(), people: [] as { x: number; y: number; z: number }[],
  }), [])
  useLayoutEffect(() => {
    for (const mesh of meshes.current.values()) {
      mesh.count = 0
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    }
  }, [batches])
  useLayoutEffect(() => () => {
    for (const batch of batches) batch.geometry.dispose()
  }, [batches])
  useLayoutEffect(() => () => material.dispose(), [material])
  useLayoutEffect(() => registerMovingVehicleBodies(movingBodies), [movingBodies])

  useFrame(({ camera }, delta) => {
    if (runs.length) clock.current += Math.min(delta, 0.15)
    if (clock.current >= STEP) {
      const people = scratch.people
      people.length = 0
      for (const body of bodies.values()) people.push(body)
      if (player.pos) people.push(player.pos)
      while (clock.current >= STEP) {
        for (const { route, fleet } of runs) stepTraffic(route, fleet, people)
        clock.current -= STEP
      }
    }
    night.value = lights.value
    const { pose, sphere, frustum, view } = scratch
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    movingBodies.length = 0
    for (const { kind, moving, parked, lamps } of batches) {
      const mesh = meshes.current.get(kind)
      if (!mesh) continue
      let n = 0
      sphere.radius = VEHICLES[kind].length / 2 + 1.6
      const write = (p: { x: number; y: number; z: number; yaw: number; pitch?: number }, color: number, moving: boolean) => {
        pose.position.set(p.x, p.y, p.z)
        sphere.center.copy(pose.position)
        sphere.center.y += 1
        if (!frustum.intersectsSphere(sphere)) return
        pose.rotation.set(p.pitch ?? 0, p.yaw, 0, 'YXZ')
        pose.updateMatrix()
        mesh.setMatrixAt(n, pose.matrix)
        if (kind === 'car') mesh.setColorAt(n, CAR_COLORS[color % CAR_COLORS.length])
        lamps.setX(n, moving ? 1 : 0)
        n++
      }
      for (const [i, p] of parked.entries()) write(p, i, false)
      for (const [i, { lane, v }] of moving.entries()) {
        if (v.waiting) continue
        const vehiclePose = lanePose(lane, v.at)
        movingBodies.push({ kind, pose: vehiclePose })
        write(vehiclePose, i + parked.length, true)
      }
      mesh.count = n
      mesh.visible = n > 0
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true
        lamps.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
    }
  }, -1)
  return (
    <group name="Traffic">
      {batches.map(({ kind, count, geometry }) => (
        <instancedMesh key={kind} name={kind} args={[geometry, material, count]} frustumCulled={false} castShadow={!isTouch}
          ref={(mesh) => { if (mesh) meshes.current.set(kind, mesh); else meshes.current.delete(kind) }} />
      ))}
    </group>
  )
}
