import { afterEach, expect, it, vi } from 'vitest'
import { Voice } from './voice'

afterEach(() => vi.unstubAllGlobals())

it.each(['mute', 'leave'])('stops the track when the permission prompt outlives a %s', async action => {
  const permission = Promise.withResolvers<MediaStream>()
  const stop = vi.fn()
  const getUserMedia = vi.fn(() => permission.promise)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('AudioContext', class {
    audioWorklet = { addModule: async () => {} }
    close() {}
  })
  const session = new Voice()
  const transmit = vi.fn()
  const pending = session.start(transmit, vi.fn())
  await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce())
  if (action === 'mute') session.stopMic()
  else session.close()
  permission.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream)
  expect(await pending).toBe(false)
  expect(stop).toHaveBeenCalledOnce()
  expect(transmit).not.toHaveBeenCalled()
})
