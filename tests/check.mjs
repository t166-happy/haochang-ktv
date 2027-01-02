// Run with Node.js 22.12 or later. No requests, songs, or credentials are needed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { songs, presets } from '../data.js'
import { capture } from '../takes.js'
import { align, extractID, parseText, newSong, h } from '../core.js'

test('The built-in catalogue includes original and backing videos', () => {
  assert.equal(songs.length, 327)
  assert.equal(new Set(songs.map((x) => x.id)).size, songs.length)
  assert.equal(new Set(songs.map((x) => x.title)).size, songs.length)
  const videos = songs.flatMap((x) => x.v).filter(Boolean)
  assert.equal(videos.length, 692)
  assert.equal(new Set(videos).size, videos.length)
  const fresh = songs.filter((s) => s.fresh)
  assert.equal(fresh.length, 247)
  for (const [category, total, added] of [
    ['國語經典', 218, 178],
    ['台語金曲', 67, 45],
    ['男女對唱', 42, 24],
  ]) {
    assert.equal(songs.filter((s) => s.category === category).length, total)
    assert.equal(fresh.filter((s) => s.category === category).length, added)
  }
  for (const song of songs) {
    assert.match(song.id, /^[1-9]\d{2}$/)
    assert.ok(song.title && song.artist && song.zy)
    assert.ok(Number.isInteger(song.art) && song.art >= 0 && song.art < 16)
    assert.ok(extractID(song.v[0]) && extractID(song.v[1]))
    assert.notEqual(song.v[0], song.v[1])
  }
  assert.equal(presets.length, 8)
})
test('URL formats, pair validation and escaping', () => {
  const id = 'example1234'
  for (const u of [
    'https://youtu.be/' + id + '?t=9',
    'https://m.youtube.com/watch?v=' + id,
    'youtube.com/shorts/' + id,
    'https://music.youtube.com/watch?v=' + id,
  ]) {
    assert.equal(extractID(u), id)
  }
  assert.equal(extractID('https://test.example/watch?v=' + id), '')
  assert.throws(() => newSong('test', '', [id, id]))
  assert.equal(h('<b>'), '&lt;b&gt;')
})
test('Switch source and return at the corresponding section', () => {
  const marks = [
    [12, 14],
    [55, 60],
    [165, 178],
  ]
  for (const t of [10, 12, 36.75, 55, 138.55, 188]) {
    const other = align(t, marks, 0, 1)
    assert.ok(Math.abs(align(other, marks, 1, 0) - t) < 1e-5)
  }
  assert.equal(align(8, [[12, 17]], 0, 1), 13)
  assert.equal(align(1, [], 0, 1, -2), 0)
  assert.equal(align(33, [[12, null]], 0, 1), 33)
})
test('Record processed vocals independently of monitoring and mix only an explicitly supplied file bus', () => {
  const previous = globalThis.MediaRecorder
  let stopped
  class Node {
    outputs = new Set()
    connect(dest) {
      this.outputs.add(dest)
      return dest
    }
    disconnect(dest) {
      if (dest) this.outputs.delete(dest)
      else this.outputs.clear()
    }
  }
  globalThis.MediaRecorder = class {
    constructor(stream) {
      assert.equal(stream, dest.stream)
    }
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable({ data: new Blob(['audio'], { type: 'audio/webm' }) })
      this.onstop()
    }
  }
  const dest = new Node(),
    delay = new Node()
  delay.delayTime = {}
  dest.stream = {
    getTracks: () => [
      {
        stop() {
          stopped = true
        },
      },
    ],
  }
  try {
    for (const mixed of [false, true]) {
      const voice = new Node(),
        backing = new Node(),
        speaker = new Node(),
        safe = new Node()
      const ctx = { currentTime: 1, createDelay: () => delay, createMediaStreamDestination: () => dest }
      voice.connect(speaker)
      backing.connect(speaker)
      stopped = false
      let result
      const rec = capture({
        ctx,
        voice,
        backing: mixed ? backing : null,
        limiter: () => safe,
        offset: 125,
        complete: (value) => (result = value),
      })
      assert.ok(voice.outputs.has(safe))
      assert.equal(backing.outputs.has(delay), mixed)
      assert.ok(safe.outputs.has(dest))
      assert.equal(delay.delayTime.value, 0.125)
      ctx.currentTime += 45
      assert.equal(rec.seconds(), 45)
      rec.stop()
      assert.ok(stopped)
      assert.equal(result.blob.size, 5)
      assert.equal(result.elapsed, 45)
      assert.deepEqual([...voice.outputs], [speaker])
      assert.deepEqual([...backing.outputs], [speaker])
      assert.equal(safe.outputs.size + delay.outputs.size, 0)
    }
  } finally {
    if (previous) globalThis.MediaRecorder = previous
    else delete globalThis.MediaRecorder
  }
})
test('Subtitle clocks', () => {
  assert.deepEqual(
    parseText('[00:01.50][01:00.00]A').map((x) => x.t),
    [1.5, 60],
  )
  assert.equal(parseText('1\n00:00:03,400 --> 00:00:04,600\nB')[0].end, 4.6)
  assert.equal(parseText('WEBVTT\n\n00:02.200 --> 00:04.500\nC')[0].t, 2.2)
})
test('The local stereo processor attenuates centered input and preserves channel differences and mono', () => {
  let Processor
  const sampleRate = 48000
  vm.runInNewContext(readFileSync(new URL('../pitch.js', import.meta.url), 'utf8'), {
    sampleRate,
    AudioWorkletProcessor: class {
      port = { postMessage() {} }
    },
    registerProcessor: (name, ctor) => (Processor = ctor),
  })
  const fx = new Processor()
  for (const amount of [0, 0.95, 0]) {
    let a = 0,
      b = 0
    for (let j = 0; j < 64; j++) {
      const inputs = [new Float32Array(128), new Float32Array(128)]
      const outputs = inputs.map((x) => x.slice())
      for (let i = 0; i < 128; i++) {
        let t = (128 * j + i) / sampleRate
        let mid = 0.3 * Math.sin(2 * Math.PI * 997 * t),
          side = 0.15 * Math.sin(2 * Math.PI * 521 * t)
        inputs[0][i] = mid + side
        inputs[1][i] = mid - side
      }
      fx.process([inputs], [outputs], { amount: [amount], key: [0] })
      if (j > 30)
        for (let i = 0; i < 128; i++) {
          a += (inputs[0][i] + inputs[1][i]) ** 2
          b += (outputs[0][i] + outputs[1][i]) ** 2
          assert.ok(Math.abs(outputs[0][i] - outputs[1][i] - (inputs[0][i] - inputs[1][i])) < 0.00001)
        }
    }
    assert.ok(amount ? b / a < 0.012 : b === a)
  }
  let mono = new Float32Array(128).fill(0.25),
    out = [mono.slice(), mono.slice()]
  fx.process([[mono]], [out], { amount: [1], key: [0] })
  assert.deepEqual(out[0], mono)
})
