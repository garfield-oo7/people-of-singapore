const WINDOW_MS = 250
const WINDOWS = 10

export function createQualitySampler() {
  const averages: number[] = []
  let start: number | null = null
  let intervals = 0

  return (now: number | null) => {
    if (now === null || start === null) {
      // Drop the unfinished window on pause. The completed windows still count.
      start = now
      intervals = 0
      return
    }
    intervals++
    const elapsed = now - start
    if (elapsed < WINDOW_MS) return
    const fps = Math.round(intervals * 1000 / elapsed)
    start = null
    averages.push(fps)
    if (averages.length < WINDOWS) return

    const low = averages.filter((value) => value < 32).length
    const high = averages.filter((value) => value >= 55).length
    averages.length = 0
    const direction: -1 | 0 | 1 = low >= 8 ? -1 : high >= 8 ? 1 : 0
    return { fps, direction }
  }
}
