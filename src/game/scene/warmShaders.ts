import * as THREE from 'three'

/** Use the composer and shadow pass's linear output when preparing their programs. */
export async function warmShaders(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, post: boolean) {
  const visible = new THREE.Scene()
  const depth = new THREE.Scene()
  const depthLights = new THREE.Scene()
  const materials: THREE.MeshDepthMaterial[] = []
  const target = new THREE.WebGLRenderTarget(1, 1)
  const previous = gl.getRenderTarget()
  const shadowCameras: THREE.Camera[] = []
  scene.traverseVisible((object) => {
    if (!camera.layers.test(object.layers)) return
    if (object instanceof THREE.Light) depthLights.children.push(object)
    if (object instanceof THREE.DirectionalLight && object.castShadow) shadowCameras.push(object.shadow.camera)
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite) {
      // compileAsync reads geometry and material but does not render or reparent the objects.
      visible.children.push(object)
      if (!gl.shadowMap.enabled || !object.castShadow || !(object instanceof THREE.Mesh)) return
      for (const source of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!source.visible) continue
        let material = object.customDepthMaterial
        if (!material) {
          const depthMaterial = new THREE.MeshDepthMaterial()
          depthMaterial.side = source.shadowSide ?? (source.side === THREE.DoubleSide ? THREE.DoubleSide : source.side === THREE.FrontSide ? THREE.BackSide : THREE.FrontSide)
          depthMaterial.alphaTest = source.alphaToCoverage ? 0.5 : source.alphaTest
          depthMaterial.clipShadows = source.clipShadows
          depthMaterial.clippingPlanes = source.clippingPlanes
          depthMaterial.clipIntersection = source.clipIntersection
          depthMaterial.wireframe = 'wireframe' in source && source.wireframe === true
          if ('map' in source && source.map instanceof THREE.Texture) depthMaterial.map = source.map
          if ('alphaMap' in source && source.alphaMap instanceof THREE.Texture) depthMaterial.alphaMap = source.alphaMap
          if ('displacementMap' in source && source.displacementMap instanceof THREE.Texture) depthMaterial.displacementMap = source.displacementMap
          materials.push(depthMaterial)
          material = depthMaterial
        }
        const proxy = Object.create(object) as THREE.Mesh
        proxy.material = material
        depth.children.push(proxy)
      }
    }
  })
  const dispose = () => materials.forEach((material) => material.dispose())
  try {
    const pending: Promise<unknown>[] = []
    try {
      if (post) gl.setRenderTarget(target)
      pending.push(gl.compileAsync(visible, camera, scene))
      if (gl.shadowMap.enabled && shadowCameras.length) {
        gl.setRenderTarget(target)
        // The real shadow pass has no fog and runs before WebGLRenderer sets up
        // lights. Its first render state can be empty, and subsequent ones keep the lights.
        pending.push(gl.compileAsync(depth, shadowCameras[0]))
        pending.push(gl.compileAsync(depth, shadowCameras[0], depthLights))
      }
    } finally {
      gl.setRenderTarget(previous)
      target.dispose()
    }
    await Promise.all(pending)
    const ctx = gl.getContext()
    const parallel = ctx.getExtension('KHR_parallel_shader_compile')
    // compileAsync tracks each material's last compiled variant. Earlier variants
    // of shared materials can still be linking (for example, skinned or double-sided).
    while (parallel && !ctx.isContextLost() && gl.info.programs?.some(({ program }) =>
      program instanceof WebGLProgram && !ctx.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
    )) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
