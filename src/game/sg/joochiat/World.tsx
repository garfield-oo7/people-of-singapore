'use client'

import { HeritageWorld } from '../heritage/World'
import * as layout from './layout'
import { terraces } from './terraces'

export function JooChiatWorld() {
  return <HeritageWorld layout={layout} build={terraces} />
}
