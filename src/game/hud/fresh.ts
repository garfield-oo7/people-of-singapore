/** Others change their goals while you play: read the directory again when you go looking for people, this often at most. */
export const FRESH_AFTER_MS = 15_000

/**
 * When Find or the map opens, read the directory again, at most once per `after`. An open inside that window plans
 * one trailing read for when the window ends, made only if a panel is still open by then: a goal published just after
 * the last read still reaches the Find you are looking at.
 */
export function freshReads(read: () => void, panelOpen: () => boolean, after = FRESH_AFTER_MS) {
  let last = -Infinity
  let trailing: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    if (trailing) clearTimeout(trailing)
    trailing = null
    last = Date.now()
    read()
  }
  return {
    opened() {
      const wait = last + after - Date.now()
      if (wait <= 0) return run()
      trailing ??= setTimeout(() => {
        trailing = null
        if (panelOpen()) run()
      }, wait)
    },
    stop() {
      if (trailing) clearTimeout(trailing)
      trailing = null
    },
  }
}
