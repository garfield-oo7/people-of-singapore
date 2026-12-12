import { describe, expect, it } from 'vitest'
import {
  Op,
  decodeClient,
  decodeServer,
  encodeCorrect,
  encodeCount,
  encodeHello,
  encodeJoin,
  encodeLeave,
  encodePos,
  encodeSnap,
  encodeWelcome,
  qPos,
  qYaw,
} from './protocol'
import { parseRoom, roomName } from './config'

const uid = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0'

describe('game → room', () => {
  it('round-trips a position (cm, 1/256 turn)', () => {
    const m = decodeClient(encodePos({ x: 12.345, z: -45.99, yaw: Math.PI / 2, anim: 2 }))
    expect(m).toMatchObject({ op: Op.Pos, x: 12.35, z: -45.99, anim: 2, sit: false })
    if (m?.op !== Op.Pos) throw new Error()
    expect(m.yaw).toBeCloseTo(Math.PI / 2, 1)
  })

  it('carries sitting in the same 7 bytes, apart from the walk/run/idle state', () => {
    for (const anim of [0, 1, 2] as const) {
      const buf = encodePos({ x: -3.2, z: 8.26, yaw: 1, anim, sit: true })
      expect(buf.byteLength).toBe(7)
      expect(decodeClient(buf)).toMatchObject({ x: -3.2, z: 8.26, anim, sit: true })
    }
  })

  it('reads a position from a game that predates sitting as standing', () => {
    // op, x cm, z cm, yaw, flags = anim only
    const old = new Uint8Array([Op.Pos, 0x2c, 0x01, 0x9c, 0xff, 64, 0])
    expect(decodeClient(old.buffer)).toEqual({ op: Op.Pos, x: 3, z: -1, yaw: Math.PI / 2, anim: 0, sit: false })
  })

  it('round-trips the login token', () => {
    expect(decodeClient(encodeHello('eyJ.abc.def'))).toEqual({ op: Op.Hello, token: 'eyJ.abc.def' })
  })

  it('rejects junk', () => {
    expect(decodeClient(new ArrayBuffer(0))).toBeNull()
    expect(decodeClient(new Uint8Array([Op.Pos, 1, 2]).buffer)).toBeNull()
    expect(decodeClient(new Uint8Array([0x7f]).buffer)).toBeNull()
  })
})

