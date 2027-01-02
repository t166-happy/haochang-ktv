// Opt-in, temporary rooms. WebRTC data for queue/reactions; guest microphone audio only after the guest taps 開麥合唱.
export function lobby({ $, h, btn, box, say, show, close, view, dispatch, changed, inCatalogue }) {
  let peer = null,
    link = null,
    role = '',
    code = '',
    statusLine = '',
    name = '',
    lock = false,
    control = false,
    current = null,
    connected = false,
    created = 0,
    timer,
    pendingJoin = '',
    members = new Map(),
    micAllow = true,
    micOn = false,
    micCall = null,
    micStream = null,
    remoteMics = new Map()
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const address = () => location.origin + location.pathname + '#join=' + code
  const valid = (s) => /^[A-HJ-NP-Z2-9]{10}$/.test(s)
  const key = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => alpha[x % 32]).join('')
  const status = () => (role === 'host' ? '包廂 ' + code + ' · ' + members.size + ' 人連線' + (remoteMics.size ? ' · 🎤 ' + remoteMics.size + ' 人合唱中' : '') : statusLine)
  function scripts(file) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'assets/' + file + '.js'
      s.onload = resolve
      s.onerror = reject
      document.head.append(s)
    })
  }
  const sendTo = (c, x) => {
    try {
      if (c?.open) c.send(x)
    } catch {}
  }
  function broadcast() {
    if (role !== 'host' || !connected) return
    const s = { ...dispatch('read'), control, lock, micAllow }
    for (let c of members.keys()) sendTo(c, { type: 'state', s })
  }
  function stopGuestMic(notify = true) {
    const was = micOn
    micOn = false
    try { micCall?.close() } catch {}
    micCall = null
    micStream?.getTracks().forEach((t) => t.stop())
    micStream = null
    if (was && notify) changed()
  }
  function closeRemoteMics() {
    for (const x of remoteMics.values()) {
      try { x.call?.close() } catch {}
      x.audio?.pause()
      x.audio?.remove()
    }
    remoteMics.clear()
  }
  function shutdown() {
    clearTimeout(timer)
    const p = peer
    peer = null
    link = null
    role = ''
    connected = false
    current = null
    members.clear()
    stopGuestMic(false)
    closeRemoteMics()
    if (p) p.destroy()
  }
  function leave(msg) {
    let guest = role === 'guest'
    shutdown()
    if (view() === 'room') close()
    if (guest) {
      history.replaceState(null, '', location.pathname)
      location.reload()
      return
    }
    changed()
    if (msg) say(msg, 5500)
  }
  function inform(text) {
    statusLine = text
    const s = $('#roomLine')
    if (s) s.textContent = text
  }
  function failure(msg) {
    clearTimeout(timer)
    let p = peer
    peer = null
    connected = false
    link = null
    role = ''
    members.clear()
    stopGuestMic(false)
    closeRemoteMics()
    if (p) p.destroy()
    changed()
    if (view() === 'room') open()
    say(msg || '無法連線到包廂，請檢查網路或改在主畫面點歌。', 5500)
  }
  function init() {
    const k = new URLSearchParams(location.hash.slice(1)).get('join')?.toUpperCase()
    if (valid(k)) {
      pendingJoin = k
      open()
    }
  }
  function open() {
    if (!role) {
      show(
        'room',
        '包廂點歌',
        `<p>讓手機掃碼加入，電視或電腦負責播放 YouTube。加入的人使用暱稱，不需要你的帳號。</p>
    ${btn('roomHost', '在這台裝置開包廂', 'QrCode', 'solid wide')}
    <div class="box"><h3>加入朋友的包廂</h3>
    <label>暱稱<input id="roomNick" maxlength="16" value="${h(name)}" placeholder="例如 小美"></label>
    <label>包廂碼<input id="roomCode" maxlength="13" value="${h(pendingJoin)}" placeholder="10 碼英數字" autocapitalize="characters"></label>
    ${btn('roomJoin', '加入點歌', 'Smartphone', 'outline')}</div>
    <p>開房或加入時才使用 PeerJS 公共服務建立 WebRTC 連線，連線服務會處理網路位址。房內分享暱稱、歌單、控制與小動畫訊息；麥克風預設關閉，只有你按「開麥合唱」並允許權限後，歌聲才會即時傳給房主裝置播放，不錄音、不上傳雲端。只分享給信任的朋友。部分網路會阻擋連線。</p>`,
      )
      return
    }
    if (!connected) {
      show('room', '正在連線', `<p id="roomLine">${h(statusLine)}</p>${btn('roomLeave', '取消')}`)
      return
    }
    if (role === 'guest') {
      show(
        'room',
        '手機點歌',
        `<h3>${h(name)} · ${h(code)}</h3><p>點一下歌名加入待唱。${current?.control ? '房主已開放播放控制。' : '目前由房主掌控播放。'}</p><p>送小動畫給主畫面，或開自己的麥克風合唱（建議戴耳機，避免回授）。</p><div class="group">${btn('remote', '👍 點讚', '', 'mini', '', 'like')}${btn('remote', '🎆 煙火', '', 'mini', '', 'fireworks')}${btn('remote', '🎉 彩帶', '', 'mini', '', 'confetti')}${btn('remote', '👏 拍手', '', 'mini', '', 'clap')}</div><div class="group">${btn('roomMic', micOn ? '🔇 關閉麥克風' : '🎤 開麥合唱', '', micOn ? 'solid' : 'outline')}${btn('roomLeave', '離開此包廂', 'X')}</div><p>${micOn ? '🎤 麥克風開啟中，你的歌聲會在房主裝置播放。' : current?.micAllow === false ? '房主目前未開放來賓麥克風。' : '麥克風關閉中。'}</p>`,
      )
      return
    }
    show(
      'room',
      '掃碼加入包廂',
      `<div id="qr" class="qr"></div><div class="code">${h(code)}</div>
  ${btn('roomCopy', '複製加入連結', 'Copy')}
  <div class="box"><div class="spread"><strong id="roomCount">連線 ${members.size} 人</strong><small>歡唱中 · ${Math.floor((Date.now() - created) / 60000)} 分鐘</small></div>
  <div id="roomList" class="hint">${[...members.entries()].map(([c, x]) => h(x.name) + (remoteMics.has(c.peer) ? ' 🎤合唱中 ' + btn('roomMicMute', remoteMics.get(c.peer).audio?.muted ? '取消靜音' : '靜音此麥', '', 'mini', '', c.peer) : '')).join('、') || '等朋友加入'}</div>
  ${box('暫停接受新點歌', 'roomLock', lock)}${box('讓來賓切歌、控制音量與 Echo', 'roomControl', control)}${box('讓來賓開麥合唱（歌聲在這台裝置播放）', 'roomMicAllow', micAllow)}</div>
  <p>開房裝置是播放主機，請保持頁面開啟。離開頁面或關閉包廂即結束連線。主機上的待唱會保留。</p>${btn('roomLeave', '關閉包廂', 'X')}`,
    )
    let qr = window.qrcode(0, 'M')
    qr.addData(address())
    qr.make()
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })
  }
  function hostConn(c) {
    if (members.size >= 12) {
      c.close()
      return
    }
    let user = { name: '來賓', last: 0 }
    c.on('open', () => {
      if (!c.peer.startsWith('hcguest-') || members.size >= 12) {
        c.close()
        return
      }
      members.set(c, user)
      broadcast()
      changed()
    })
    c.on('close', () => {
      const rm = remoteMics.get(c.peer)
      if (rm) { try { rm.call?.close() } catch {}; rm.audio?.pause(); rm.audio?.remove(); remoteMics.delete(c.peer) }
      members.delete(c)
      if (role === 'host') {
        changed()
        if (view() === 'room') open()
      }
    })
    c.on('error', () => c.close())
    c.on('data', (m) => {
      if (!m || !members.has(c) || typeof m.a !== 'string' || m.a.length > 24) return
      if (m.a === 'hello') {
        user.name = String(m.name || '來賓').slice(0, 16)
        if (view() === 'room') open()
        broadcast()
        return
      }
      if (Date.now() - user.last < 250) return
      user.last = Date.now()
      if (m.a === 'reaction') {
        const kind = ['like', 'fireworks', 'confetti', 'clap'].includes(m.v) ? m.v : ''
        if (!kind) return
        dispatch('reaction', kind, user.name)
        for (const other of members.keys()) if (other !== c) sendTo(other, { type: 'reaction', kind, name: user.name })
        return
      }
      if (m.a === 'queue' && lock) return sendTo(c, { type: 'msg', text: '房主暫時關閉點歌' })
      if (!control && !['queue', 'cheer'].includes(m.a))
        return sendTo(c, { type: 'msg', text: '目前由房主控制播放' })
      dispatch(m.a, String(m.v || '').slice(0, 12), user.name)
      broadcast()
    })
  }
  async function start(as) {
    if (role) return
    let k = as === 'host' ? key() : pendingJoin
    if (!valid(k)) return say('請輸入 10 碼包廂碼')
    if (!window.RTCPeerConnection) return say('瀏覽器不支援 WebRTC，請改用主畫面點歌')
    code = k
    role = as
    control = lock = false
    micAllow = true
    statusLine = '正在建立臨時連線…'
    connected = false
    open()
    try {
      if (!window.Peer) await scripts('peer')
      if (!window.qrcode && as === 'host') await scripts('qrcode')
      if (!role || code !== k) return
      const p = (peer = new window.Peer(as === 'host' ? 'hcktv-' + code : 'hcguest-' + key(), { debug: 0 }))
      timer = setTimeout(() => {
        if (p === peer && !connected) failure('連線逾時，請在相同 Wi-Fi 重試，或直接用主機點歌。')
      }, 23000)
      p.on('error', (e) => {
        if (p !== peer) return
        if (connected && role === 'host') {
          say('新連線失敗，既有點歌功能保留')
          return
        }
        failure(
          e.type === 'peer-unavailable' ? '找不到包廂，請核對包廂碼。' : '無法建立連線，請檢查網路後重試。',
        )
      })
      p.on('connection', (c) => {
        if (role === 'host') hostConn(c)
        else c.close()
      })
      p.on('call', (call) => {
        if (role !== 'host' || !micAllow || !String(call.peer || '').startsWith('hcguest-')) {
          try { call.close() } catch {}
          return
        }
        const member = [...members.entries()].find(([c]) => c.peer === call.peer)?.[1]
        const guestName = String(call.metadata?.name || member?.name || '來賓').slice(0, 16)
        call.answer()
        call.on('stream', (stream) => {
          if (p !== peer || role !== 'host') return
          remoteMics.get(call.peer)?.audio?.remove()
          const audio = document.createElement('audio')
          audio.autoplay = true
          audio.playsInline = true
          audio.volume = 0.92
          audio.srcObject = stream
          audio.style.display = 'none'
          document.body.append(audio)
          audio.play().catch(() => say('來賓麥克風已連線，請點一下主畫面啟用聲音'))
          remoteMics.set(call.peer, { call, audio, name: guestName })
          dispatch('mic-on', '', guestName)
          changed()
          if (view() === 'room') open()
        })
        const done = () => {
          if (remoteMics.get(call.peer)?.call === call) {
            remoteMics.get(call.peer).audio?.remove()
            remoteMics.delete(call.peer)
            dispatch('mic-off', '', guestName)
            changed()
            if (view() === 'room') open()
          }
        }
        call.on('close', done)
        call.on('error', done)
      })
      p.on('open', () => {
        if (p !== peer) return
        if (as === 'host') {
          connected = true
          created = Date.now()
          clearTimeout(timer)
          changed()
          if (view() === 'room') open()
          return
        }
        inform('正在連接播放主機…')
        link = p.connect('hcktv-' + code, { reliable: true, serialization: 'json' })
        link.on('open', () => {
          sendTo(link, { a: 'hello', name })
        })
        link.on('data', (m) => {
          if (p !== peer) return
          if (m?.type === 'msg') say(String(m.text).slice(0, 100))
          if (m?.type === 'reaction' && ['like', 'fireworks', 'confetti', 'clap'].includes(m.kind))
            dispatch('reaction', m.kind, String(m.name || '來賓').slice(0, 16))
          if (m?.type !== 'state' || !m.s || !Array.isArray(m.s.queue)) return
          current = m.s
          current.queue = current.queue
            .slice(0, 200)
            .map((x) => ({
              id: String(x.id || '').slice(0, 16),
              person: String(x.person || '').slice(0, 16),
              title: String(x.title || '').slice(0, 80),
            }))
          if (!connected) {
            connected = true
            clearTimeout(timer)
            dispatch('guest')
            close()
            say('已加入包廂 · 選歌即可加入待唱')
          }
          changed()
        })
        link.on('close', () => {
          if (peer === p) {
            if (connected) leave()
            else failure()
          }
        })
        link.on('error', () => {
          if (peer === p) failure()
        })
      })
    } catch {
      failure()
    }
  }
  function send(a, v) {
    if (!link?.open) return say('尚未連線')
    if (a === 'queue' && current?.lock) return say('房主暫停點歌')
    if (a === 'queue' && !inCatalogue(v)) return say('來賓請選內建歌庫')
    if (!current?.control && !['queue', 'cheer', 'reaction'].includes(a)) return say('目前由房主控制播放')
    sendTo(link, { a, v })
    if (a === 'queue') say('點歌已送出')
  }
  async function toggleMic() {
    if (role !== 'guest' || !connected || !peer) return say('加入包廂後才能開麥合唱')
    if (micOn) { stopGuestMic(); say('麥克風已關閉'); if (view() === 'room') open(); return }
    if (current?.micAllow === false) return say('房主目前未開放來賓麥克風')
    if (!navigator.mediaDevices?.getUserMedia) return say('此瀏覽器不支援麥克風，請用 HTTPS 開啟')
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      })
      micCall = peer.call('hcktv-' + code, micStream, { metadata: { name } })
      if (!micCall) throw new Error('call failed')
      micOn = true
      micCall.on('close', () => { if (micOn) { stopGuestMic(); say('麥克風連線已結束'); if (view() === 'room') open() } })
      micCall.on('error', () => { stopGuestMic(); say('麥克風連線失敗，請重試'); if (view() === 'room') open() })
      say('🎤 已開麥合唱，建議戴耳機避免回授')
      changed()
      if (view() === 'room') open()
    } catch {
      stopGuestMic(false)
      say('無法開啟麥克風，請允許瀏覽器麥克風權限後重試')
    }
  }
  function act(a, id = '') {
    if (a === 'roomHost') start('host')
    if (a === 'roomJoin') {
      name = $('#roomNick').value.trim() || '來賓'
      pendingJoin = $('#roomCode').value.trim().replace(/\s/g, '').toUpperCase()
      start('guest')
    }
    if (a === 'roomLeave') leave('已關閉包廂')
    if (a === 'roomMic') toggleMic()
    if (a === 'roomMicMute') {
      const rm = remoteMics.get(id)
      if (rm?.audio) { rm.audio.muted = !rm.audio.muted; say(rm.name + (rm.audio.muted ? ' 的麥克風已靜音' : ' 的麥克風已取消靜音')); if (view() === 'room') open() }
    }
    if (a === 'roomCopy')
      navigator.clipboard
        ?.writeText(address())
        .then(() => say('已複製連結'))
        .catch(() => say('請改用掃碼加入'))
  }
  function change(t) {
    if (t.id === 'roomControl') control = t.checked
    if (t.id === 'roomLock') lock = t.checked
    if (t.id === 'roomMicAllow') {
      micAllow = t.checked
      if (!micAllow) closeRemoteMics()
      changed()
    }
    broadcast()
  }
  return {
    init,
    open,
    act,
    change,
    shutdown,
    send,
    status,
    broadcast,
    state: () => current,
    on: () => connected,
    guest: () => connected && role === 'guest',
    mic: () => micOn,
    micCount: () => remoteMics.size,
  }
}
