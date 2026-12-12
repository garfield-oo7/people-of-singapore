import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { prune, quantize, reorder, unweld, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { BufferAttribute, BufferGeometry } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const root = fileURLToPath(new URL('../..', import.meta.url))
const models = join(root, 'public/models')
const manifest = join(root, 'src/game/characters/modelHashes.generated.json')
// See public/models/CREDITS.md for the character assets. Re-sculpt the Merlions with scripts/merlion/sculpt.py.
const sources = join(root, 'assets/models-src')
const check = process.argv.includes('--check')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// Idle, walk, run and wave for both rigs. The robot also needs Sitting.
// Modular avatars (including the upcoming avatar renderer) sit with src/game/sit/pose.ts.
const keep = {
  modular: ['CharacterArmature|Idle', 'CharacterArmature|Walk', 'CharacterArmature|Run', 'CharacterArmature|Wave'],
  robot: ['Idle', 'Walking', 'Running', 'Wave', 'Sitting'],
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})

const files = (await readdir(sources, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.endsWith('.glb'))
  .map((entry) => relative(sources, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort()

// The modular cast uses flat paint. Bake the same 55° creases as the viewer
// before welding so that corners sharing a position can keep different normals.
async function prepareCast(document) {
  if (document.getRoot().listTextures().length) throw new Error('Textured characters need their UVs')
  await document.transform(unweld())
  for (const mesh of document.getRoot().listMeshes()) {
    for (const part of mesh.listPrimitives()) {
      const positions = part.getAttribute('POSITION')
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(positions.getArray(), 3, positions.getNormalized()))
      const normals = toCreasedNormals(geometry, 55 * Math.PI / 180).getAttribute('normal')
      const packed = Int16Array.from(normals.array, value => Math.round(value * 32767))
      part.setAttribute('NORMAL', part.getAttribute('NORMAL').clone().setArray(packed).setNormalized(true))
      part.setAttribute('TEXCOORD_0', null)
    }
  }
  await document.transform(weld())
}

const hashes = {}
for (const file of files) {
  const source = await readFile(join(sources, file))
  const document = await io.readBinary(source)
  if (file.startsWith('merlion')) {
    // Quantize positions to 16 bits. Keep the exported normals, tile UVs and baked AO colors.
    await document.transform(
      reorder({ encoder: MeshoptEncoder, target: 'size' }),
      quantize({ pattern: /^POSITION$/, quantizePosition: 16, cleanup: false }),
      prune({ propertyTypes: [PropertyType.ACCESSOR], keepAttributes: true }),
    )
    document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
    })
  } else {
    const names = keep[file === 'robot.glb' ? 'robot' : 'modular']
    const animations = document.getRoot().listAnimations()
    for (const name of names) {
      if (!animations.some((clip) => clip.getName() === name)) throw new Error(`${file} is missing ${name}`)
    }
    for (const clip of animations) {
      if (names.includes(clip.getName())) continue
      for (const channel of clip.listChannels()) channel.dispose()
      for (const sampler of clip.listSamplers()) sampler.dispose()
      clip.dispose()
    }
    if (file.startsWith('characters/')) await prepareCast(document)
    await document.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.BUFFER], keepAttributes: true }))
    document.getRoot().listExtensionsUsed().find((ext) => ext instanceof EXTMeshoptCompression)?.setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
    })
  }
  const output = join(models, file)
  const optimized = await io.writeBinary(document)
  const hash = sha256(optimized)
  hashes[`/models/${file}`] = hash
  if (check) {
    if (sha256(await readFile(output)) !== hash) {
      throw new Error(`${file} does not match the optimized GLB. Run node scripts/models/optimize.mjs.`)
    }
  } else {
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, optimized)
  }
}
// The runtime uses each shipped GLB's SHA-256 as its cache version.
const versions = JSON.stringify(hashes, null, 2) + '\n'
if (check) {
  if (await readFile(manifest, 'utf8') !== versions) {
    throw new Error('Model hashes are stale. Run node scripts/models/optimize.mjs.')
  }
  console.log(`Verified SHA-256 for ${files.length} GLBs and their URL versions`)
} else {
  await mkdir(dirname(manifest), { recursive: true })
  await writeFile(manifest, versions)
  console.log(`Optimized ${files.length} GLBs and wrote their URL versions`)
}
