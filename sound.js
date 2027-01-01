import { loadKey, clamp } from './core.js'
export function studio({ $, h, btn, slide, box, say, show, put, view, presets }) {
  let ctx,
    localSource,
    processor,
    out,
    active = false,
    amount = 95,
    key = 0,
    channels = 0
  let stream = null,
    g = null,
    monitor = false,
    bypass = false,
    selection = '',
    pending = false,
    devices = [],
    stamp = 0
  let record = null,
    recordURL = '',
    micFrame,
    muteTimer,
    impulseTimer
  const base = {
    preset: 3,
    low: 1,
    mid: 1,
    high: 2,
    echo: 18,
    gap: 160,
    repeat: 15,
    room: 12,
    tail: 1.2,
    gain: 25,
    cut: 80,
    midFreq: 1800,
    noise: false,
    ec: false,
  }
  const conf = { ...base, ...loadKey('mixer', {}), gain: 25 }
  function target(param, n) {
    if (ctx && param) param.setTargetAtTime(n, ctx.currentTime, 0.017)
  }
  function context() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) throw Error('請改用支援 Web Audio 的瀏覽器。')
      ctx = new AC({ latencyHint: 'interactive' })
    }
    return ctx
  }
  async function resume() {
    await context().resume()
  }
  function limiter() {
    const n = context().createDynamicsCompressor()
    n.threshold.value = -5
    n.knee.value = 1
    n.ratio.value = 18
    n.attack.value = 0.003
    n.release.value = 0.18
    return n
  }
  async function attach(el) {
    await resume()
    if (!localSource) {
      if (!ctx.audioWorklet) throw Error('此裝置需要在 HTTPS 網頁中使用支援 AudioWorklet 的瀏覽器。')
      await ctx.audioWorklet.addModule(new URL('./pitch.js', import.meta.url))
      processor = new AudioWorkletNode(ctx, 'local-stereo', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      })
      processor.port.onmessage = (ev) => {
        channels = ev.data
        if (channels === 1 && active) say('這是單聲道，無法分離左右聲道中的歌聲。')
      }
      localSource = ctx.createMediaElementSource(el)
      out = ctx.createGain()
      out.gain.value = Number($('#volume').value) / 100
      localSource.connect(processor).connect(out).connect(limiter()).connect(ctx.destination)
    }
    channels = 0
    key = 0
    processor.parameters.get('key').value = 0
  }
  function volume(v) {
    if (out) target(out.gain, v)
  }
  function suppress(on) {
    active = on
    if (processor) target(processor.parameters.get('amount'), on ? amount * 0.01 : 0)
    if (channels === 1 && active) setTimeout(() => say('單聲道無法使用此消音方式，保留原聲。'), 50)
  }
  const keyText = () => (key ? (key > 0 ? '+' : '') + key + ' Key' : '原調')
  function localPanel() {
    show(
      'local',
      '本機升降調與消人聲',
      `<div class="box"><h3>${active ? '伴唱模式' : '原唱模式'} · ${channels === 1 ? '單聲道' : channels >= 2 ? '立體聲' : '偵測聲道中'}</h3>
  <div class="group">${btn('orig', '原唱', 'MicVocal', active ? '' : 'selected')}${btn('back', '伴唱', 'AudioLines', active ? 'selected' : '')}</div>
  ${slide('削弱人聲', 'fxAmount', amount, 0, 100, 1, '%')}<p>「伴唱」會削弱立體聲中央的聲音並保留低頻。置中的樂器可能一起變小，混響或偏向左右的歌聲仍可能聽見。單聲道保留原聲。</p></div>
  <div class="box"><h3>升降 Key</h3>${slide('半音', 'fxKey', key, -6, 6)}
  <div class="group">${[-4, 0, 4].map((x) => btn('fxPitch', x === 0 ? '原調' : x < 0 ? '低音 −4' : '高音 +4', '', '', '', x)).join('')}</div>
  <p>依自己的音域調整，不改變速度。大幅移調可能影響音質。</p></div>`,
    )
  }
  function impulse() {
    if (!g) return
    const size = Math.ceil(ctx.sampleRate * conf.tail),
      buf = ctx.createBuffer(2, size, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      let d = buf.getChannelData(c)
      for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / size, 3)
    }
    g.space.buffer = buf
  }
  function eq(type, f) {
    let n = ctx.createBiquadFilter()
    n.type = type
    n.frequency.value = f
    n.Q.value = 0.75
    return n
  }
  function refresh(tail = false) {
    put('mixer', { ...conf, gain: 25 })
    if (!g) return
    let on = bypass ? 0 : 1
    target(g.cut.frequency, bypass ? 15 : conf.cut)
    target(g.low.gain, on * conf.low)
    target(g.mid.gain, on * conf.mid)
    target(g.mid.frequency, conf.midFreq)
    target(g.high.gain, on * conf.high)
    target(g.delay.delayTime, conf.gap / 1000)
    target(g.echo.gain, (on * conf.echo) / 100)
    target(g.feedback.gain, (on * conf.repeat) / 100)
    target(g.wet.gain, (on * conf.room) / 100)
    target(g.master.gain, monitor ? conf.gain / 100 : 0)
    if (tail) {
      clearTimeout(impulseTimer)
      impulseTimer = setTimeout(impulse, 180)
    }
  }
  async function listDevices() {
    try {
      devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'audioinput' && d.deviceId,
      )
    } catch {
      devices = []
    }
  }
  function status() {
    $('#micStatus').textContent = stream ? (monitor ? '監聽中' : '試音中') : '麥克風關閉'
    $('#panic').hidden = !stream
  }
  function stopRecording() {
    if (record && record.state === 'recording') {
      record.stop()
      clearTimeout(muteTimer)
    }
  }
  function panic(quiet = false) {
    stamp++
    pending = false
    monitor = false
    clearTimeout(impulseTimer)
    cancelAnimationFrame(micFrame)
    stopRecording()
    if (g) {
      g.master.gain.cancelScheduledValues(ctx.currentTime)
      g.master.gain.value = 0
      Object.values(g).forEach((n) => n.disconnect?.())
      g = null
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
    }
    status()
    if (!quiet) {
      if (view() === 'mix') open()
      say('麥克風與監聽已關閉')
    }
  }
  async function startMic() {
    if (pending) return
    if (!navigator.mediaDevices?.getUserMedia) return say('請在支援麥克風的 HTTPS 瀏覽器開啟。')
    pending = true
    let n = ++stamp
    try {
      await resume()
      if (n !== stamp) return
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selection ? { deviceId: { exact: selection } } : {}),
          echoCancellation: conf.ec,
          noiseSuppression: conf.noise,
          autoGainControl: false,
        },
        video: false,
      })
      if (n !== stamp) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream = s
      monitor = false
      s.getAudioTracks()[0].onended = () => {
        if (stream === s) {
          panic(true)
          open()
          say('麥克風已中斷，請重新選擇。')
        }
      }
      g = {
        source: ctx.createMediaStreamSource(s),
        meter: ctx.createAnalyser(),
        cut: eq('highpass', conf.cut),
        low: eq('lowshelf', 250),
        mid: eq('peaking', conf.midFreq),
        high: eq('highshelf', 4700),
        delay: ctx.createDelay(0.6),
        echo: ctx.createGain(),
        feedback: ctx.createGain(),
        space: ctx.createConvolver(),
        wet: ctx.createGain(),
        sum: ctx.createGain(),
        master: ctx.createGain(),
        safety: limiter(),
        comp: ctx.createDynamicsCompressor(),
      }
      g.master.gain.value = g.wet.gain.value = g.echo.gain.value = g.feedback.gain.value = 0
      g.comp.threshold.value = -17
      g.comp.ratio.value = 3
      g.meter.fftSize = 2048
      g.source.connect(g.meter).connect(g.cut).connect(g.low).connect(g.mid).connect(g.high).connect(g.comp)
      g.comp.connect(g.sum)
      g.comp.connect(g.delay).connect(g.echo).connect(g.sum)
      g.delay.connect(g.feedback).connect(g.delay)
      g.comp.connect(g.space).connect(g.wet).connect(g.sum)
      g.sum.connect(g.safety).connect(g.master).connect(ctx.destination)
      impulse()
      refresh()
      status()
      await listDevices()
      if (n === stamp) {
        if (view() === 'mix') open()
        meter()
      }
    } catch (e) {
      panic(true)
      say(
        e.name === 'NotAllowedError'
          ? '麥克風未獲許可，仍可點歌與播放。'
          : '無法使用此麥克風，請檢查裝置和權限。',
      )
    } finally {
      if (n === stamp) pending = false
    }
  }

  const samples = new Float32Array(2048)
  function meter() {
    if (!g) return
    micFrame = requestAnimationFrame(meter)
    if (!$('#micLevel') || view() !== 'mix') return
    g.meter.getFloatTimeDomainData(samples)
    let peak = 0
    for (let x of samples) peak = Math.max(Math.abs(x), peak)
    $('#micLevel').style.width = Math.min(100, Math.sqrt(peak) * 113) + '%'
    $('#micLevel').style.background = peak > 0.87 ? '#ff5252' : '#48e1be'
    $('#meterHint').textContent = peak > 0.87 ? '輸入過大' : peak < 0.012 ? '等待試音' : '收到聲音'
    if (!$('#notes') || performance.now() - (meter.last || 0) < 120) return
    meter.last = performance.now()
    let note = '—'
    if (peak > 0.03) {
      for (let i = Math.round(ctx.sampleRate / 1000); i < Math.min(960, ctx.sampleRate / 68); i++) {
        let sum = 0,
          pow = 0
        for (let j = 0; j < 1024; j += 2) {
          sum += samples[j] * samples[j + i] * 2
          pow += samples[j] ** 2 + samples[j + i] ** 2
        }
        if (sum / pow > 0.96) {
          let midi = Math.round(69 + 12 * Math.log2(ctx.sampleRate / i / 440))
          note =
            ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][midi % 12] +
            (Math.floor(midi / 12) - 1)
          break
        }
      }
    }
    $('#notes').textContent = note
  }
  const knob = (label, k, min, max, step, unit) => slide(label, 'fx' + k, conf[k], min, max, step, unit)
  function open() {
    show(
      'mix',
      '麥克風調音台',
      `<div class="box">
   <p>先戴耳機再開監聽，避免回授。若電視或音響已放大你的聲音，請關閉網頁監聽。</p>
   ${
     stream
       ? `<div class="spread">${btn('micStop', '關閉麥克風', 'MicOff', 'solid')}${btn('micMonitor', monitor ? '關閉監聽' : '開啟監聽', 'Headphones', monitor ? 'selected' : '')}</div>
   <div class="level"><div id="micLevel"></div></div><div class="spread"><small id="meterHint">試音中</small><small>音高估計　<b id="notes">—</b></small></div>
   ${knob('監聽音量', 'gain', 0, 100, 1, '%')}`
       : btn('micStart', '開啟麥克風試音', 'Mic', 'solid wide')
   }
   ${devices.length ? `<select id="micDevice" aria-label="麥克風輸入"><option value="">預設麥克風</option>${devices.map((d, i) => `<option value="${h(d.deviceId)}" ${d.deviceId === selection ? 'selected' : ''}>${h(d.label || '輸入 ' + (i + 1))}</option>`).join('')}</select>` : ''}
   </div>
   <div class="spread"><h3>音色預設</h3>${btn('micBypass', bypass ? '恢復效果' : '暫停效果', 'AudioLines', bypass ? 'selected' : '')}</div>
   <div class="group">${presets.map(([t], i) => btn('micPreset', t, '', conf.preset === i ? 'selected' : '', '', i)).join('')}</div>
   <div class="box">${knob('低音', 'low', -9, 9, 1, ' dB')}${knob('中音', 'mid', -9, 9, 1, ' dB')}${knob('高音', 'high', -9, 9, 1, ' dB')}</div>
   <div class="box">${knob('Echo 回音', 'echo', 0, 40, 1, '%')}${knob('回音間隔', 'gap', 60, 450, 5, ' ms')}${knob('重複量', 'repeat', 0, 40, 1, '%')}${knob('殘響', 'room', 0, 35, 1, '%')}${knob('尾音', 'tail', 0.3, 3, 0.1, ' 秒')}</div>
   <details><summary>進階與環境音</summary><div class="box">${knob('低切', 'cut', 20, 200, 5, ' Hz')}${knob('中頻', 'midFreq', 300, 4000, 50, ' Hz')}${box('嘗試抑制環境噪音', 'micNoise', conf.noise)}${box('嘗試消除喇叭回音', 'micEC', conf.ec)}<p>由瀏覽器決定是否支援。切換輸入時會停止監聽。</p></div></details>
   ${stream && window.MediaRecorder ? `<div class="box"><h3>試唱回聽</h3><p>只錄取麥克風輸入，最長 30 秒，請戴耳機避免收進背景音。錄音僅在本機暫存。</p>${btn('micRecord', record?.state === 'recording' ? '停止錄音' : '錄下我的試唱', 'Mic')}${recordURL ? `<audio controls style="width:100%" src="${recordURL}"></audio>${btn('micDelete', '刪除錄音', 'Trash2')}` : ''}</div>` : ''}
   ${btn('micReset', '恢復預設', 'RotateCcw')}<p>調音只影響網頁接收的麥克風，不會改到 YouTube。按 M 可立即關麥。</p>`,
    )
  }
  function adjust(delta) {
    conf.echo = clamp(conf.echo + delta, 0, 40)
    refresh()
    if (view() === 'mix') open()
  }
  function input(t) {
    const k = t.id.slice(2)
    if (k === 'Amount') {
      amount = +t.value
      suppress(active)
    } else if (k === 'Key') {
      key = +t.value
      processor.parameters.get('key').value = key
      $('#variant').textContent = '本機 · ' + keyText()
    } else if (k in conf) {
      conf[k] = +t.value
      if (k !== 'gain') {
        conf.preset = -1
        document.querySelectorAll('[data-go=micPreset]').forEach((x) => x.classList.remove('selected'))
      }
      refresh(k === 'tail')
    }
  }
  function change(t) {
    if (t.id === 'micDevice') selection = t.value
    else if (t.id === 'micEC') conf.ec = t.checked
    else if (t.id === 'micNoise') conf.noise = t.checked
    else return
    refresh()
    if (stream) {
      panic(true)
      open()
      startMic()
    }
  }
  function act(a, id) {
    if (a === 'micStart') return startMic()
    if (a === 'micStop') return panic()
    if (a === 'micMonitor') {
      monitor = !monitor
      resume()
    }
    if (a === 'micBypass') bypass = !bypass
    if (a === 'micReset') {
      Object.assign(conf, base)
      bypass = false
    }
    if (a === 'micPreset') {
      let [name, d, low, mid, high, echo, gap, repeat, room, tail] = presets[+id]
      Object.assign(conf, {
        low,
        mid,
        high,
        echo: Math.round(echo * 100),
        gap,
        repeat: Math.round(repeat * 100),
        room: Math.round(room * 100),
        tail,
        preset: +id,
      })
      bypass = false
    }
    if (a === 'fxPitch') {
      const k = $('#fxKey')
      k.value = id
      k.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    if (a === 'micRecord') {
      if (record?.state === 'recording') {
        stopRecording()
        return
      }
      try {
        record = new MediaRecorder(stream)
        let parts = []
        record.ondataavailable = (e) => parts.push(e.data)
        record.onstop = () => {
          if (recordURL) URL.revokeObjectURL(recordURL)
          recordURL = URL.createObjectURL(new Blob(parts, { type: parts[0]?.type || 'audio/webm' }))
          if (view() === 'mix') open()
        }
        record.start()
        muteTimer = setTimeout(stopRecording, 30000)
      } catch {
        say('這台裝置無法錄音')
      }
    }
    if (a === 'micDelete') {
      URL.revokeObjectURL(recordURL)
      recordURL = ''
    }
    refresh(true)
    status()
    open()
  }
  return { resume, attach, volume, suppress, localPanel, keyText, open, panic, act, input, change, adjust }
}
