import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type V = [number, number, number]
const sphere = new T.SphereGeometry(1, 16, 9)
const unit = new T.Vector3(1, 1, 1)

/** Bake small sculpted details in local metres into one vertex-painted mesh. */
export class Sculpture {
  private pieces: T.BufferGeometry[] = []
  add(source: T.BufferGeometry, color: string, pos: V = [0, 0, 0], scale: V = [1, 1, 1], rot: V = [0, 0, 0]) {
    const g = source.index ? source.toNonIndexed() : new T.BufferGeometry().copy(source)
    g.applyMatrix4(
      new T.Matrix4().compose(new T.Vector3(...pos), new T.Quaternion().setFromEuler(new T.Euler(...rot)), new T.Vector3(...scale)),
    )
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a)
    const c = new T.Color(color)
    const colors = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    this.pieces.push(g)
  }
  oval(p: V, scale: V, color: string, rot: V = [0, 0, 0]) {
    this.add(sphere, color, p, scale, rot)
  }
  rod(a: V, b: V, r: number, color: string, tip = r) {
    const d = new T.Vector3(...b).sub(new T.Vector3(...a))
    const g = new T.CylinderGeometry(tip, r, d.length(), 6, 1, true)
    g.applyMatrix4(
      new T.Matrix4().compose(
        new T.Vector3(...a).addScaledVector(d, 0.5),
        new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()),
        unit,
      ),
    )
    this.add(g, color)
  }
  /** Stacked elliptical sections (y, centre x, radius x, radius z) give an asymmetric profile. */
  loft(rows: number[][], color: string, sides = 36) {
    const pos: number[] = [],
      idx: number[] = []
    for (const [y, x, rx, rz] of rows)
      for (let k = 0; k < sides; k++) {
        const a = (2 * Math.PI * k) / sides
        pos.push(x + rx * Math.cos(a), y, rz * Math.sin(a))
      }
    for (let j = 1; j < rows.length; j++)
      for (let k = 0; k < sides; k++) {
        const a = (j - 1) * sides + k,
          b = (j - 1) * sides + ((k + 1) % sides)
        idx.push(a, a + sides, b, b, a + sides, b + sides)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.add(g, color)
  }
  finish() {
    const g = mergeGeometries(this.pieces)!
    this.pieces.forEach((p) => p.dispose())
    return g
  }
}
