import hashes from './modelHashes.generated.json'

const modelHashes: Readonly<Partial<Record<string, string>>> = hashes

export function modelUrl(file: string) {
  const hash = modelHashes[file]
  if (!hash) throw new Error(`Missing model hash for ${file}. Run node scripts/models/optimize.mjs.`)
  return `${file}?v=${hash}`
}
