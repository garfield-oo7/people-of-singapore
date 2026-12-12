import { afterEach, expect, it } from 'vitest'
import { declutter, mountPlate, plates } from './plates'

function label() {
  return { dataset: { lod: 'off' }, style: { translate: '' } }
}

afterEach(() => plates.clear())

it('keeps the new label when an old district releases the same resident', () => {
  const removeOld = mountPlate('a', label())
  const current = label()
  const removeCurrent = mountPlate('a', current)
  removeOld()
  expect(plates.get('a')?.el).toBe(current)
  removeCurrent()
  expect(plates.size).toBe(0)
})

it('positions a visible label, hides an overlapping resident and releases the space when occluded', () => {
  const near = label()
  const far = label()
  mountPlate('near', near)
  mountPlate('far', far)
  const first = plates.get('near')!
  const second = plates.get('far')!
  Object.assign(first, { behind: false, d: 5, want: 'near' })
  Object.assign(second, { behind: false, d: 16, want: 'mid' })
  declutter(800, 600)
  expect(near.dataset.lod).toBe('near')
  expect(near.style.translate).toBe('400.0px 300.0px')
  expect(far.dataset.lod).toBe('off')
  first.want = 'off'
  second.x = 0.25
  declutter(800, 600)
  expect(near.dataset.lod).toBe('off')
  expect(far.dataset.lod).toBe('mid')
  expect(far.style.translate).toBe('500.0px 300.0px')
  second.behind = true
  declutter(800, 600)
  expect(far.dataset.lod).toBe('off')
})
