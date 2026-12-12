// LIVE CITY wire format (CLAUDE.md Phase 8A). Binary, little-endian; byte 0 is the message type.
// Centimetres. East Coast Park extends beyond ±327 m, so flag 5 extends X to a signed 17-bit range.
//
// The flags byte on a position (and on each snapshot entry): bits 0–1 anim, bit 2 gone, bit 3 seated, bit 4 under an elevated footway.
// Versions grow by taking spare flag bits, never by changing a message's length, so a game or room that
// predates a bit still reads every message and ignores the bit: before bit 3 (sitting, 2026-11) a seated
// person reads as standing idle on the seat.

export const Op = {
  // game → room
  Hello: 0x01,
  Pos: 0x02,
  // room → game
  Welcome: 0x10,
  Join: 0x11,
  Leave: 0x12,
  Snap: 0x13,
  Count: 0x14,
  Correct: 0x15,
  CorrectWide: 0x16,
} as const

export type Anim = 0 | 1 | 2 // idle · walk · run
export const ANIMS = ['idle', 'walk', 'run'] as const
/** flags bit 2 on a snapshot entry: they just left your radius (hold their last pose). */
export const FLAG_GONE = 0b100
/** flags bit 3: seated, at the place on a seat their position names (the receiver looks the seat up). */
export const FLAG_SIT = 0b1000

const FLAG_UNDERPASS = 0b10000

export type Pose = { x: number; z: number; yaw: number; anim: Anim; sit: boolean; underpass?: boolean }
export type Entry = Pose & { slot: number; gone: boolean }

export type ServerMsg =
  | { op: typeof Op.Welcome; slot: number; member: boolean; tick: number; tookOver: boolean }
  | { op: typeof Op.Join; people: { slot: number; uid: string }[] }
  | { op: typeof Op.Leave; slots: number[] }
  | { op: typeof Op.Snap; tick: number; entries: Entry[] }
  | { op: typeof Op.Count; members: number }
  | { op: typeof Op.Correct; x: number; z: number }

export type ClientMsg = { op: typeof Op.Hello; token: string } | ({ op: typeof Op.Pos } & Pose)

// ---- quantization ----

const TAU = Math.PI * 2
export const qPos = (m: number) => Math.max(-65536, Math.min(65535, Math.round(m * 100)))
// The extension bit means the sign of the low 16 bits was inverted by the wrap.
// Legacy poses stay byte-identical throughout the original range.
const FLAG_WIDE_X = 0x20
const wideX = (x: number) => x < -32768 || x > 32767 ? FLAG_WIDE_X : 0
const readX = (x: number, flags: number) => dqPos(flags & FLAG_WIDE_X ? x + (x < 0 ? 65536 : -65536) : x)
const qZ = (m: number) => Math.max(-32768, Math.min(32767, qPos(m)))
export const dqPos = (q: number) => q / 100
export const qYaw = (rad: number) => ((Math.round((rad / TAU) * 256) % 256) + 256) % 256
export const dqYaw = (q: number) => (q / 256) * TAU
const flagsOf = (anim: Anim, gone = false, sit = false, underpass = false) => (anim & 0b11) | (gone ? FLAG_GONE : 0) | (sit ? FLAG_SIT : 0) | (underpass ? FLAG_UNDERPASS : 0)
const animOf = (flags: number) => Math.min(2, flags & 0b11) as Anim

// ---- uuid <-> 16 bytes ----

function writeUuid(v: DataView, at: number, uid: string) {
  const hex = uid.replace(/-/g, '')
  for (let i = 0; i < 16; i++) v.setUint8(at + i, parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0)
}
function readUuid(v: DataView, at: number) {
  let h = ''
  for (let i = 0; i < 16; i++) h += v.getUint8(at + i).toString(16).padStart(2, '0')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// ---- game → room ----

const enc = new TextEncoder()
const dec = new TextDecoder()

export function encodeHello(token: string): ArrayBuffer {
  const t = enc.encode(token)
  const out = new Uint8Array(1 + t.length)
  out[0] = Op.Hello
  out.set(t, 1)
  return out.buffer
}

/** `sit` may be left out (a load-test bot never sits). */
export function encodePos(p: Omit<Pose, 'sit'> & { sit?: boolean }): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(7))
  v.setUint8(0, Op.Pos)
  const x = qPos(p.x)
  v.setInt16(1, x, true)
  v.setInt16(3, qZ(p.z), true)
  v.setUint8(5, qYaw(p.yaw))
  v.setUint8(6, flagsOf(p.anim, false, p.sit, p.underpass) | wideX(x))
  return v.buffer
}

/** null = malformed. */
export function decodeClient(buf: ArrayBuffer): ClientMsg | null {
  if (buf.byteLength < 1) return null
  const v = new DataView(buf)
  switch (v.getUint8(0)) {
    case Op.Hello:
      return { op: Op.Hello, token: dec.decode(new Uint8Array(buf, 1)) }
    case Op.Pos:
      if (buf.byteLength !== 7) return null
      return {
        op: Op.Pos,
        x: readX(v.getInt16(1, true), v.getUint8(6)),
        z: dqPos(v.getInt16(3, true)),
        yaw: dqYaw(v.getUint8(5)),
        anim: animOf(v.getUint8(6)),
        ...(v.getUint8(6) & FLAG_UNDERPASS ? { underpass: true } : {}),
        sit: (v.getUint8(6) & FLAG_SIT) !== 0,
      }
    default:
      return null
  }
}

