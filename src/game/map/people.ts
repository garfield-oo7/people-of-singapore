// Who the map and minimap show: members live in your room or connected to you, standing in this district.
import { useConnect } from '../connect'
import { useNet } from '../net/useNet'
import { bodies } from '../people/bodies'
import { useDirectory } from '../people/directory'

export function mapPeople(): { id: string; x: number; z: number; live: boolean; conn: boolean }[] {
  const me = useDirectory.getState().userId
  const live = useNet.getState().live
  const conn = new Set(
    useConnect
      .getState()
      .items.filter((c) => c.state === 'matched')
      .map((c) => c.other.id),
  )
  const out = []
  for (const id of new Set([...live, ...conn])) {
    const b = id !== me && bodies.get(id)
    if (b) out.push({ id, x: b.x, z: b.z, live: live.has(id), conn: conn.has(id) })
  }
  return out
}
