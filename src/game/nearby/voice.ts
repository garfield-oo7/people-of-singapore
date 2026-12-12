import { SAMPLES, SPEECH_HZ } from '../../../shared/net/nearby'

/** One short queue per speaker, owned by a single listening session. */
export class Voice {
  private context = new AudioContext({ latencyHint: 'interactive' })
  private ends = new Map<string, number>()
  private playing = new Map<AudioBufferSourceNode, string>()
  private input?: MediaStreamAudioSourceNode
  private stream?: MediaStream
  private worklet?: AudioWorkletNode
  private loaded?: Promise<void>
  private revision = 0
  private closed = false

  async listen() {
    await this.context.resume()
    if (this.closed || this.context.state !== 'running') throw new Error('Audio unavailable')
  }

  async start(transmit: (audio: string) => void, ended: () => void) {
    const attempt = ++this.revision
    const ctx = this.context
    this.loaded ??= ctx.audioWorklet.addModule('/nearby-mic.js').catch(error => {
      this.loaded = undefined
      throw error
    })
    await this.loaded
    if (this.closed || attempt !== this.revision) return false
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    // The browser permission dialog may outlive the panel, district or account.
    if (this.closed || attempt !== this.revision || document.hidden) {
      stream.getTracks().forEach(track => track.stop())
      return false
    }
    this.stream = stream
    const node = this.worklet = new AudioWorkletNode(ctx, 'nearby-mic', {
      processorOptions: { rate: SPEECH_HZ, samples: SAMPLES },
    })
    node.port.onmessage = ({ data }: MessageEvent<Int8Array>) => {
      if (attempt !== this.revision || document.hidden) return
      transmit(btoa(String.fromCharCode(...new Uint8Array(data.buffer))))
    }
    this.input = ctx.createMediaStreamSource(stream)
    this.input.connect(node)
    node.connect(ctx.destination) // The worklet's output is silent.
    stream.getAudioTracks()[0].onended = () => { if (attempt === this.revision) ended() }
    return true
  }

  stopMic() {
    this.revision++
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = undefined
    this.input?.disconnect()
    this.input = undefined
    this.worklet?.port.postMessage('stop')
    this.worklet?.port.close()
    this.worklet?.disconnect()
    this.worklet = undefined
  }

  play(id: string, encoded: string, level: number) {
    const ctx = this.context
    if (this.closed || ctx.state !== 'running' || this.playing.size >= 16) return
    const next = this.ends.get(id) ?? 0
    if (next > ctx.currentTime + 0.3) return
    const at = next > ctx.currentTime ? next : ctx.currentTime + 0.06
    const buffer = ctx.createBuffer(1, SAMPLES, SPEECH_HZ)
    const samples = buffer.getChannelData(0)
    const raw = atob(encoded)
    for (let i = 0; i < samples.length; i++) {
      const n = raw.charCodeAt(i)
      const sample = (n > 127 ? n - 256 : n) / 127
      samples[i] = sample * Math.abs(sample) * level
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    this.playing.set(source, id)
    const end = at + buffer.duration
    this.ends.set(id, end)
    source.onended = () => {
      this.playing.delete(source)
      if (this.ends.get(id) === end) this.ends.delete(id)
    }
    source.start(at)
  }

  silence(id: string) {
    for (const [source, speaker] of this.playing) if (speaker === id) source.stop()
    this.ends.delete(id)
  }

  close() {
    this.closed = true
    this.stopMic()
    for (const source of this.playing.keys()) source.stop()
    this.playing.clear()
    void this.context.close()
  }
}