// ---- room → game ----

/** tookOver: this connection replaced the same person's other tab or device. */
export function encodeWelcome(slot: number, member: boolean, tick: number, tookOver = false): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(6))
  v.setUint8(0, Op.Welcome)
  v.setUint16(1, slot, true)
  v.setUint8(3, (member ? 1 : 0) | (tookOver ? 2 : 0))
  v.setUint16(4, tick & 0xffff, true)
  return v.buffer
}

export function encodeJoin(people: { slot: number; uid: string }[]): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(3 + people.length * 18))
  v.setUint8(0, Op.Join)
  v.setUint16(1, people.length, true)
  people.forEach((p, i) => {
    v.setUint16(3 + i * 18, p.slot, true)
    writeUuid(v, 5 + i * 18, p.uid)
  })
  return v.buffer
}

export function encodeLeave(slots: number[]): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(3 + slots.length * 2))
  v.setUint8(0, Op.Leave)
  v.setUint16(1, slots.length, true)
  slots.forEach((s, i) => v.setUint16(3 + i * 2, s, true))
  return v.buffer
}

/** Entries are already quantized (the room keeps poses quantized): x/z in cm, yaw 0–255. */
export type QEntry = { slot: number; qx: number; qz: number; qyaw: number; anim: Anim; sit: boolean; underpass?: boolean; gone: boolean }

export function encodeSnap(tick: number, entries: QEntry[]): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(5 + entries.length * 8))
  v.setUint8(0, Op.Snap)
  v.setUint16(1, tick & 0xffff, true)
  v.setUint16(3, entries.length, true)
  entries.forEach((e, i) => {
    const o = 5 + i * 8
    v.setUint16(o, e.slot, true)
    v.setInt16(o + 2, e.qx, true)
    v.setInt16(o + 4, e.qz, true)
    v.setUint8(o + 6, e.qyaw)
    v.setUint8(o + 7, flagsOf(e.anim, e.gone, e.sit, e.underpass) | wideX(e.qx))
  })
  return v.buffer
}

export function encodeCount(members: number): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(3))
  v.setUint8(0, Op.Count)
  v.setUint16(1, members, true)
  return v.buffer
}

export function encodeCorrect(x: number, z: number): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(5))
  v.setUint8(0, wideX(qPos(x)) ? Op.CorrectWide : Op.Correct)
  v.setInt16(1, qPos(x), true)
  v.setInt16(3, qZ(z), true)
  return v.buffer
}

/** null = malformed or unknown. */
export function decodeServer(buf: ArrayBuffer): ServerMsg | null {
  if (buf.byteLength < 1) return null
  const v = new DataView(buf)
  const len = buf.byteLength
  switch (v.getUint8(0)) {
    case Op.Welcome:
      if (len !== 6) return null
      return {
        op: Op.Welcome,
        slot: v.getUint16(1, true),
        member: (v.getUint8(3) & 1) === 1,
        tick: v.getUint16(4, true),
        tookOver: (v.getUint8(3) & 2) === 2,
      }
    case Op.Join: {
      if (len < 3) return null
      const n = v.getUint16(1, true)
      if (len !== 3 + n * 18) return null
      const people = []
      for (let i = 0; i < n; i++) people.push({ slot: v.getUint16(3 + i * 18, true), uid: readUuid(v, 5 + i * 18) })
      return { op: Op.Join, people }
    }
    case Op.Leave: {
      if (len < 3) return null
      const n = v.getUint16(1, true)
      if (len !== 3 + n * 2) return null
      const slots = []
      for (let i = 0; i < n; i++) slots.push(v.getUint16(3 + i * 2, true))
      return { op: Op.Leave, slots }
    }
    case Op.Snap: {
      if (len < 5) return null
      const n = v.getUint16(3, true)
      if (len !== 5 + n * 8) return null
      const entries: Entry[] = []
      for (let i = 0; i < n; i++) {
        const o = 5 + i * 8
        const flags = v.getUint8(o + 7)
        entries.push({
          slot: v.getUint16(o, true),
          x: readX(v.getInt16(o + 2, true), flags),
          z: dqPos(v.getInt16(o + 4, true)),
          yaw: dqYaw(v.getUint8(o + 6)),
          anim: animOf(flags),
          ...(flags & FLAG_UNDERPASS ? { underpass: true } : {}),
          sit: (flags & FLAG_SIT) !== 0,
          gone: (flags & FLAG_GONE) !== 0,
        })
      }
      return { op: Op.Snap, tick: v.getUint16(1, true), entries }
    }
    case Op.Count:
      if (len !== 3) return null
      return { op: Op.Count, members: v.getUint16(1, true) }
    case Op.CorrectWide:
    case Op.Correct:
      if (len !== 5) return null
      return { op: Op.Correct, x: readX(v.getInt16(1, true), v.getUint8(0) === Op.CorrectWide ? FLAG_WIDE_X : 0), z: dqPos(v.getInt16(3, true)) }
    default:
      return null
  }
}
