// Stereo processing is reachable only from a user-selected local file.
// Retain low frequencies while attenuating the shared mid channel.
class LocalStereo extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'key', defaultValue: 0, minValue: -12, maxValue: 12, automationRate: 'k-rate' },
    ]
  }
  constructor() {
    super()
    this.ring = [new Float32Array(16384), new Float32Array(16384)]
    this.ptr = 0
    this.phase = 0
    this.low = 0
    this.low2 = 0
    this.seen = 0
    this.filter = 1 - Math.exp((-2 * Math.PI * 155) / sampleRate)
  }
  process(inputs, outputs, p) {
    const src = inputs[0],
      dest = outputs[0]
    if (!src.length || !dest.length) return true
    const stereo = src.length > 1
    if (src.length !== this.seen) {
      this.seen = src.length
      this.port.postMessage(src.length)
    }
    const amt = stereo ? p.amount[0] : 0,
      key = p.key[0]
    const ratio = 2 ** (key / 12),
      grain = Math.min(8190, sampleRate * 0.055)
    for (let i = 0; i < dest[0].length; i++) {
      let a = src[0][i],
        b = stereo ? src[1][i] : a,
        mid = (a + b) * 0.5
      this.low += (mid - this.low) * this.filter
      this.low2 += (this.low - this.low2) * this.filter
      let removed = amt * (mid - this.low2)
      this.ring[0][this.ptr] = a - removed
      this.ring[1][this.ptr] = b - removed
      if (!key) {
        dest[0][i] = a - removed
        dest[1][i] = b - removed
      } else {
        // Crossfade two interpolating delay lines a half-window apart.
        this.phase = (this.phase + (1 - ratio) / grain + 1) % 1
        const v = this.phase,
          w = (v + 0.5) % 1,
          g = 0.5 - 0.5 * Math.cos(2 * Math.PI * v)
        const a0 = this.ptr - 4 - v * grain,
          b0 = this.ptr - 4 - w * grain,
          x = Math.floor(a0),
          y = Math.floor(b0)
        for (let c = 0; c < 2; c++) {
          const d = this.ring[c]
          dest[c][i] =
            g * (d[x & 16383] + (d[(x + 1) & 16383] - d[x & 16383]) * (a0 - x)) +
            (1 - g) * (d[y & 16383] + (d[(y + 1) & 16383] - d[y & 16383]) * (b0 - y))
        }
      }
      this.ptr = (this.ptr + 1) & 16383
    }
    return true
  }
}
registerProcessor('local-stereo', LocalStereo)
