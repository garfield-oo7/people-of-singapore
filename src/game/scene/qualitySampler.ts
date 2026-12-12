const WINDOW_MS = 250
const WINDOWS = 10

export function createQualitySampler() {
  const averages: number[] = []
  let start: number | null = null
  let intervals = 0
  let recovery = 0
  let fps = 0

  return (now: number | null, idle = false) => {
    if (now === null || start === null) {
      // Drop the unfinished window on pause. The completed windows still count.
      start = now
      intervals = 0
      // Resizing and bringing AO back can stall a frame. Wait for a stop in play.
      if (idle && recovery >= 6) {
        recovery = 0
        averages.length = 0
        return { fps, direction: 1 as const }
      }
      return
    }
    intervals++
    const elapsed = now - start
    if (elapsed < WINDOW_MS) return
    fps = Math.round(intervals * 1000 / elapsed)
    start = null
    averages.push(fps)
    if (averages.length === 4 && averages.every(value => value < 48)) {
      averages.length = 0
      recovery = 0
      return { fps, direction: -1 as const }
    }
    if (averages.length < WINDOWS) return

    const low = averages.filter((value) => value < 57).length
    const high = averages.filter((value) => value >= 58).length
    averages.length = 0
    // A vsync-limited walk can look fast immediately after a drop. Wait for sustained headroom.
    recovery = high >= 8 ? recovery + 1 : 0
    const direction: -1 | 0 = low >= 5 ? -1 : 0
    return { fps, direction }
  }
}
