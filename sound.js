import { loadKey, clamp, time } from './core.js'
import { capture, recordings } from './takes.js?v=5'
export function studio({
  $,
  h,
  btn,
  icon,
  slide,
  box,
  say,
  show,
  close,
  put,
  view,
  presets,
  track,
  playFile,
  pauseSong,
}) {
  const appleMobile =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  let ctx,
    localSource,
    processor,
    out,
    backing,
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
  let take = null,
    micFrame,
    impulseTimer,
    timer,
    fault = '',
    lastSound = 0,
    permissionTimer,
    saving = false,
    statusRequest = 0
  const libraryStore = recordings({
    $,
    h,
    btn,
    icon,
    show,
    say,
    view,
    beforePlay: () => {
      pauseSong()
      if (monitor) {
        monitor = false
        refresh()
        status()
        say('回放時已關閉耳機監聽')
      }
    },
  })
  const busy = () => !!take || saving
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
    gain: 35,
    vocal: 100,
    offset: 0,
    cut: 80,
    midFreq: 1800,
    noise: false,
    ec: false,
  }
  const conf = { ...base, ...loadKey('mixer', {}), gain: base.gain }
  function target(param, n) {
    if (ctx && param) param.setTargetAtTime(n, ctx.currentTime, 0.017)
  }
  function context() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) throw Error('請改用支援 Web Audio 的瀏覽器。')
      ctx = new AC({ latencyHint: 'interactive' })
      ctx.onstatechange = () => {
        if (stream) status()
        if (ctx.state === 'running') return
        if (stream && !pending) say('音訊已暫停，請按「恢復聲音」。')
      }
    }
    return ctx
  }
  async function resume() {
    const audio = context()
    if (audio.state === 'running') return
    let timeout
    try {
      await Promise.race([
        audio.resume(),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(Error('音訊暫停，請回到 Safari 分頁再按一次。')), 4000)
        }),
      ])
    } finally {
      clearTimeout(timeout)
    }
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
      backing = limiter()
      localSource.connect(processor).connect(out).connect(backing).connect(ctx.destination)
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
      track().demo ? '練唱曲升降調' : '本機升降調與消人聲',
      `${
        track().demo
          ? ''
          : `<div class="box"><h3>${active ? '伴唱模式' : '原唱模式'} · ${channels === 1 ? '單聲道' : channels >= 2 ? '立體聲' : '偵測聲道中'}</h3>
      <div class="group">${btn('orig', '原唱', 'MicVocal', active ? '' : 'selected')}${btn('back', '伴唱', 'AudioLines', active ? 'selected' : '')}</div>
      ${slide('削弱人聲', 'fxAmount', amount, 0, 100, 1, '%')}<p>「伴唱」會削弱立體聲中央的聲音並保留低頻。置中的樂器可能一起變小，混響或偏向左右的歌聲仍可能聽見。單聲道保留原聲。</p></div>`
      }
      <div class="box"><h3>升降 Key</h3>${slide('半音', 'fxKey', key, -6, 6)}
      <div class="group">${[-4, 0, 4].map((x) => btn('fxPitch', x === 0 ? '原調' : x < 0 ? '低音 −4' : '高音 +4', '', '', '', x)).join('')}</div>
      <p>依自己的音域調整，不改變速度。大幅移調可能影響音質。</p></div>
      ${btn('micStudio', '回錄音室', 'AudioWaveform', 'wide')}`,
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
    put('mixer', { ...conf, gain: base.gain })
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
    target(g.vocal.gain, conf.vocal / 100)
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
    const interrupted = stream && ctx.state !== 'running'
    const label =
      pending && !stream
        ? '等待授權'
        : !stream
          ? '開麥唱歌'
          : interrupted
            ? '恢復聲音'
            : monitor
              ? '監聽中'
              : '收音中'
    $('#micStatus').textContent = stream || pending ? label : '麥克風關閉'
    $('#panic').hidden = !stream && !pending
    $('#panic span').textContent = pending && !stream ? '取消' : '關麥'
    $('#liveMic').hidden = !$('#panic').hidden && !interrupted
    $('#singBar').classList.toggle('interrupted', !!interrupted)
    $('#liveMic span').textContent = label
    $('#liveMic').classList.toggle('live', !!stream)
    $('#liveMic').dataset.go = interrupted ? 'micResume' : 'mix'
    $('#studioBtn').classList.toggle('recording', !!take)
    $('#studioBtn').disabled = saving
    $('#studioBtn').dataset.go = take ? 'micStopTake' : 'micStudio'
    $('#studioBtn').title = take ? '停止錄音' : '開啟錄音室'
    $('#studioBtn span').textContent = take ? time(take.rec.seconds()) : saving ? '儲存中' : '錄音室'
    if ($('#resumeAudio')) $('#resumeAudio').hidden = !interrupted
  }
  function redraw() {
    status()
    if (view() === 'mix') open()
    else if (view() === 'studio') recordPanel()
  }
  function panic(quiet = false) {
    stamp++
    pending = false
    monitor = false
    clearTimeout(impulseTimer)
    clearTimeout(permissionTimer)
    cancelAnimationFrame(micFrame)
    if (take) stopTake(false)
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
    $('#panic i').style.width = '0%'
    status()
    if (!quiet) {
      redraw()
      say('麥克風與監聽已關閉')
    }
  }
  function unavailable() {
    if (!window.isSecureContext) return '請用 HTTPS 開啟網站，瀏覽器才會允許麥克風。'
    if (!navigator.mediaDevices?.getUserMedia)
      return '此瀏覽器不提供收音。請用 Chrome、Edge 或 Safari 直接開啟好唱 KTV。'
    const policy = document.permissionsPolicy || document.featurePolicy
    if (policy?.allowsFeature?.('microphone') === false)
      return '目前的內嵌視窗不允許麥克風，請用一般瀏覽器直接開啟。'
    if (!window.AudioContext && !window.webkitAudioContext)
      return '此裝置缺少 Web Audio，請換用支援的瀏覽器。'
    return ''
  }
  const failure = (e) =>
    ({
      NotAllowedError: '未獲麥克風許可。請在網址列的網站設定允許麥克風，並檢查系統的麥克風權限。',
      SecurityError: '瀏覽器限制此網頁收音。請在一般瀏覽器直接開啟。',
      NotFoundError: '沒有偵測到麥克風，請先連接或啟用音訊輸入裝置。',
      NotReadableError: '無法讀取麥克風，請關閉佔用裝置的通話、錄音或相機程式，再重試。',
      AbortError: '收音中斷，請重新選擇輸入裝置。',
      OverconstrainedError: '找不到已選的麥克風。已切回預設裝置，請重試。',
    })[e.name] || '收音啟動失敗。請換一個輸入裝置或在一般瀏覽器重試。'

  async function startMic(listen = false) {
    if (pending || stream || busy()) return
    fault = unavailable()
    if (fault) {
      redraw()
      return
    }
    pending = true
    const n = ++stamp
    redraw()
    permissionTimer = setTimeout(() => {
      if (pending && n === stamp) {
        const help = $('.micHelp')
        if (help) help.open = true
        say('沒有跳出授權？請看下方的麥克風設定。', 5000)
      }
    }, 6500)
    try {
      // Begin both requests within the click gesture (particularly on iOS).
      resume().catch(() => {
        if (n === stamp) status()
      })
      const preferences = { echoCancellation: conf.ec, noiseSuppression: conf.noise, autoGainControl: false }
      // Ask for basic audio first on iOS. Apply optional enhancements after access.
      const s = await navigator.mediaDevices.getUserMedia({
        audio:
          appleMobile && !selection
            ? true
            : { ...(selection ? { deviceId: { exact: selection } } : {}), ...preferences },
        video: false,
      })
      if (n !== stamp) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      clearTimeout(permissionTimer)
      stream = s
      const input = s.getAudioTracks()[0]
      if (appleMobile && !selection) input?.applyConstraints?.(preferences).catch(() => {})
      if (!input || input.readyState === 'ended') throw new DOMException('無輸入', 'NotFoundError')
      monitor = listen
      if (monitor) conf.gain = Math.min(conf.gain || base.gain, 40)
      input.onended = () => {
        if (stream !== s) return
        panic(true)
        fault = '麥克風已中斷，請重新選擇。'
        selection = ''
        redraw()
        say(fault)
      }
      input.onmute = () => {
        if (stream === s) say('麥克風目前沒有訊號，請檢查系統靜音開關。')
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
        vocal: ctx.createGain(),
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
      g.sum.connect(g.vocal).connect(g.safety).connect(g.master).connect(ctx.destination)
      impulse()
      refresh()
      pending = false
      lastSound = performance.now()
      redraw()
      meter()
      if (ctx.state !== 'running') resume().catch(() => status())
      await listDevices()
      if (n === stamp) updateDevices()
    } catch (e) {
      if (n !== stamp) return
      panic(true)
      if (e.name === 'OverconstrainedError') selection = ''
      fault = failure(e)
      redraw()
      if (!['mix', 'studio'].includes(view())) say(fault, 6000)
    }
  }
  function updateDevices() {
    const field = $('#micDevice')
    if (!field) return
    field.innerHTML =
      '<option value="">系統預設麥克風</option>' +
      devices
        .map((d, i) => `<option value="${h(d.deviceId)}">${h(d.label || '輸入 ' + (i + 1))}</option>`)
        .join('')
    field.value = selection
    field.hidden = !devices.length
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    if (stream) {
      await listDevices()
      updateDevices()
    }
  })
  const samples = new Float32Array(2048)
  function meter() {
    if (!g) return
    micFrame = requestAnimationFrame(meter)
    const now = performance.now()
    if (now - (meter.tick || 0) < 50) return
    meter.tick = now
    g.meter.getFloatTimeDomainData(samples)
    let peak = 0
    for (let x of samples) peak = Math.max(Math.abs(x), peak)
    const level = Math.min(100, Math.sqrt(peak) * 118) + '%'
    $('#panic i').style.width = level
    if (peak > 0.006) lastSound = now
    const levelBar = $('#micLevel')
    if (!levelBar) return
    levelBar.style.width = level
    levelBar.style.background = peak > 0.9 ? '#ff5252' : '#48e1be'
    $('#meterHint').textContent =
      ctx.state !== 'running' ? '音訊暫停' : peak > 0.9 ? '輸入過大' : peak < 0.006 ? '等待聲音' : '收到聲音'
    $('#micSilent').hidden = now - lastSound < 4500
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
  function diagnostics() {
    const url = new URL(location.pathname, location.origin)
    url.searchParams.set('panel', view() === 'studio' ? 'studio' : 'mic')
    return `<details class="micHelp" ${fault || unavailable() ? 'open' : ''}>
    <summary>麥克風沒有聲音？</summary>
    <div class="box">
    <p id="permStatus">先按開麥，再允許瀏覽器使用麥克風。</p>
    ${
      appleMobile
        ? `<p><strong>iPhone 和 iPad</strong>　請複製網址，貼到 Safari 的一般分頁。在網址列按「頁面選單」，視版本按「更多」或「網站設定」，把本站的「麥克風」改成「允許」再重新整理。</p>
    <p>若沒有這個選項，前往「設定」→「App」→「Safari」→「麥克風」，改為「詢問」，再回來按開麥。舊版系統可從「設定」直接找到 Safari。</p>
    <a href="https://support.apple.com/zh-tw/guide/iphone/iphb01fc3c85/ios" rel="noopener" target="_blank">Apple 網站權限說明 ↗</a>`
        : '<p><strong>沒看到授權視窗</strong>　請用一般瀏覽器開啟。在網址列的網站設定允許麥克風，並在系統隱私權設定開放瀏覽器收音。</p>'
    }
    <p><strong>音量條沒動</strong>　選擇正確的麥克風，檢查實體靜音鍵和輸入音量。電視遙控器的語音鍵不一定能當網頁麥克風。</p>
    <p><strong>有訊號但聽不到</strong>　戴耳機並開啟監聽，確認輸出裝置。藍牙可能有延遲，建議使用有線耳機。</p>
    <a id="micDirect" href="${h(url.href)}" target="_blank" rel="noopener">用新分頁開啟試麥頁 ↗</a>
    ${btn('micCopy', '複製網址到其他瀏覽器', 'Copy')}
    </div></details>`
  }
  async function permissions() {
    const n = ++statusRequest
    if (stream) updateDevices()
    try {
      const permission = await navigator.permissions.query({ name: 'microphone' })
      if (n !== statusRequest || !$('#permStatus')) return
      if (fault && permission.state === 'granted') {
        $('#permStatus').textContent = '本次收音未成功，請檢查下方設定再試。'
        return
      }
      $('#permStatus').textContent =
        '瀏覽器麥克風權限　' +
        ({ denied: '已封鎖', granted: '已允許', prompt: '等待授權' }[permission.state] || '未確認')
    } catch {}
  }
  function micControls() {
    const error = fault || unavailable()
    if (!stream)
      return `<div class="box micCard">
      <h3>${pending ? '請允許瀏覽器使用麥克風' : error ? '檢查麥克風權限' : '開啟麥克風'}</h3>
      ${error ? `<p class="warn" role="alert">${h(error)}</p>` : ''}
      ${appleMobile && !pending ? `<p class="iosNotice">請在 Safari 開啟並允許麥克風。${btn('micCopy', '複製網址', 'Copy', 'mini')}</p>` : ''}
      ${
        pending
          ? btn('micStop', '取消開麥', 'X')
          : unavailable()
            ? ''
            : `
      <p>戴上耳機後選「戴耳機開唱」，就能聽見加了音效的歌聲。用喇叭時請選「只收音」，避免尖銳回授。</p>
      <div class="micPair">${btn('micHeadset', '戴耳機開唱', 'Headphones', 'solid')}${btn('micStart', '只收音', 'Mic')}</div>`
      }
    </div>${diagnostics()}`
    return `<div class="box micCard">
      <div class="spread">
        <strong class="signal">${icon('Mic')}${monitor ? '耳機監聽中' : '只收音'}</strong>
        ${btn('micStop', '關麥', 'MicOff')}
      </div>
      <div class="level"><div id="micLevel"></div></div>
      <div class="spread"><small id="meterHint">等待聲音</small><small>音高　<b id="notes">—</b></small></div>
      <p id="micSilent" class="warn" hidden>還沒收到聲音，請換輸入裝置並檢查靜音鍵。</p>
      <button id="resumeAudio" data-go="micResume" class="solid" hidden>恢復聲音</button>
      <select id="micDevice" aria-label="麥克風輸入" hidden ${busy() ? 'disabled' : ''}></select>
      ${btn('micMonitor', monitor ? '關閉耳機監聽' : '戴好耳機，開啟監聽', 'Headphones', monitor ? 'selected' : '')}
      ${monitor ? knob('耳機監聽', 'gain', 0, 100, 1, '%') : '<p>仍會錄到你的歌聲。戴耳機後開啟監聽，才能即時聽見自己。</p>'}
      ${knob('人聲音量', 'vocal', 0, 200, 1, '%')}
    </div>`
  }
  function open() {
    show(
      'mix',
      '開麥與調音',
      `
    ${micControls()}
    ${btn('micStudio', take ? '返回錄音室' : '進錄音室', 'AudioWaveform', 'wide')}
    <div class="spread"><h3>音色預設</h3>${btn('micBypass', bypass ? '恢復效果' : '暫停效果', 'AudioLines', bypass ? 'selected' : '')}</div>
    <div class="group">${presets.map(([t], i) => btn('micPreset', t, '', conf.preset === i ? 'selected' : '', '', i)).join('')}</div>
    <div class="box">
      ${knob('Echo 回音', 'echo', 0, 40, 1, '%')}${knob('回音間隔', 'gap', 60, 450, 5, ' ms')}
      ${knob('重複量', 'repeat', 0, 40, 1, '%')}${knob('殘響', 'room', 0, 35, 1, '%')}${knob('尾音', 'tail', 0.3, 3, 0.1, ' 秒')}
    </div>
    <div class="box">${knob('低音', 'low', -9, 9, 1, ' dB')}${knob('中音', 'mid', -9, 9, 1, ' dB')}${knob('高音', 'high', -9, 9, 1, ' dB')}</div>
    <details><summary>進階與環境音</summary><div class="box">
    ${knob('低切', 'cut', 20, 200, 5, ' Hz')}${knob('中頻', 'midFreq', 300, 4000, 50, ' Hz')}
    ${box('嘗試抑制環境噪音', 'micNoise', conf.noise)}${box('嘗試消除喇叭回音', 'micEC', conf.ec)}
    <p>調整環境音或更換麥克風會重新收音，需再次開啟監聽。錄音中請先停止錄音。</p>
    </div></details>
    ${stream ? diagnostics() : ''}
    ${btn('micReset', '恢復預設', 'RotateCcw')}<p>按 M 可立即關麥。麥克風音效不會更改 YouTube 影片。</p>`,
    )
    permissions()
    status()
  }
  function recordPanel() {
    const info = track()
    const supported = !!window.MediaRecorder
    const isMix = info.local
    const ready = !saving && !pending && supported
    const route = info.demo ? '練唱伴奏 ＋ 你的歌聲' : isMix ? '本機音樂 ＋ 你的歌聲' : '只錄人聲與音效'
    const tip = info.demo
      ? '42 秒原創伴奏。按「從頭混錄整首」，跟著字幕唱出自己的旋律。'
      : isMix
        ? '將錄進目前的檔案聲音與麥克風。若音樂含原唱，可切到伴唱削弱中央人聲。'
        : 'YouTube 只錄你的歌聲與音效。要把音樂一起錄下，請選擇自己有權使用的本機伴奏。'
    show(
      'studio',
      '錄音室',
      `
      <div class="box routeCard">
        <div class="spread"><strong class="studioEyebrow">${icon('AudioWaveform')}${route}</strong>${take ? '<span class="recTime" id="recTime">' + time(take.rec.seconds()) + '</span>' : ''}</div>
        <h3>${h(info.title)}</h3>
        <p>${tip}</p>
        ${!isMix && !busy() ? btn('warmup', '用 42 秒原創伴奏試唱', 'Guitar', 'wide solid') : ''}
        ${!take && !saving ? btn('local', isMix ? '更換音檔' : '選自己的音檔混錄', 'FolderOpen', 'wide') : ''}
        ${
          isMix
            ? `<div class="group">${info.demo ? '' : btn('orig', '原唱', 'MicVocal', active ? '' : 'selected') + btn('back', '伴唱', 'AudioLines', active ? 'selected' : '')}${btn('versions', '調整 Key', 'Music2')}</div>
        ${slide('音樂音量', 'sessionVolume', info.volume, 0, 100, 1, '%')}
        ${!take ? `<details><summary>調整錄音延遲</summary><div>${knob('伴奏延後', 'offset', 0, 500, 5, ' ms')}<p>如果回放時歌聲偏慢，增加伴奏延遲。只影響這次錄下的伴奏，不影響耳機。</p></div></details>` : ''}`
            : ''
        }
      </div>
      ${!supported ? '<p class="warn">此瀏覽器不支援錄音，請改用新版 Chrome、Edge 或 Safari。</p>' : ''}
      ${take ? `<div class="group">${btn('micStopTake', '停止並回放', 'CircleStop', 'solid')}${btn('close', '回歡唱台', 'Music')}</div>` : saving ? '<p role="status">正在整理錄音…</p>' : ''}
      ${
        stream && ready && !take
          ? `<div class="box">
      ${isMix ? btn('micRecord', '從頭混錄整首', 'Disc3', 'solid wide', '', 'start') + btn('micRecord', '從目前位置混錄', 'AudioWaveform', 'wide', '', 'here') : btn('micRecord', '開始錄人聲', 'Disc3', 'solid wide', '', 'vocal')}
      <p>${isMix ? '將同步播放本機音檔。' : '可先開錄，再回歡唱台點播放。建議戴耳機避免收進背景聲。'}按停止、換歌或歌曲結束會儲存到此瀏覽器，不會上傳。</p>
      </div>`
          : ''
      }
      ${micControls()}
      <div class="group">${btn('mix', '調整音效', 'SlidersVertical')}${btn('micLibrary', '我的錄音', 'AudioWaveform')}</div>`,
    )
    permissions()
    status()
  }
  function library(id) {
    if (busy()) return recordPanel()
    return libraryStore.open(id)
  }
  function beforeSong() {
    $('#takePlayer')?.pause()
    if (take) stopTake(false)
  }
  function onEnd() {
    if (!take) return false
    stopTake(true)
    return true
  }
  function stopTake(review = true) {
    if (!take) return
    const item = take
    take = null
    item.review = review
    saving = true
    clearInterval(timer)
    if (review) pauseSong()
    item.rec.stop()
    status()
    if (view() === 'studio') recordPanel()
  }
  async function startTake(mode) {
    if (busy()) return
    if (!stream || !g) return recordPanel()
    const info = track()
    if (info.local && (!backing || !info.volume || !$('#local').src))
      return say('請選擇本機音檔，並將音樂音量調高。')
    if (!conf.vocal) return say('人聲音量是零，請調高後再錄音。')
    if (stream.getAudioTracks()[0]?.readyState !== 'live') return say('麥克風已中斷，請重新開啟。')
    const item = { review: true, created: Date.now(), title: info.title, kind: info.local ? '混音' : '人聲' }
    try {
      if (ctx.state !== 'running') await resume()
      if (!g || busy() || view() !== 'studio') return
      item.rec = capture({
        ctx,
        voice: g.safety,
        backing: info.local ? backing : null,
        offset: conf.offset,
        limiter,
        complete: async ({ blob, elapsed, problem }) => {
          if (take === item) {
            take = null
            clearInterval(timer)
          }
          saving = true
          status()
          if (!blob.size || item.failed) {
            saving = false
            redraw()
            if (!item.failed) say('沒有錄到音訊。請確認麥克風權限和瀏覽器支援。')
            return
          }
          const id = item.created.toString(36) + '-' + Math.random().toString(36).slice(2, 8)
          const saved = await libraryStore.save({
            id,
            created: item.created,
            title: item.title,
            kind: item.kind,
            blob,
            elapsed,
            problem: !!problem,
          })
          saving = false
          status()
          if (item.review && !document.body.classList.contains('remote')) await library(id)
          else {
            if (view() === 'studio') recordPanel()
            say(saved ? '已儲存到「我的錄音」' : '錄音僅暫存，請在「我的錄音」下載。', 5000)
          }
        },
      })
      take = item
      timer = setInterval(() => {
        if (!take) return
        const t = time(item.rec.seconds())
        $('#studioBtn span').textContent = t
        if ($('#recTime')) $('#recTime').textContent = t
      }, 250)
      status()
      if (info.local) await playFile(mode === 'start')
      if (take !== item) return
      close()
      say(info.local ? '正在混錄，按紅色計時器停止。' : '正在錄製人聲，按紅色計時器停止。')
    } catch (e) {
      if (take === item) {
        item.failed = true
        stopTake(false)
      }
      say('無法開始錄音，請確認音檔可以播放，並使用支援錄音的瀏覽器。', 5200)
    }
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
      if (!['gain', 'vocal', 'offset'].includes(k)) {
        conf.preset = -1
        document.querySelectorAll('[data-go=micPreset]').forEach((x) => x.classList.remove('selected'))
      }
      refresh(k === 'tail')
    }
  }
  function change(t) {
    if (busy() && t.id.startsWith('mic')) {
      redraw()
      say('錄音期間請保留目前的輸入裝置。')
      return
    }
    if (t.id === 'micDevice') selection = t.value
    else if (t.id === 'micEC') conf.ec = t.checked
    else if (t.id === 'micNoise') conf.noise = t.checked
    else return
    refresh()
    if (stream) {
      panic(true)
      startMic()
    }
  }
  function act(a, id) {
    if (a === 'micHeadset') return startMic(true)
    if (a === 'micStart') return startMic()
    if (a === 'micResume')
      return resume()
        .then(status)
        .catch(() => say('請先關麥再重新開啟。'))
    if (a === 'micStudio') return recordPanel()
    if (a === 'micLibrary') return library()
    if (a === 'micRecord') return startTake(id)
    if (a === 'micStopTake') return stopTake(true)
    if (a === 'micSelect') return library(id)
    if (a === 'micDelete') return libraryStore.remove(id)
    if (a === 'micCopy') {
      const u = $('#micDirect')?.href
      if (navigator.clipboard?.writeText && u)
        return navigator.clipboard
          .writeText(u)
          .then(() => say('已複製試麥網址'))
          .catch(() => say('請長按連結複製網址'))
      return say('請長按連結複製網址')
    }
    if (a === 'micStop') return panic()
    if (a === 'micMonitor') {
      if (!stream) return
      monitor = !monitor
      if (monitor) conf.gain = Math.min(conf.gain || base.gain, 40)
      resume().catch(() => say('請重試或換用一般瀏覽器'))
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
    refresh(true)
    redraw()
  }
  return {
    resume,
    attach,
    volume,
    suppress,
    localPanel,
    keyText,
    open,
    panic,
    act,
    input,
    change,
    adjust,
    beforeSong,
    onEnd,
    busy,
    recordPanel,
    library,
    release: libraryStore.releases,
  }
}
