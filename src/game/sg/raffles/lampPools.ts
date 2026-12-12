import type { Group, PointLight } from 'three'
import { lightsOn, lookAt } from '../../scene/daylight'
import { hourNow } from '../../scene/time'

const LAMP_THRESHOLD = 0.001
const HOURS_BEFORE_LAMPS_ON = 2

/** Reserve the four lights on evening arrivals so dusk can fade them in without a new shader. */
export function countLampsAtMount(hour = hourNow()) {
  return lightsOn(lookAt(hour).night) > LAMP_THRESHOLD ||
    lightsOn(lookAt(hour + HOURS_BEFORE_LAMPS_ON).night) > LAMP_THRESHOLD
}

export function updateLampPools(group: Group, level: number, counted: boolean) {
  const on = level > LAMP_THRESHOLD
  group.visible = counted || on
  const intensity = counted && !on ? 0 : level * 33
  for (const lamp of group.children as PointLight[]) lamp.intensity = intensity
}
