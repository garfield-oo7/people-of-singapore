// Average incoming samples at the device rate into 12 kHz mono. Square-root
// companding preserves quiet speech with one byte per sample. No monitor output.
class NearbyMic extends AudioWorkletProcessor {
  constructor({ processorOptions: { rate, samples } }) {
    super()
    this.stopped = false
    this.port.onmessage = () => { this.stopped = true }
    this.rate = rate
    this.packet = new Int8Array(samples)
    this.phase = this.sum = this.count = this.offset = this.peak = 0
  }
  process(inputs) {
    if (this.stopped) return false
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i]
      this.count++
      this.phase += this.rate
      if (this.phase < sampleRate) continue
      this.phase -= sampleRate
      const value = Math.max(-1, Math.min(1, this.sum / this.count))
      this.count = this.sum = 0
      this.peak = Math.max(this.peak, Math.abs(value))
      this.packet[this.offset++] = Math.round(Math.sign(value) * Math.sqrt(Math.abs(value)) * 127)
      if (this.offset === this.packet.length) {
        if (this.peak > 0.004) this.port.postMessage(this.packet)
        this.offset = this.peak = 0
      }
    }
    return true
  }
}
registerProcessor('nearby-mic', NearbyMic)
