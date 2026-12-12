// The same wire format is used for local tabs and the authenticated room.
// 100 ms of 12 kHz companded mono speech per frame, no audio in idle rooms.
export const NEAR_METRES = 14
export const TEXT_LIMIT = 240
export const SPEECH_HZ = 12000
export const SAMPLES = 1200
export type Position = { x: number; z: number; underpass?: boolean }
export type Speech = { text: string } | { audio: string }

export function volume(a: Position, b: Position) {
  if (!!a.underpass !== !!b.underpass) return 0
  const d = Math.hypot(a.x - b.x, a.z - b.z)
  return d < NEAR_METRES ? Math.min(1, (NEAR_METRES - d) / 11) : 0
}

// Construct a fresh object. A client may never supply a sender, position or gain.
export function speech(value: unknown): Speech | null {
  if (!value || typeof value !== 'object') return null
  if ('text' in value && typeof value.text === 'string' && value.text.length <= TEXT_LIMIT) {
    const text = value.text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim()
    return text ? { text } : null
  }
  if ('audio' in value && typeof value.audio === 'string' && value.audio.length === SAMPLES * 4 / 3 &&
      /^[A-Za-z0-9+/]+$/.test(value.audio)) return { audio: value.audio }
  return null
}
