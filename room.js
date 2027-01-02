// Opt-in, temporary rooms. Only messages over a WebRTC data channel, no media.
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
    members = new Map()
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const address = () => location.origin + location.pathname + '#join=' + code
  const valid = (s) => /^[A-HJ-NP-Z2-9]{10}$/.test(s)
  const key = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => alpha[x % 32]).join('')
  const status = () => (role === 'host' ? '包廂 ' + code + ' · ' + members.size + ' 人連線' : statusLine)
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
    const s = { ...dispatch('read'), control, lock }
    for (let c of members.keys()) sendTo(c, { type: 'state', s })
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
    <p>開房或加入時才使用 PeerJS 公共服務建立 WebRTC 連線，連線服務會處理網路位址。房內分享暱稱、歌單和控制訊息，不傳麥克風或影音。只分享給信任的朋友。部分網路會阻擋連線。</p>`,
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
        `<h3>${h(name)} · ${h(code)}</h3><p>點一下歌名加入待唱。${current?.control ? '房主已開放播放控制。' : '目前由房主掌控播放。'}</p>${btn('roomLeave', '離開此包廂', 'X')}`,
      )
      return
    }
    show(
      'room',
      '掃碼加入包廂',
      `<div id="qr" class="qr"></div><div class="code">${h(code)}</div>
  ${btn('roomCopy', '複製加入連結', 'Copy')}
  <div class="box"><div class="spread"><strong id="roomCount">連線 ${members.size} 人</strong><small>歡唱中 · ${Math.floor((Date.now() - created) / 60000)} 分鐘</small></div>
  <div id="roomList" class="hint">${[...members.values()].map((x) => h(x.name)).join('、') || '等朋友加入'}</div>
  ${box('暫停接受新點歌', 'roomLock', lock)}${box('讓來賓切歌、控制音量與 Echo', 'roomControl', control)}</div>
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
      if (Date.now() - user.last < 300) return
      user.last = Date.now()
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
    if (!current?.control && !['queue', 'cheer'].includes(a)) return say('目前由房主控制播放')
    sendTo(link, { a, v })
    if (a === 'queue') say('點歌已送出')
  }
  function act(a) {
    if (a === 'roomHost') start('host')
    if (a === 'roomJoin') {
      name = $('#roomNick').value.trim() || '來賓'
      pendingJoin = $('#roomCode').value.trim().replace(/\s/g, '').toUpperCase()
      start('guest')
    }
    if (a === 'roomLeave') leave('已關閉包廂')
    if (a === 'roomCopy')
      navigator.clipboard
        ?.writeText(address())
        .then(() => say('已複製連結'))
        .catch(() => say('請改用掃碼加入'))
  }
  function change(t) {
    if (t.id === 'roomControl') control = t.checked
    if (t.id === 'roomLock') lock = t.checked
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
  }
}
