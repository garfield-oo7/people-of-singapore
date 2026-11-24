import { execFileSync } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { prune, quantize, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const root = fileURLToPath(new URL('../..', import.meta.url))
const models = join(root, 'public/models')
const original = '0e168fa60a0b5592e4fad7b5fa28d245c029fdaa'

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

const characters = (await readdir(join(models, 'characters')))
  .filter((file) => file.endsWith('.glb'))
  .map((file) => `characters/${file}`)
for (const file of [...characters, 'robot.glb', 'merlion.glb', 'merlion-cub.glb']) {
  const source = execFileSync('git', ['show', `${original}:public/models/${file}`], { cwd: root, maxBuffer: 4 * 1024 * 1024 })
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
    await document.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.BUFFER], keepAttributes: true }))
    document.getRoot().listExtensionsUsed().find((ext) => ext instanceof EXTMeshoptCompression)?.setEncoderOptions({
      method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
    })
  }
  await io.write(join(models, file), document)
}