describe('room → game', () => {
  it('round-trips welcome, join, leave, count, correct', () => {
    expect(decodeServer(encodeWelcome(7, true, 70001))).toEqual({ op: Op.Welcome, slot: 7, member: true, tick: 70001 & 0xffff, tookOver: false })
    expect(decodeServer(encodeWelcome(2, true, 5, true))).toMatchObject({ member: true, tookOver: true })
    expect(decodeServer(encodeJoin([{ slot: 3, uid }]))).toEqual({ op: Op.Join, people: [{ slot: 3, uid }] })
    expect(decodeServer(encodeLeave([3, 9]))).toEqual({ op: Op.Leave, slots: [3, 9] })
    expect(decodeServer(encodeCount(42))).toEqual({ op: Op.Count, members: 42 })
    expect(decodeServer(encodeCorrect(1.5, -2))).toEqual({ op: Op.Correct, x: 1.5, z: -2 })
  })

  it('round-trips a snapshot, including someone leaving the radius', () => {
    const m = decodeServer(
      encodeSnap(12, [
        { slot: 1, qx: qPos(3.21), qz: qPos(-4), qyaw: qYaw(0), anim: 1, sit: false, gone: false },
        { slot: 2, qx: 0, qz: 0, qyaw: 0, anim: 0, sit: false, gone: true },
      ]),
    )
    expect(m).toMatchObject({
      op: Op.Snap,
      tick: 12,
      entries: [
        { slot: 1, x: 3.21, z: -4, anim: 1, sit: false, gone: false },
        { slot: 2, sit: false, gone: true },
      ],
    })
  })

  it('tells you who is sitting, in the same 8 bytes an entry always took', () => {
    const buf = encodeSnap(3, [
      { slot: 4, qx: qPos(-22.35), qz: qPos(8.26), qyaw: qYaw(Math.PI), anim: 0, sit: true, gone: false },
      { slot: 5, qx: 0, qz: 0, qyaw: 0, anim: 2, sit: true, gone: true },
      { slot: 6, qx: 0, qz: 0, qyaw: 0, anim: 1, sit: false, gone: false },
    ])
    expect(buf.byteLength).toBe(5 + 3 * 8)
    expect(decodeServer(buf)).toMatchObject({
      entries: [
        { slot: 4, x: -22.35, z: 8.26, anim: 0, sit: true, gone: false },
        { slot: 5, anim: 2, sit: true, gone: true },
        { slot: 6, anim: 1, sit: false, gone: false },
      ],
    })
  })

  it('reads a snapshot from a room that predates sitting as everyone standing', () => {
    // op, tick, count 1; slot 7, x 0, z 0, yaw 0, flags = walk
    const old = new Uint8Array([Op.Snap, 9, 0, 1, 0, 7, 0, 0, 0, 0, 0, 0, 1])
    expect(decodeServer(old.buffer)).toEqual({ op: Op.Snap, tick: 9, entries: [{ slot: 7, x: 0, z: 0, yaw: 0, anim: 1, sit: false, gone: false }] })
  })

  it('rejects a truncated snapshot', () => {
    const buf = encodeSnap(1, [{ slot: 1, qx: 0, qz: 0, qyaw: 0, anim: 0, sit: false, gone: false }])
    expect(decodeServer(buf.slice(0, buf.byteLength - 1))).toBeNull()
  })

  it('keeps facing in 0–255 for any angle', () => {
    for (const a of [-10, -Math.PI, 0, 0.001, Math.PI * 2, 50]) {
      const q = qYaw(a)
      expect(q).toBeGreaterThanOrEqual(0)
      expect(q).toBeLessThan(256)
    }
  })
})

describe('room names', () => {
  it('round-trips and refuses unknown districts', () => {
    expect(parseRoom(roomName('tanjongpagar', 2))).toEqual({ district: 'tanjongpagar', shard: 2 })
    expect(parseRoom(roomName('raffles', 1))).toEqual({ district: 'raffles', shard: 1 })
    expect(parseRoom('onenorth#1')).toBeNull()
    expect(parseRoom('tanjongpagar#0')).toBeNull()
    expect(parseRoom('tanjongpagar')).toBeNull()
  })
})

it('relays a stationary underpass pose in the spare flag bit and clears it on the deck', () => {
  const pose = { x: -77, z: -20, yaw: 0, anim: 0, sit: false } as const
  for (const underpass of [true, false]) {
    const packet = encodePos({ ...pose, underpass })
    expect(packet.byteLength).toBe(7)
    const received = decodeClient(packet)
    if (received?.op !== Op.Pos) throw new Error('expected a position packet')
    expect(!!received.underpass).toBe(underpass)
    const snap = encodeSnap(1, [{ ...received, qx: qPos(received.x), qz: qPos(received.z), qyaw: 0, slot: 1, gone: false }])
    expect(snap.byteLength).toBe(13)
    const result = decodeServer(snap)
    if (result?.op !== Op.Snap) throw new Error('expected a room snapshot')
    expect(!!result.entries[0].underpass).toBe(underpass)
  }
})

it.each([-358, -327.69, -327.68, 327.67, 327.68, 335.9, 411, 426])('keeps East Coast Park x=%s distinct in positions, snapshots and corrections', x => {
  const pose = { x, z: 73.2, yaw: 0, anim: 0 as const, sit: false }
  const buf = encodePos(pose)
  expect(buf.byteLength).toBe(7)
  expect(decodeClient(buf)).toMatchObject(pose)
  expect(decodeServer(encodeSnap(0, [{ ...pose, qx: qPos(x), qz: qPos(pose.z), qyaw: 0, slot: 9, gone: false }]))).toMatchObject({ entries: [pose] })
  expect(decodeServer(encodeCorrect(x, pose.z))).toEqual({ op: Op.Correct, x, z: pose.z })
})
