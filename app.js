import { songs, presets } from './songs.js?v=6'
import {
  clean,
  h,
  clamp,
  time,
  parseText,
  newSong,
  extractID,
  align,
  youtube,
  loadKey,
  saveKey,
} from './core.js'
import { studio } from './sound.js?v=5'
import { lobby } from './room.js?v=5'
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)]
const icon = (n) => `<svg class="i" aria-hidden="true"><use href="assets/icons.svg#${n}"></use></svg>`
const beat = $('.beat').outerHTML
$$('[data-icon]').forEach((el) => {
  el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon))
  if (el.title && !el.hasAttribute('aria-label')) el.ariaLabel = el.title
})
const btn = (go, text, ic = '', c = '', title = '', id = '') =>
  `<button type="button" data-go="${go}" class="${c}" data-id="${h(id)}" ${title ? `title="${h(title)}" aria-label="${h(title)}"` : ''}>${ic ? icon(ic) : ''}${h(text)}</button>`
const ico = (go, ic, title, id = '', cla = '') => btn(go, '', ic, 'icon ' + cla, title, id)
const link = (url, txt) => `<a href="${h(url)}" target="_blank" rel="noopener">${h(txt)} ↗</a>`
const searchURL = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)
const box = (label, source, checked) =>
  `<label class="line"><input type="checkbox" id="${source}" ${checked ? 'checked' : ''}>${h(label)}</label>`
const sheet = $('#sheet'),
  content = $('#content'),
  toast = $('#toast')
let toastTimeout,
  view = '',
  lastFocus
function say(text, duration = 3200) {
  clearTimeout(toastTimeout)
  ;(sheet.open ? sheet : document.fullscreenElement || document.body).append(toast)
  toast.textContent = text
  toast.hidden = false
  toastTimeout = setTimeout(() => (toast.hidden = true), duration)
}
function show(name, title, html) {
  if (view === 'takes' && name !== 'takes') music.release()
  if (!sheet.open) lastFocus = document.activeElement
  view = name
  $('#sheetTitle').textContent = title
  content.innerHTML = html
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
function close() {
  if (sheet.open) sheet.close()
  view = ''
  toast.hidden = true
}
sheet.addEventListener('close', () => {
  if (!sheet.open) {
    view = ''
    document.body.append(toast)
    toast.hidden = true
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true })
  }
})
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) {
    let r = sheet.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
  }
})
const put = (k, v) => {
  if (!saveKey(k, v)) say('無法寫入裝置儲存空間，這次變更僅在目前頁面有效。')
}
const opts = {
  volume: 80,
  mode: 'back',
  auto: 'next',
  repeat: 'off',
  cc: true,
  approx: true,
  sort: 'default',
  tv: false,
  contrast: false,
  ...loadKey('opts', {}),
}
const saveOpts = () => put('opts', opts)
const state = {
  extra: loadKey('extra', []),
  edit: loadKey('edit', {}),
  fav: loadKey('fav', []),
  history: loadKey('history', []),
  queue: loadKey('queue', []),
  sync: loadKey('sync', {}),
  pins: loadKey('pins', {}),
  counts: loadKey('counts', {}),
}
const store = (...keys) => keys.forEach((k) => put(k, state[k]))
const builtIn = new Map(songs.map((s) => [s.id, s]))
const inCatalogue = (id) => builtIn.has(id)
function all() {
  return [...state.extra, ...songs.map((s) => state.edit[s.id] || s)]
}
function song(id) {
  return state.extra.find((t) => t.id === id) || state.edit[id] || builtIn.get(id)
}
const byVideo = (id) => id && all().find((s) => s.v.includes(id))
const recent = loadKey('where', null)
const entry = new URLSearchParams(location.search)
let requestId = inCatalogue(entry.get('song')) ? entry.get('song') : ''
let freshOnly = entry.get('list') === 'new' && (!requestId || builtIn.get(requestId).fresh)
const firstNew = songs.find((s) => s.fresh)
let now = song(requestId) || (freshOnly && song(firstNew?.id)) || song(recent?.id) || songs[0],
  localURL = '',
  idx = opts.mode === 'tv' ? 0 : 1,
  started = false,
  playing = false,
  tab = 'all',
  cat = '全部',
  catMode = 'lang',
  catArtist = '全部歌手',
  verFilter = 'all',
  muted = false,
  playerMuted = false,
  warnedMuted = false,
  lastGesture = 0,
  userInteracted = false,
  lastUnmuteTry = 0,
  audibleTimers = [],
  undo = null,
  historyStack = [],
  qname = '',
  ab = [null, null],
  showSub = true,
  subs = [],
  delay = 0,
  subTag = '',
  currentName = '',
  endTimer,
  lead = null,
  lastPlay = 0,
  curError = false
const prefer = (s, i = opts.mode === 'tv' ? 0 : 1) => (s.local || s.v[i] ? i : s.v[1] ? 1 : 0)
idx = prefer(now)
const videoID = () => now.v[idx] || ''
const sid = () => (now.local ? 'local' : videoID())
const tv = () => opts.mode === 'tv' && !now.local && !!now.v[0]
const dataKey = () => now.id + '-' + (now.v[0] || '') + '-' + (now.v[1] || '')
const meta = () => state.sync[dataKey()] || { marks: [], diff: 0 }
function saveSync(m) {
  state.sync[dataKey()] = m
  store('sync')
}
const preset = { $, h, btn, ico, icon, box, say, show, close, put, slide, sheet, content, view: () => view }
const music = studio({
  ...preset,
  presets,
  track: () => ({
    title: now.title,
    local: !!now.local,
    demo: !!now.demo,
    started,
    playing,
    volume: muted ? 0 : opts.volume,
  }),
  playFile: async (fromStart) => {
    if (!now.local || !local.src) throw Error('請先選擇本機音源。')
    if (fromStart || local.ended) local.currentTime = 0
    await local.play()
  },
  pauseSong,
})
const room = lobby({
  ...preset,
  dispatch: remoteAction,
  changed: renderRoom,
  inCatalogue,
})
const isGuest = () => room.guest()
function asRange(e) {
  e.style.setProperty(
    '--progress',
    ((Number(e.value) - Number(e.min || 0)) / (Number(e.max || 100) - Number(e.min || 0))) * 100 + '%',
  )
}
function slide(label, name, val, min, max, step = 1, unit = '') {
  return `<label class="sl"><span>${label}</span><input type="range" id="${name}" min="${min}" max="${max}" step="${step}" value="${val}" data-unit="${h(unit)}" style="--progress:${((val - min) / (max - min)) * 100}%"><output>${val}${unit}</output></label>`
}
function heart(id) {
  return state.fav.includes(id)
}
const verOf=(s)=>({mv:!!s.v?.[0],karaoke:!!s.v?.[1]})
const verBadge=(s)=>{const v=verOf(s);const sub=(s.note||'').includes('替代伴唱版');return v.mv&&v.karaoke?(sub?'🎬🎤 雙版本・替代伴唱':'🎬🎤 雙版本'):v.karaoke?(sub?'🎤 替代伴唱版':'🎤 官方伴唱版'):v.mv?'🎬 官方MV版・待補伴唱版':'待補版本'}
const verLabel=(i,s)=>i===1?((s?.note||'').includes('替代伴唱版')?'🎤 替代伴唱版':'🎤 官方伴唱版'):'🎬 官方MV版'
function toggleHeart(id) {
  if (!song(id)) return say('本機檔案不會保存到歌庫')
  state.fav = heart(id) ? state.fav.filter((n) => n !== id) : [id, ...state.fav]
  store('fav')
  renderList()
  updatePlayer()
  say(heart(id) ? '已加入收藏' : '已移出收藏')
}
function updateQuery(key, value) {
  const url = new URL(location.href)
  if (value) url.searchParams.set(key, value)
  else url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
}
function setFresh(active) {
  if (freshOnly === active) return
  freshOnly = active
  if (active && requestId && !builtIn.get(requestId).fresh) {
    requestId = ''
    updateQuery('song', '')
  }
  updateQuery('list', active ? 'new' : '')
}
function setTab(t) {
  setFresh(false)
  tab = t
  cat = '全部'
  catArtist = '全部歌手'
  $('#q').value = ''
  $('#list').scrollTop = 0
  renderList()
}
const categories = ['全部', '國語', '台語', '粵語', '英語', '男女對唱']
const LANGUAGES = ['國語', '台語', '粵語', '英語']
function getList() {
  const value = $('#q').value.trim()
  let source =
    tab === 'favs'
      ? state.fav.map(song).filter(Boolean)
      : tab === 'recent'
        ? state.history.map(song).filter(Boolean)
        : all()
  if (requestId && tab === 'all' && opts.sort === 'default') {
    source = [song(requestId), ...source.filter((s) => s.id !== requestId)]
  }
  if (tab === 'queue')
    return state.queue
      .map((q, i) => ({
        ...song(q.id),
        ...(isGuest() && q.title ? { id: 'r' + i, title: q.title, artist: '包廂待唱', art: i % 16 } : {}),
        person: q.person,
        version: q.version,
        index: i,
      }))
      .filter((s) => s.id)
  if (tab === 'all' && freshOnly) source = source.filter((s) => builtIn.get(s.id)?.fresh)
  if (verFilter==='dual') source=source.filter(t=>t.v?.[0]&&t.v?.[1])
  else if (verFilter==='mv') source=source.filter(t=>t.v?.[0])
  else if (verFilter==='karaoke') source=source.filter(t=>t.v?.[1])
  if (catMode === 'artist') {
    if (catArtist !== '全部歌手') source = source.filter((t) => t.artist === catArtist)
  } else if (cat === '自選') source = source.filter((t) => t.id.startsWith('u'))
  else if (LANGUAGES.includes(cat)) source = source.filter((t) => (t.lang || '國語') === cat)
  else if (cat !== '全部') source = source.filter((t) => t.category === cat)
  if (value) {
    let id = extractID(value),
      words = value.split(/\s+/).map(clean)
    source = source.filter((s) =>
      id
        ? s.v.includes(id)
        : words.every(
            (w) =>
              clean(s.title + s.artist + s.id + s.category + (s.lang || '') + (s.zy || '')).includes(w) ||
              w === s.title.length + '字',
          ),
    )
  }
  if (tab === 'all') {
    if (opts.sort === 'title') source.sort((a, b) => a.title.localeCompare(b.title, 'zh-TW'))
    if (opts.sort === 'artist') source.sort((a, b) => a.artist.localeCompare(b.artist, 'zh-TW') || a.title.localeCompare(b.title, 'zh-TW'))
    if (opts.sort === 'count') source.sort((a, b) => (state.counts[b.id] || 0) - (state.counts[a.id] || 0))
  }
  return source
}
function renderList() {
  let queue = tab === 'queue',
    arr = getList(),
    q = $('#q').value.trim(),
    guest = isGuest()
  $('#find').hidden = queue
  $('#nQ').textContent = state.queue.length
  $('#nQ').classList.toggle('filled', !!state.queue.length)
  $$('#tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab)
    b.setAttribute('aria-pressed', b.dataset.tab === tab)
  })
  const artistTags = () => {
    const counts = {}
    all().forEach((s) => { if (s.artist) counts[s.artist] = (counts[s.artist] || 0) + 1 })
    return Object.keys(counts).sort((a, b) => a.localeCompare(b, 'zh-TW')).map((n) => [n, counts[n]])
  }
  $('#chips').innerHTML =
    `<span class="catModeToggle" role="group" aria-label="分類方式">${btn('catMode', '語言分類', '', catMode === 'lang' ? 'active' : '', '以國語／台語／粵語／英語標籤分類', 'lang')}${btn('catMode', '歌手分類', '', catMode === 'artist' ? 'active' : '', '以歌手姓名標籤分類', 'artist')}</span>` +
    (catMode === 'artist'
      ? btn('catArtist', '全部歌手', '', catArtist === '全部歌手' ? 'active' : '', '', '全部歌手') +
        artistTags().map(([n, c]) => btn('catArtist', n, '', n === catArtist ? 'active' : '', n + '（' + c + ' 首）', n)).join('')
      : [...categories, ...(state.extra.length ? ['自選'] : [])]
          .map((n) => btn('cat', n, '', n === cat ? 'active' : '', '', n))
          .join('')) +
    [['all','全部版本'],['dual','🎬🎤 雙版本'],['mv','🎬 官方MV版'],['karaoke','🎤 官方伴唱版']].map(([v,n])=>btn('verFilter',n,'',v===verFilter?'active':'','',v)).join('')
  $('#summary').textContent =
    (queue ? '待唱 ' : tab === 'favs' ? '已收藏 ' : tab === 'recent' ? '最近唱過 ' : q ? '找到 ' : '共 ') +
    arr.length +
    ' 首'
  $('#listTools').innerHTML = queue
    ? guest
      ? ''
      : (undo ? btn('undo', '復原', 'Undo2') : '') +
        (arr.length > 1 ? btn('rotate', '輪唱', 'Users') : '') +
        (arr.length ? btn('clearQ', '清空', 'Trash2') : '')
    : tab === 'all'
      ? btn(
          'sort',
          { default: '預設排序', title: '依歌名', artist: '依歌手', count: '常唱優先' }[opts.sort],
          'ArrowUpDown',
        )
      : tab === 'recent' && arr.length
        ? btn('clearHistory', '清除紀錄', 'Trash2')
        : ''
  if (tab === 'all' && firstNew) {
    const tools = $('#listTools')
    tools.insertAdjacentHTML('afterbegin', btn('fresh', '新收錄', freshOnly ? 'Check' : 'Sparkles', 'fresh'))
    tools.firstElementChild.setAttribute('aria-pressed', freshOnly)
  }
  const empty = (ic, t, action) => `<div class="empty">${icon(ic)}<strong>${h(t)}</strong>${action}</div>`
  const artistCounts = {}
  if (tab === 'all' && opts.sort === 'artist') arr.forEach((s) => { artistCounts[s.artist] = (artistCounts[s.artist] || 0) + 1 })
  let lastArtist = null
  let html = arr
    .map((s) => {
      let current = s.id === (guest ? room.state()?.id : now.id) && !queue
      const inQ = state.queue.some((q) => q.id === s.id),
        art = s.art || 0,
        k = queue ? s.index : s.id
      const subtitle = queue
        ? (s.person ? s.person + ' · ' : '') + s.artist + ' · ' + verLabel(s.version ?? (s.v?.[1]?1:0),s)
        : s.artist + ' · ' + (s.lang ? s.lang + ' · ' : '') + verBadge(s) + (opts.sort === 'count' ? ' · ' + (state.counts[s.id] || 0) + ' 次' : '')
      const head = tab === 'all' && opts.sort === 'artist' && s.artist !== lastArtist ? `<div class="artistHead" role="heading" aria-level="3">🎤 ${h(s.artist)}<span>${artistCounts[s.artist]} 首</span></div>` : ''
      lastArtist = s.artist
      return head + `<div class="song ${current ? 'current' : ''}" data-song="${s.id}">
   <button class="songMain" data-go="${queue ? 'playQ' : guest ? 'queue' : 'playSong'}" data-id="${k}" title="${guest ? '點歌' : '播放'} ${h(s.title)}">
   <span class="art" style="--x:${0.25 + (art % 4) * 33.16}%;--y:${0.25 + Math.floor(art / 4) * 33.16}%">${current ? beat : ''}</span>
   <span class="songText"><b>${h(s.title)}</b><small>${h(subtitle)}</small></span></button>
   ${queue ? (guest ? '' : (k ? ico('up', 'ArrowUp', '上移', k) : '') + (k < arr.length - 1 ? ico('down', 'ArrowDown', '下移', k) : '') + ico('remove', 'X', '移除', k) + ico('qMore', 'Ellipsis', '排歌選單', k)) : ico('heart', 'Heart', heart(s.id) ? '取消收藏' : '收藏', s.id, heart(s.id) ? 'onHeart' : '') + ico('queue', inQ ? 'Check' : 'Plus', inQ ? '已加入待唱' : '加入待唱', s.id, 'enqueue ' + (inQ ? 'queued' : '')) + (guest ? '' : ico('more', 'Ellipsis', '更多操作', s.id))}
  </div>`
    })
    .join('')
  if (!html)
    html = queue
      ? empty('ListMusic', '待唱清單還是空的', btn('browse', '去點歌', 'Music', 'solid'))
      : q
        ? empty(
            'Search',
            '沒有符合的歌曲',
            freshOnly || cat !== '全部' || catArtist !== '全部歌手'
              ? btn('searchAll', '搜尋全部歌曲', 'Search', 'solid')
              : guest
                ? btn('browse', '回到歌庫')
                : `${btn('add', extractID(q) ? '加入此影片' : '貼上 YouTube 連結', 'Plus', 'solid')}${link(searchURL(q + ' 伴奏 KTV'), '在 YouTube 找伴奏')}`,
          )
        : empty(
            tab === 'favs' ? 'Heart' : 'History',
            cat === '全部'
              ? tab === 'recent'
                ? '開始播放後會出現在這裡'
                : '按愛心收藏喜歡的歌曲'
              : '這個分類沒有歌曲',
            btn('browse', '回到歌庫'),
          )
  $('#list').innerHTML = html
  let next = state.queue[0],
    s = song(next?.id)
  $('#upNext').textContent = s
    ? (next.person ? next.person + ' · ' : '') + s.title + '  /  ' + s.artist + ' · ' + verLabel(next.version ?? (s.v?.[1]?1:0),s)
    : '按歌曲旁的 ＋ 加入待唱'
  updateSongOverlay()
}

function updateSongOverlay() {
  const el = $('#songOverlay')
  if (!el) return
  el.hidden = !started
  if (!started) return
  let remain = Infinity,
    total = 0
  try {
    total = duration()
    if (total > 0) remain = total - pos()
  } catch {}
  const q = state.queue[0],
    queued = q && song(q.id),
    nxt = opts.repeat === 'one' ? now : queued,
    ending = !!nxt && total > 20 && remain <= 15 && remain >= -1,
    nowText = now.title + (now.artist ? ' / ' + now.artist : '') + (currentName ? ' · ' + currentName : ''),
    nextText = nxt
      ? nxt.title +
        (nxt.artist ? ' / ' + nxt.artist : '') +
        (opts.repeat !== 'one' && q?.person ? ' · ' + q.person : '') + (opts.repeat !== 'one' && q ? ' · ' + verLabel(q.version ?? (nxt.v?.[1]?1:0),nxt) : '')
      : '',
    nextLabel = ending ? `⏭ 下一首（${Math.max(0, Math.ceil(remain))} 秒）` : '⏭ 下一首',
    sig = [nowText, ending ? nextText : '', nextLabel].join('|')
  if (el.dataset.sig === sig) return
  el.dataset.sig = sig
  el.classList.toggle('ending', ending)
  $('#overlayNow').textContent = nowText
  $('#overlayNextWrap').hidden = !ending
  $('#overlayNextLabel').textContent = nextLabel
  $('#overlayNext').textContent = nextText
}
function updatePlayer() {
  $('#duo').hidden = !!now.demo
  const lyrics = $('#lyrics')
  if (now.demo && lyrics.parentElement !== $('#stage')) $('#stage').append(lyrics)
  if (!now.demo && lyrics.parentElement === $('#stage')) $('#stage').after(lyrics)
  $('#stage').classList.toggle('warmup', !!now.demo)
  $('#heading').textContent = now.title
  $('#heading').classList.toggle('long', now.title.length > 5)
  $('#by').textContent = now.artist
  $('#current').textContent = now.title + (currentName ? '  ·  ' + currentName : '')
  $('#currentInfo').textContent =
    now.artist + '  ·  ' + (now.demo ? '原創伴奏' : now.local ? '本機檔案' : now.labels[idx] + ' · YouTube')
  $('#meta').hidden = !started
  if (started) $('.eyebrow .mini')?.remove()
  $('#ready').textContent = tv() ? '電視原唱模式' : now.local ? '本機試唱' : '準備開唱'
  for (let b of [$('#stageFav'), $('#nowFav')]) {
    b.classList.toggle('onHeart', heart(now.id))
    b.setAttribute('aria-pressed', heart(now.id))
    b.hidden = !!now.local
  }
  const isBack = idx % 2 === 1
  for (let [k, b] of [$('#original'), $('#backing')].entries()) {
    b.classList.toggle('active', +isBack === k)
    b.setAttribute('aria-pressed', +isBack === k)
  }
  $('#variant').textContent = now.local
    ? '本機 · ' + music.keyText()
    : tv()
      ? 'TCL 遙控器'
      : idx < 2
        ? now.labels[idx] + '版'
        : now.labels[idx]
  $('#tune').textContent = now.local ? '升降調' : '版本與調性'
  $('#abLabel').textContent = ab[1] != null ? '循環中' : ab[0] != null ? '已標 A 點' : 'A-B 循環'
  $('#subLabel').textContent = subs.length ? '外掛字幕' : opts.cc ? '影片字幕' : '手動開啟'
  $('#cover').hidden = started
  $('#mount').hidden = !started || !!now.local
  $('#local').hidden = !started || !now.local
  $('#info').hidden = !(tv() || started || now.local)
  const nmarks = meta().marks.filter((p) => p[0] != null && p[1] != null).length
  $('#info').innerHTML = now.demo
    ? `原創練唱 · 42 秒 ${btn('versions', '升降 Key', '', 'mini')}`
    : now.local
      ? `本機立體聲 · ${isBack ? '削弱中央人聲' : '保留原聲'} ${btn('versions', '調整強度與 Key', '', 'mini')}`
      : tv()
        ? `使用電視遙控器開關卡拉 OK。${btn('tvOff', '改用雙版本', '', 'mini')}`
        : `${now.v[0] && now.v[1] ? (idx > 1 ? '備用版本' : nmarks ? `已校正 ${nmarks} 個位置` : opts.approx ? '切換時先試用相同秒數' : '未校準，切換將從頭開始') : '目前只有一個版本'} ${btn('versions', '版本與對時', '', 'mini')} ${link(youtube(videoID()), 'YouTube')}`
  if (lead) $('#info').insertAdjacentHTML('beforeend', btn('cancelLead', '取消帶唱', '', 'mini'))
  $('#play').innerHTML = icon(playing ? 'Pause' : 'Play')
  $('#play').classList.toggle('isPaused', playing)
  $('#play').setAttribute('aria-label', playing ? '暫停' : '播放')
  $('#volume').value = muted ? 0 : opts.volume
  asRange($('#volume'))
  $('#mute').innerHTML = icon(muted || playerMuted || !opts.volume ? 'VolumeX' : 'Volume2')
  document.body.classList.toggle('running', playing)
  document.body.classList.toggle('tv', opts.tv)
  document.body.classList.toggle('contrast', opts.contrast)
  $('#tvBtn').classList.toggle('solid', opts.tv)
  $('#mobilePlay').innerHTML =
    btn('toTop', now.title, '') +
    ico('play', playing ? 'Pause' : 'Play', '播放或暫停') +
    (now.demo
      ? btn('micStudio', '錄音室', '', 'solid')
      : btn(isBack ? 'orig' : 'back', isBack ? '原唱' : '伴唱', '', 'solid')) +
    ico('next', 'SkipForward', '下一首')
  scrollCheck()
  updateSongOverlay()
  room.broadcast()
}
function scrollCheck() {
  $('#mobilePlay').hidden = !(
    started &&
    !isGuest() &&
    innerWidth <= 840 &&
    $('.controls').getBoundingClientRect().bottom < 0
  )
}
window.addEventListener('scroll', scrollCheck, { passive: true })
function repaint() {
  renderList()
  updatePlayer()
}
let player = null,
  ready = false,
  req = 0,
  apiPromise,
  ytWait,
  seenID = '',
  wantPlay = false,
  playerState = -1,
  stallRetries = 0,
  stallLastT = -1,
  stallLastMove = 0
// 網速慢或省流量時主動降畫質，避免 YouTube 一直轉圈緩衝
function suggestedQuality() {
  // v40 緩衝根源：iPhone Safari/PWA 沒有 navigator.connection，舊版回傳
  // undefined，嵌入播放器依 Retina 舞台尺寸用高畫質（1080p）播，手機
  // 頻寬/CPU 跟不上就一直轉圈；YouTube App 有自適應畫質所以沒事。
  // 改為永遠給畫質上限：手機/小螢幕 480p、桌面/TV 720p，KTV 看 MV 足夠。
  const c = navigator.connection
  if (c?.saveData || /(^|-)2g$/.test(c?.effectiveType || '')) return 'small'
  if (c?.effectiveType === '3g') return 'medium'
  const smallScreen = innerWidth <= 900 || matchMedia('(pointer: coarse)').matches
  return smallScreen ? 'large' : 'hd720'
}
function applyQuality(q = suggestedQuality()) {
  try { player?.setPlaybackQuality?.(q) } catch {}
}
function resetStall() {
  stallRetries = 0
  stallLastT = -1
  stallLastMove = Date.now()
}
const local = $('#local')
const markGesture = () => { lastGesture = Date.now(); userInteracted = true }
addEventListener('pointerdown', markGesture, true)
addEventListener('touchend', markGesture, true)
addEventListener('keydown', markGesture, true)
function getAPI() {
  if (window.YT?.Player) return Promise.resolve()
  if (apiPromise) return apiPromise
  apiPromise = new Promise((resolve, reject) => {
    let script = document.createElement('script')
    function fail() {
      apiPromise = null
      script.remove()
      reject(Error('無法連上 YouTube，請檢查網路或瀏覽器設定。'))
    }
    const timer = setTimeout(fail, 14000)
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer)
      resolve()
    }
    script.onerror = () => {
      clearTimeout(timer)
      fail()
    }
    script.src = 'https://www.youtube.com/iframe_api'
    document.head.append(script)
  })
  return apiPromise
}
function warn(text) {
  curError = true
  playing = false
  clearTimeout(ytWait)
  updatePlayer()
  $('#problem').innerHTML =
    `<div>${h(text)}</div><div class="row">${btn('retry', '重試', 'RotateCcw', 'mini')}${now.local ? '' : btn('versions', '換版本', '', 'mini') + link(youtube(videoID()), '前往 YouTube')}${btn('next', '下一首', '', 'mini')}</div>`
  $('#problem').hidden = false
}
function clearProblem() {
  curError = false
  $('#problem').hidden = true
  clearTimeout(ytWait)
}
function played() {
  resetStall()
  clearProblem()
  playing = true
  wantPlay = true
  if (!now.local && seenID !== now.id) {
    state.history = [now.id, ...state.history.filter((id) => id !== now.id)].slice(0, 100)
    state.counts[now.id] = (state.counts[now.id] || 0) + 1
    store('counts', 'history')
    seenID = now.id
  }
  updatePlayer()
}
function pos() {
  try {
    return (now.local ? local.currentTime : ready && player.getCurrentTime()) || 0
  } catch {
    return 0
  }
}
function duration() {
  try {
    return (now.local ? local.duration : ready && player.getDuration()) || 0
  } catch {
    return 0
  }
}
function seek(t) {
  t = clamp(t, 0, Math.max(0, duration() - 0.1) || 86400)
  if (!started) return load(t)
  if (now.local) local.currentTime = t
  else if (ready) player.seekTo(t, true)
}
function setVol(v = opts.volume, m = muted) {
  opts.volume = clamp(v, 0, 100)
  muted = m
  playerMuted = muted
  saveOpts()
  if (ready && player) {
    try {
      player.setVolume(opts.volume)
      if (muted) player.mute()
      else player.unMute()
    } catch {}
  }
  if (now.local) {
    local.muted = muted
    local.volume = opts.volume / 100
  }
  music.volume(muted ? 0 : opts.volume / 100)
  $('#volume').value = muted ? 0 : opts.volume
  asRange($('#volume'))
  $('#mute').innerHTML = icon(muted || playerMuted || !opts.volume ? 'VolumeX' : 'Volume2')
  if (!muted) showSoundGate(false)
}
// 確保播放器真的有聲音（v39 徹底修復）：
// 舊版只在「1.5 秒內有手勢」時才取消靜音，自動下一首/緩衝重連/切歌後
// 沒有新手勢就永遠保持靜音、只跳一次小提示，這是「又沒聲音」的主因。
// 新版：只要使用者曾在這個頁面操作過（點歌/播放/任何按鈕），就主動
// unMute＋套用音量；載入新影片後 YouTube 可能再把播放器靜音，所以
// 播放/緩衝狀態變化後還要延遲重試幾次。完全沒操作過（自動播放被
// 瀏覽器靜音）時不硬闖，改在舞台顯示大顆「點我開啟聲音」按鈕，
// 一點就是使用者手勢，立刻取消靜音續播。
function showSoundGate(show = true) {
  const g = $('#soundGate')
  if (g) g.hidden = !show || muted
}
function ensureAudible(force = false) {
  if (muted) { showSoundGate(false); return false }
  if (!opts.volume) opts.volume = 80
  if (now.local) {
    local.muted = false
    local.volume = opts.volume / 100
  } else if (ready && player) {
    try {
      const isM = player.isMuted?.()
      if (isM && !force && !userInteracted) {
        // 尚未有任何使用者操作：瀏覽器靜音自動播放，顯示大按鈕等一點
        player.setVolume(opts.volume)
        playerMuted = true
        $('#mute').innerHTML = icon('VolumeX')
        if (wantPlay || playing) showSoundGate(true)
        return false
      }
      player.unMute()
      player.setVolume(opts.volume)
      // unMute 後驗證：若仍被靜音（瀏覽器擋下），顯示大按鈕兜底
      setTimeout(() => {
        try {
          if (!muted && ready && player?.isMuted?.() && (wantPlay || playing)) {
            playerMuted = true
            $('#mute').innerHTML = icon('VolumeX')
            showSoundGate(true)
          }
        } catch {}
      }, 450)
    } catch {}
  }
  playerMuted = false
  showSoundGate(false)
  music.volume(opts.volume / 100)
  $('#volume').value = opts.volume
  asRange($('#volume'))
  $('#mute').innerHTML = icon('Volume2')
  return true
}
// 載入/切歌後 YouTube 可能在影片真正開始播時才套用靜音，延遲重試確保有聲
function scheduleAudible() {
  audibleTimers.forEach(clearTimeout)
  audibleTimers = [400, 1200, 2500].map((ms) =>
    setTimeout(() => { if (!muted && (wantPlay || playing)) ensureAudible() }, ms),
  )
}
// 偵測播放器被瀏覽器/YouTube 介面靜音：能自動取消就自動取消，
// 不能（從未操作）就顯示舞台大按鈕，不再只跳容易錯過的小提示
function checkMuted() {
  if (now.local || !ready || !player || muted) return
  try {
    const m = player.isMuted?.()
    const v = player.getVolume?.()
    if (m || v === 0) {
      if (v === 0 && !m) player.setVolume(opts.volume || 80)
      if (m && userInteracted && Date.now() - lastUnmuteTry > 2000) {
        lastUnmuteTry = Date.now()
        ensureAudible()
        return
      }
      if (!playerMuted) {
        playerMuted = true
        $('#mute').innerHTML = icon('VolumeX')
        if (!warnedMuted) {
          warnedMuted = true
          say('影片目前是靜音，點舞台上的「開啟聲音」或喇叭圖示。', 4200)
        }
      }
      if (m && (wantPlay || playing)) showSoundGate(true)
    } else if (playerMuted) {
      playerMuted = false
      showSoundGate(false)
      $('#mute').innerHTML = icon('Volume2')
    }
  } catch {}
}
function pauseSong() {
  clearTimeout(endTimer)
  wantPlay = false
  if (now.local) local.pause()
  else if (player && ready) player.pauseVideo()
}
function stopYT() {
  clearTimeout(ytWait)
  if (player)
    try {
      player.destroy()
    } catch {}
  $('#mount').replaceChildren()
  player = null
  ready = false
  playerState = -1
  resetStall()
}
function showSubFile() {
  subTag = sid()
  const saved = now.local ? null : loadKey('cc-' + subTag, null)
  subs = now.demo
    ? [
        [0, '跟著節拍，唱自己的旋律'],
        [5.9, '準備開唱'],
        [9.1, '3'],
        [10.0, '2'],
        [10.8, '1'],
        [11.7, '晚風吹進小小的房間'],
        [14.8, '窗簾飛到我身邊'],
        [17.8, '遠方一盞一盞的燈'],
        [20.8, '像誰眨著眼'],
        [23.9, '我把今天唱給你聽'],
        [27, '唱到星星睡著以前'],
        [30, '你在窗邊輕輕和著'],
        [33.1, '讓這首歌再慢一點'],
        [36.8, '♪'],
      ].map(([t, text]) => ({ t, text }))
    : saved?.lines || []
  delay = saved?.delay || 0
  showSub = true
  $('#lyrics').hidden = true
}
async function load(start = 0, auto = true, manual = false) {
  if (isGuest()) return
  let token = ++req
  clearTimeout(endTimer)
  clearProblem()
  started = true
  playing = false
  wantPlay = auto
  warnedMuted = false
  resetStall()
  lastPlay = start
  if (subTag !== sid()) showSubFile()
  repaint()
  if (now.local) {
    stopYT()
    try {
      if (!local.src) {
        local.src = localURL
      }
      if (start >= 0) local.currentTime = start
      if (auto) {
        await music.resume()
        await local.play()
      }
    } catch (e) {
      if (token === req)
        warn(
          e.name === 'NotAllowedError'
            ? '請按影片播放鍵開始。'
            : '瀏覽器無法播放此格式，請改用其他音訊或影片。',
        )
    }
    return
  }
  if (local.src) {
    local.pause()
    local.removeAttribute('src')
    local.load()
    if (localURL) {
      if (localURL.startsWith('blob:')) URL.revokeObjectURL(localURL)
      localURL = ''
    }
  }
  let id = videoID()
  if (!id) return warn('沒有這個版本，請重新挑選。')
  try {
    const quality = suggestedQuality()
    const params = { videoId: id, startSeconds: Math.max(0, start), suggestedQuality: quality }
    // 同一支影片已在緩衝/播放且位置相近時不要重載，重載只會讓轉圈重來
    if (ready && auto && player.getVideoData?.()?.video_id === id && Math.abs(pos() - start) < 2) {
      wantPlay = true
      ensureAudible()
      player.playVideo()
      scheduleAudible()
      return
    }
    if (ready) {
      if (auto) {
        player.loadVideoById(params)
        ensureAudible()
        scheduleAudible()
      } else player.cueVideoById(params)
      ytWait = setTimeout(() => {
        if (token === req && !playing && auto) say('若瀏覽器暫停自動播放，請按影片中的播放鍵。')
      }, 6500)
      return
    }
    stopYT()
    await getAPI()
    if (token !== req) return
    let frame = document.createElement('div')
    $('#mount').replaceChildren(frame)

    let instance = new YT.Player(frame, {
      width: '100%',
      height: '100%',
      videoId: id,
      host: 'https://www.youtube.com',
      playerVars: {
        enablejsapi: 1,
        origin: location.origin,
        playsinline: 1,
        controls: 1,
        rel: 0,
        autoplay: 0,
        fs: 1,
        cc_lang_pref: 'zh-Hant',
        hl: 'zh-TW',
        vq: suggestedQuality(),
        ...(opts.cc ? { cc_load_policy: 1 } : {}),
        start: Math.floor(start),
      },
      events: {
        onReady: (e) => {
          if (instance !== player || token !== req) return
          ready = true
          clearProblem()
          setVol()
          // playerVars.start 已指定起點，再 seekTo 會丟棄已緩衝內容造成轉圈，故不重複 seek
          applyQuality()
          if (wantPlay) { player.playVideo(); scheduleAudible() }
          else if (start > 0) player.pauseVideo()
          if (wantPlay)
            ytWait = setTimeout(() => {
              if (instance === player && !playing) say('請按影片中的播放鍵開始歡唱。')
            }, 5500)
        },
        onStateChange: (e) => {
          if (instance !== player || now.local || !ready) return
          const actual = player.getVideoData?.()?.video_id
          if (actual && actual !== videoID()) return
          playerState = e.data
          if (e.data === 1) {
            applyQuality()
            played()
            scheduleAudible()
            setTimeout(checkMuted, 600)
          }
          if (e.data === 3) {
            // 緩衝中：保留 wantPlay，由看門狗逾時救援，不要當成暫停
            applyQuality(stallRetries ? 'small' : suggestedQuality())
            playing = false
            if (!stallLastMove) stallLastMove = Date.now()
            scheduleAudible()
            updatePlayer()
          }
          if (e.data === 2 || e.data === 5) {
            playing = false
            updatePlayer()
          }
          if (e.data === 0) finish()
        },
        onAutoplayBlocked: () => {
          if (instance === player) say('請點影片播放，瀏覽器需要你手動開始。')
        },
        onError: (e) => {
          if (instance === player)
            warn(
              {
                2: '無效的影片編號',
                5: '此瀏覽器暫時無法播放',
                100: '影片已移除或不公開',
                101: '上傳者未開放嵌入播放',
                150: '上傳者未開放嵌入播放',
                153: '播放器未收到來源網址，請用正式網站開啟',
              }[e.data] || 'YouTube 播放失敗，請換版或重試。',
            )
        },
      },
    })
    player = instance
    if (!ready)
      ytWait = setTimeout(() => {
        if (instance === player && !ready) warn('YouTube 連線逾時。請檢查網路或改用其他瀏覽器。')
      }, 17000)
  } catch (e) {
    if (token === req) warn(e.message)
  }
}
function playPause() {
  clearTimeout(endTimer)
  if (curError) {
    stopYT()
    return load(lastPlay)
  }
  if (!started) return load(0)
  if (now.local) {
    if (local.paused) {
      ensureAudible()
      music.resume()
      local.play().catch(() => warn('請直接按影片播放鍵'))
    } else local.pause()
  } else if (!ready) {
    wantPlay = true
    say('正在連接 YouTube…')
  } else if (playerState === 3) {
    wantPlay = true
    ensureAudible()
    player.playVideo()
    say('緩衝中，請稍候…')
  } else if (playing) player.pauseVideo()
  else {
    ensureAudible()
    player.playVideo()
  }
}
local.onplay = () => {
  if (now.local) played()
}
local.onpause = () => {
  if (now.local) {
    playing = false
    updatePlayer()
  }
}
local.onended = () => {
  if (now.local) finish()
}
local.onerror = () => {
  if (now.local && local.hasAttribute('src')) warn('本機檔案無法播放，請檢查格式。')
}
function choose(s, choice, person = '', start = 0, backwards = false, auto = true) {
  if (!s || isGuest()) return
  music.beforeSong()
  if (requestId && s.id !== requestId) {
    requestId = ''
    updateQuery('song', '')
  }
  if (!backwards && started && !now.local && s.id !== now.id) historyStack.push([now, idx, currentName])
  if (!now.local && s.local) stopYT()
  if (s.local) {
    idx = 0
    music.suppress(false)
  } else idx = prefer(s, choice)
  now = s
  currentName = person
  ab = [null, null]
  lead = null
  load(start, auto)
  // 沒有已點歌曲時自動墊兩首待唱（可切歌或在待唱移除取消；客人模式不觸發）
  if (!state.queue.length) fillRandomQueue(2)
  if (innerWidth <= 840 && !document.fullscreenElement) window.scrollTo({ top: 0, behavior: 'smooth' })
}
function switchTo(to, ask = true, fromLead = false) {
  if (!fromLead) lead = null
  if (now.demo) return say('這首練唱曲為純伴奏。')
  if (now.local) {
    idx = to % 2
    music.suppress(idx === 1)
    updatePlayer()
    if (view === 'local') music.localPanel()
    if (view === 'studio') music.recordPanel()
    if (!started) load()
    else say(idx ? '已削弱中央人聲，部分樂器也可能變小' : '已恢復原聲')
    return
  }
  if (tv() && to === 1 && ask) {
    show(
      'switch',
      '電視原唱模式',
      `<p>同一支 MV 繼續播放。請用 TCL 遙控器切換卡拉 OK。這個網站無法直接控制電視音效。</p>${btn('stayTV', '繼續使用遙控器', 'Tv', 'solid')}${btn('goDuo', '改播另一支伴唱影片', 'AudioLines', 'outline')}<p>改用雙版本前，請先把電視的消人聲功能關掉。</p>`,
    )
    return
  }
  if (!now.v[to]) return pairDialog(to)
  if (idx === to) return started ? (playing ? undefined : playPause()) : load()
  const from = idx,
    m = meta(),
    p = pos(),
    samePair = from <= 1 && to <= 1,
    ok = m.marks.some((x) => x[0] != null && x[1] != null)
  const next = samePair ? align(p, m.marks, from, to, (to === 1 ? 1 : -1) * m.diff) : 0
  idx = to
  ab = [null, null]
  if (!started) {
    updatePlayer()
    return load(0)
  }
  if (!samePair) say('備選版本從頭開始。')
  else say(ok ? '已依校正標記自動對齊進度，可隨時切換主唱／伴唱。' : '已自動對齊相同秒數，可隨時切換主唱／伴唱；不同步可到「版本與調性」校正。', 3200)
  load(next, playing || curError || p < 0.1)
}

function changeQ(a, backup = false) {
  undo = backup ? state.queue.slice() : null
  state.queue = a
  store('queue')
  renderList()
  room.broadcast()
}
function enqueue(id, first = false, person = qname, version) {
  if (!song(id)) return
  if (isGuest()) {
    room.send('queue', id)
    return
  }
  const sg=song(id); let data = { id, person: String(person || '').slice(0, 16), version: version ?? (sg.v?.[1]?1:0) }
  if (!first && state.queue.some((q) => q.id === id && q.person === data.person && (q.version??1)===data.version)) return say('已在待唱清單中')
  if (state.queue.length >= 200) return say('待唱已達 200 首')
  changeQ(
    first
      ? [data, ...state.queue.filter((x) => x.id !== id || x.person !== data.person || (x.version??1)!==data.version)]
      : [...state.queue, data],
  )
  say('已' + (first ? '插播至下一首' : '加入待唱') + ' · ' + song(id).title + ' · ' + verLabel(data.version,sg))
}
function playQ(i = 0) {
  const q = state.queue[i]
  if (!q || isGuest()) return
  const a = state.queue.slice()
  a.splice(i, 1)
  if (opts.repeat === 'queue' && !now.local && started && now.id !== q.id)
    a.push({ id: now.id, person: currentName, version: idx })
  changeQ(a)
  choose(song(q.id), q.version, q.person)
}
const mandarinRandomPool = () =>
  all().filter(
    (s) =>
      s.lang === '國語' &&
      s.id !== now.id &&
      (s.v?.[0] || s.v?.[1]) &&
      !state.queue.some((q) => q.id === s.id),
  )
function fillRandomQueue(n = 2) {
  if (isGuest() || state.queue.length) return 0
  const pool = mandarinRandomPool()
  const picks = []
  while (pool.length && picks.length < n) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
  if (!picks.length) return 0
  changeQ(picks.map((s) => ({ id: s.id, person: '🎲 隨機', version: s.v?.[1] ? 1 : 0 })))
  say('待唱已空，隨機抓 ' + picks.length + ' 首國語歌：' + picks.map((s) => s.title).join('、') + '（可切歌或在待唱移除取消）', 4200)
  return picks.length
}
function next(automatic = false) {
  if (state.queue.length) return playQ()
  if (automatic && opts.auto === 'manual') return say('待唱清單已唱完')
  // 沒有待播歌曲時隨機抓兩首國語歌進待唱並播放，可隨時切歌或移除取消
  if (fillRandomQueue(2)) return playQ()
  say('待唱清單已唱完')
}
function finish() {
  window.dispatchEvent(new CustomEvent('ktv-song-ended'))
  if (!playing && curError) return
  playing = false
  lastPlay = 0
  lead = null
  updatePlayer()
  clearTimeout(endTimer)
  if (music.onEnd()) return
  if (opts.repeat === 'one') return load(0)
  if (opts.auto === 'manual') return say('演唱結束，按下一首繼續')
  if (opts.auto === 'wait') {
    say('5 秒後接下一首，按播放可重唱', 4800)
    endTimer = setTimeout(() => next(true), 5000)
  } else next(true)
}
function handleQ(a, i) {
  if (isGuest()) return
  const copy = state.queue.slice(),
    q = copy[i]
  if (a === 'undo' && undo) {
    const temp = undo
    undo = null
    changeQ(temp)
    return
  }
  if (a === 'clearQ') {
    return show(
      'clear',
      '清空待唱清單？',
      `<p>目前播放的歌曲會繼續。清除後可以按一次復原。</p>${btn('confirmClear', '清空待唱', 'Trash2', 'solid')}`,
    )
  }
  if (a === 'confirmClear') {
    close()
    changeQ([], true)
    return
  }
  if (a === 'rotate') {
    const groups = new Map()
    for (let x of copy) {
      if (!groups.has(x.person)) groups.set(x.person, [])
      groups.get(x.person).push(x)
    }
    let result = []
    while (result.length < copy.length) for (let g of groups.values()) if (g.length) result.push(g.shift())
    changeQ(result, true)
    return say('已按演唱者順序輪唱')
  }
  if (!q) return
  if (a === 'qMore')
    return show(
      'qMore',
      song(q.id).title,
      `<label>演唱者<input id="singer" maxlength="16" value="${h(q.person)}" placeholder="填入暱稱即可輪唱"></label>${btn('assign', '儲存演唱者', 'User', 'solid', '', i)}<div class="row">${btn('top', '優先唱', 'ArrowUpToLine', '', '', i)}${btn('pass', '讓唱', 'ArrowDown', '', '', i)}</div>`,
    )
  if (a === 'assign') {
    copy[i] = { ...q, person: $('#singer').value.trim() }
    close()
  } else {
    copy.splice(i, 1)
    if (a !== 'remove') copy.splice({ up: i - 1, down: i + 1, top: 0, pass: copy.length }[a], 0, q)
    close()
  }
  changeQ(copy, true)
}
function offerVersions() {
  if (now.local) return music.localPanel()
  let m = meta(),
    list = now.v
      .map((v, k) =>
        v
          ? btn('version', now.labels[k], k === idx ? 'Check' : 'Music', k === idx ? 'selected' : '', '', k)
          : '',
      )
      .join('')
  const can = now.v[0] && now.v[1] && idx < 2
  show(
    'versions',
    '版本與調性',
    `<div><h3>${h(now.title)} · ${h(now.artist)}</h3><p>${h(now.note || now.category)}　${h(now.id)}</p></div><div class="group">${list}</div>
 <div class="row">${btn('editPair', '配對或換連結', 'Link2')} ${link(searchURL(now.artist + ' ' + now.title + ' KTV 男調 女調 伴奏'), '搜尋其他調性')}</div>
 <p>YouTube 只能換成已有的調性影片。升降 Key 與同片消人聲可在「加歌曲」選自己的本機檔案試用。</p>
 ${
   can
     ? `<div class="box"><h3>兩支影片對時</h3><p>切換會重新載入影片。聽到同一句開頭時，分別在原唱與伴唱按下同一個標記。可只標第一句，或加副歌和尾段。</p>
 <div class="spread"><span>${h(now.labels[idx])}　<b id="syncTime">${time(pos())}</b></span>${btn('syncSwitch', idx ? '切原唱' : '切伴唱', 'AudioLines')}</div>
 ${['第一句', '副歌', '尾段'].map((t, i) => `<div class="spread">${btn('mark', t, 'Pin', '', '', i)}<small>${[0, 1].map((j) => (j ? '伴 ' : '原 ') + (m.marks[i]?.[j] != null ? time(m.marks[i][j]) : '—')).join('　')}</small></div>`).join('')}
 <div class="spread">${btn('nudge', '−0.5 秒', '', '', '', '-0.5')}<small>伴唱偏移 ${Number(m.diff).toFixed(1)} 秒</small>${btn('nudge', '＋0.5 秒', '', '', '', '0.5')}</div>
 <p>伴唱較慢就加秒數。已啟用的標記會儲存在這台裝置。</p>
 ${box('未校準時先從相同秒數試切', 'approx', opts.approx)}${btn('resetMarks', '重設這首對時', 'RotateCcw')}</div>`
     : ''
 }
 <div class="row">${link(youtube(videoID()), '在 YouTube 播放此版本')}</div>`,
  )
}
function pairDialog(k) {
  if (now.local) return
  show(
    'pair',
    '補上' + (k ? '伴唱' : '原唱') + '版本',
    `<p>這首只有一個版本。貼上另一支影片就能切換，已儲存的配對只留在此裝置。</p>${link(searchURL(now.artist + ' ' + now.title + (k ? ' 官方伴唱 KTV 無人聲' : ' 官方MV')), '在 YouTube 尋找' + (k ? '伴唱' : '原唱'))}${btn('editPair', '加入連結', 'Link2', 'solid')}`,
  )
}
let editor = null
function editorModal(s = null, query = '') {
  editor = s
  const txt = query.trim(),
    vid = extractID(txt)
  const title = s?.title || (!vid ? txt : '')
  let fields = ['原唱連結', '伴唱連結', '其他原唱連結', '其他伴唱或調性連結'].map(
    (t, i) =>
      `<label>${t}<input type="text" inputmode="url" id="url${i}" placeholder="貼上 YouTube 網址" value="${h(s?.v[i] ? youtube(s.v[i]) : !i && vid ? txt : '')}" maxlength="1024"></label>`,
  )
  show(
    'add',
    s ? '編輯歌曲' : '新增歌曲',
    `<form id="songForm" class="form"><p>貼一個或兩個 YouTube 連結。已有的影片會自動找出配對。自選歌存在這台裝置。</p>
 ${fields[0]}${fields[1]}<div class="row">${btn('exchange', '互換連結', 'ArrowUpDown')}<span id="pairNote" class="hint"></span></div>
 <label>歌名<input id="songTitle" placeholder="未填時以影片編號命名" value="${h(title)}" maxlength="80"></label>
 <label>歌手<input id="artist" placeholder="可略過" value="${h(s?.artist)}" maxlength="50"></label>
 <details><summary>備選與男女調</summary><div class="form">${fields[2]}${fields[3]}<label>調性標示<input id="altLabel" maxlength="14" placeholder="例如「女調伴唱」" value="${h(s?.labels?.[3] || '')}"></label></div></details>
 <div class="group">${btn('lookup', '找伴奏', 'Search')}${btn('lookupOrig', '找原唱', 'Search')}${btn('lookupKey', '找男女調', 'Search')}</div>
 <button type="submit" class="wide solid">${s ? '儲存配對' : '加入歌庫並試唱'}</button>
 </form>${s ? (s.id.startsWith('u') ? btn('delExtra', '移除自選歌曲', 'Trash2') : state.edit[s.id] ? btn('resetEdit', '恢復內建連結', 'RotateCcw') : '') : `<hr><h3>從本機試唱</h3><p>用自己有權使用的立體聲檔案，即時切換原唱、削弱人聲與升降 Key。檔案只在此裝置播放，切歌後需重選。</p>${btn('local', '選擇音樂或影片檔案', 'FolderOpen', 'outline')}`}`,
  )
  const field = $('#songTitle'),
    artist = $('#artist'),
    note = $('#pairNote'),
    form = $('#songForm')
  let lookupTimer,
    lookupController,
    autoTitle = '',
    autoArtist = ''
  function autofill(t, a) {
    if (!field.value || field.value === autoTitle) {
      field.value = t.slice(0, 80)
      autoTitle = field.value
    }
    if (!artist.value || artist.value === autoArtist) {
      artist.value = a.slice(0, 50)
      autoArtist = artist.value
    }
  }
  function match() {
    clearTimeout(lookupTimer)
    lookupController?.abort()
    note.textContent = ''
    if (s) return
    const ids = [extractID($('#url0').value), extractID($('#url1').value)]
    const index = ids[0] ? 0 : 1,
      id = ids[index]
    if (!id) {
      autofill('', '')
      return
    }
    const existing = byVideo(id)
    if (existing) {
      note.textContent = '歌庫已有 · ' + existing.title
      autofill(existing.title, existing.artist)
      return
    }
    note.textContent = '查詢 YouTube 影片標題…'
    lookupController = new AbortController()
    const ctl = lookupController,
      signal = ctl.signal
    lookupTimer = setTimeout(async () => {
      if (!form.isConnected) return
      const expiry = setTimeout(() => ctl.abort(), 6500)
      try {
        const res = await fetch(
          'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(youtube(id)),
          { credentials: 'omit', signal },
        )
        if (!res.ok) throw Error('metadata')
        const { title: t } = await res.json()
        if (signal.aborted || !form.isConnected || !t) return
        const hits = songs
          .filter(
            (song) =>
              clean(t).includes(clean(song.title)) &&
              song.artist.split('、').some((a) => clean(t).includes(clean(a))),
          )
          .sort((a, b) => b.title.length - a.title.length)
        const found = hits[0]
        autofill(found?.title || t, found?.artist || '')
        note.textContent = '已讀取標題，請確認歌名和版本'
        if (ids[1 - index]) return
        const isBacking = index === 1 || /(?:伴唱|伴奏|去人聲|無人聲|instrumental|off vocal)/i.test(t)
        if (found || (isBacking && index === 0)) {
          const option = document.createElement('button')
          option.type = 'button'
          option.className = 'mini'
          option.textContent = found
            ? '配對〈' + found.title + '〉' + (isBacking ? '原唱' : '伴唱')
            : '這是伴奏，移到伴唱欄'
          option.onclick = () => {
            $('#url0').value = isBacking ? (found ? youtube(found.v[0]) : '') : youtube(id)
            $('#url1').value = isBacking ? youtube(id) : found ? youtube(found.v[1]) : ''
            note.textContent = found ? '已配對，請核對版本' : '已移到伴唱欄'
          }
          note.replaceChildren(option)
        }
      } catch {
        if (form.isConnected && !signal.aborted) note.textContent = '可手動填寫歌名和歌手'
      } finally {
        clearTimeout(expiry)
        if (form.isConnected && signal.aborted && signal === lookupController.signal)
          note.textContent = '可手動填寫歌名和歌手'
      }
    }, 320)
  }
  $('#url0').oninput = $('#url1').oninput = match
  match()
  $('#songForm').onsubmit = (e) => {
    e.preventDefault()
    try {
      const urls = Array.from({ length: 4 }, (_, k) => $('#url' + k).value.trim()),
        ids = urls.map(extractID)
      if (urls.some((x, k) => x && !ids[k])) throw Error('請檢查 YouTube 連結')
      clearTimeout(lookupTimer)
      lookupController?.abort()
      let existing =
        !s && ids.some(Boolean) && all().find((item) => ids.every((v) => !v || item.v.includes(v)))
      if (existing) {
        close()
        setTab('all')
        choose(existing, ids[0] && ids[1] ? undefined : existing.v.indexOf(ids[0] || ids[1]))
        say('歌庫已有這支影片，已開啟配對。要換連結請用編輯歌曲。')
        return
      }
      let n = newSong(
        $('#songTitle').value.trim() || 'YouTube ' + (ids[0] || ids[1]),
        $('#artist').value.trim(),
        ids,
        s?.id,
      )
      if (!s && song(n.id))
        n.id =
          'u' +
          Array.from(crypto.getRandomValues(new Uint8Array(6)), (v) => v.toString(16).padStart(2, '0'))
            .join('')
            .slice(0, 11)
      if (s) {
        Object.assign(n, { art: s.art, category: s.category, note: s.note, zy: s.zy })
        n.labels[2] = s.labels[2]
      }
      n.labels[3] = $('#altLabel').value.trim() || '其他伴唱'
      if (!s || s.id.startsWith('u')) {
        state.extra = [n, ...state.extra.filter((x) => x.id !== n.id)]
        store('extra')
      } else {
        state.edit[n.id] = n
        store('edit')
      }
      close()
      setTab('all')
      if (!s) choose(n)
      else {
        if (s.id === now.id) {
          const last = videoID()
          now = n
          idx = prefer(n, idx)
          if (started && last !== videoID()) load(0)
        }
        repaint()
        say('已儲存歌曲')
      }
    } catch (e) {
      say(e.message)
    }
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b || b.disabled) return
  if (b.dataset.tab) setTab(b.dataset.tab)
  if (b.dataset.go) act(b.dataset.go, b.dataset.id, b)
})
$('#q').oninput = () => {
  $('#list').scrollTop = 0
  renderList()
}
$('#q').onkeydown = (e) => {
  if (e.key === 'Enter') {
    const id = extractID(e.target.value),
      s = id ? byVideo(id) : getList()[0]
    if (s) isGuest() ? enqueue(s.id) : choose(s, id ? s.v.indexOf(id) : undefined)
    else if (id && !isGuest()) editorModal(null, e.target.value)
  }
}
document.addEventListener('input', (e) => {
  let t = e.target
  if (t.type === 'range') {
    asRange(t)
    if (t.nextElementSibling?.tagName === 'OUTPUT')
      t.nextElementSibling.textContent = t.value + (t.dataset.unit || '')
    if (['volume', 'deviceVol'].includes(t.id)) setVol(Number(t.value), false)
    if (t.id === 'delay') {
      delay = Number(t.value)
      saveSub()
      scheduleSaveSubsToDb()
    }
    if (t.id.startsWith('fx')) music.input(t)
  }
  if (t.id === 'sessionVolume') setVol(+t.value, false)
  if (t.id === 'nick') qname = t.value.trim()
})
async function openFile(file) {
  if (isGuest()) return
  if (music.busy()) return say('請先停止錄音，再更換音源。')
  const toStudio = view === 'studio' || !file
  const initialView = view
  const loadDemo = async () => {
    const response = await fetch(new URL('./assets/afterglow.mp3', import.meta.url))
    if (!response.ok) throw Error('練唱伴奏載入失敗，請重新連線。')
    return response.blob()
  }
  const [, audio] = await Promise.all([music.attach(local), file || loadDemo()])
  if (music.busy() || isGuest() || initialView !== view) return
  if (now.local) {
    local.pause()
    local.removeAttribute('src')
    local.load()
  }
  if (localURL.startsWith('blob:')) URL.revokeObjectURL(localURL)
  localURL = URL.createObjectURL(audio)
  subTag = ''
  if (!toStudio) close()
  choose(
    {
      id: 'local',
      local: true,
      demo: !file,
      title: file ? file.name.slice(0, 95) : '窗邊的光',
      artist: file ? '本機檔案' : '好唱練唱曲',
      v: [],
      labels: ['原唱', '伴唱'],
    },
    undefined,
    '',
    0,
    false,
    !toStudio,
  )
  music.volume(muted ? 0 : opts.volume / 100)
  if (toStudio) music.recordPanel()
}
document.addEventListener('change', async (e) => {
  let t = e.target,
    file = t.files?.[0]
  if (t.type === 'file' && !file) return
  try {
    if (t.id === 'defaultMode') changeMode(t.value)
    if (t.id === 'autoNext') opts.auto = t.value
    if (t.id === 'repeat') opts.repeat = t.value
    if (t.id === 'approx') opts.approx = t.checked
    if (t.id === 'autoCaption') {
      opts.cc = t.checked
      if (ready && !now.local) {
        const t0 = pos(),
          live = playing
        stopYT()
        load(t0, live)
      }
    }
    if (t.id === 'big') {
      opts.tv = t.checked
      updatePlayer()
    }
    if (t.id === 'contrast') {
      opts.contrast = t.checked
      updatePlayer()
    }
    if (t.id === 'subToggle') showSub = t.checked
    if (t.id === 'localFile') {
      t.value = ''
      await openFile(file)
    }
    if (t.id === 'captionFile') {
      if (file.size > 524288) throw Error('字幕檔請小於 512 KB')
      let lines = parseText(await file.text())
      if (!lines.length) throw Error('未找到時間碼，請使用 LRC、SRT 或 VTT')
      // 所有歌詞先用 Google 翻譯成繁體中文再引用
      try {
        const tr = await window.HaochangKaraoke?.translateTextsToZhTw(lines.map((l) => l.text))
        if (tr?.map) lines = lines.map((l) => ({ ...l, text: tr.map.get(String(l.text).trim()) || l.text }))
      } catch {}
      subs = lines
      delay = 0
      showSub = true
      subTag = sid()
      saveSub()
      captions()
      updatePlayer()
    }
    if (t.id === 'importFile') {
      if (file.size > 2097152) throw Error('備份檔過大')
      restore(await file.text())
    }
    if (t.id.startsWith('mic') || t.id.startsWith('fx')) music.change(t)
    if (t.id.startsWith('room')) room.change(t)
    saveOpts()
  } catch (err) {
    say(err.message)
  }
})
function navigate(key) {
  const root = sheet.open ? sheet : document.fullscreenElement || $('.fakefull') || document
  const list = [...root.querySelectorAll('button:not([disabled]),input,select,a')].filter(
    (x) => x.getClientRects().length,
  )
  let from = document.activeElement
  if (!list.includes(from)) return list[0]?.focus()
  const center = (el) => {
    let r = el.getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  let i = /Left|Right/.test(key) ? 0 : 1,
    dir = /Left|Up/.test(key) ? -1 : 1,
    origin = center(from)
  let scores = list
    .map((x) => {
      let a = center(x),
        d = (a[i] - origin[i]) * dir,
        off = Math.abs(a[1 - i] - origin[1 - i])
      return { x, v: d > 4 ? d + off * 3 : Infinity }
    })
    .sort((a, b) => a.v - b.v)
  if (scores[0]?.v < Infinity) scores[0].x.focus()
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('audio')) return
  let text = e.target.matches('input,textarea,select')
  if (e.key === 'Escape' && !sheet.open && $('#theater').classList.contains('fakefull')) fullscreen()
  if (opts.tv && e.key.startsWith('Arrow') && (!text || (/Up|Down/.test(e.key) && e.target.id === 'q'))) {
    e.preventDefault()
    navigate(e.key)
    return
  }
  if (text || isGuest()) return
  if (e.key.toLowerCase() === 'm') {
    music.panic()
    return
  }
  if (sheet.open || (e.key === ' ' && e.target.tagName === 'BUTTON')) return
  const a = {
    ' ': 'play',
    v: idx % 2 ? 'orig' : 'back',
    n: 'next',
    f: 'full',
    r: 'restart',
    arrowleft: 'rewind',
    arrowright: 'forward',
  }[e.key.toLowerCase()]
  if (a) {
    e.preventDefault()
    act(a)
  }
})
let lastSaved = 0, lastMuteCheck = 0
setInterval(() => {
  if (!started || isGuest() || curError) return
  const t = pos()
  // 緩衝看門狗：想播放但進度 8 秒沒前進（轉圈）時自動救援
  if (!now.local && ready && wantPlay && !document.hidden) {
    // 進度前進超過 1 秒才算真的在播；微爬（緩衝中時間慢慢跳）也算卡住
    if (t - stallLastT > 1 || t < stallLastT - 1) {
      stallLastT = t
      stallLastMove = Date.now()
      if (playing) stallRetries = 0
    } else if (stallLastMove && Date.now() - stallLastMove > 5000 && (playerState === 3 || playing)) {
      stallRetries++
      stallLastMove = Date.now()
      stallLastT = t
      try {
        if (stallRetries === 1) {
          // 先降畫質＋續播，不重載（重載會丟棄已緩衝內容、轉圈重來）
          applyQuality('small')
          ensureAudible()
          player.playVideo()
          scheduleAudible()
          say('緩衝較久，已降低畫質繼續播放…')
        } else if (stallRetries === 2) {
          // 短暫停讓緩衝追上，再以低畫質續播
          player.pauseVideo()
          say('緩衝追趕中，馬上繼續…')
          setTimeout(() => {
            if (!wantPlay || now.local || !ready) return
            applyQuality('small')
            ensureAudible()
            player.playVideo()
            scheduleAudible()
          }, 1200)
        } else if (stallRetries === 3) {
          player.loadVideoById({ videoId: videoID(), startSeconds: Math.max(0, t), suggestedQuality: 'small' })
          ensureAudible()
          scheduleAudible()
          say('重新連接 YouTube 播放…')
        } else {
          wantPlay = false
          warn('YouTube 一直緩衝播不了。請檢查網路（換 Wi-Fi／行動網路），或按重試、換版本、下一首。')
        }
      } catch {}
    }
  }
  if (playing && Date.now() - lastMuteCheck > 1000) { lastMuteCheck = Date.now(); checkMuted() }
  updateSongOverlay()
  if (playing && t > 0) lastPlay = t
  if ($('#syncTime')) $('#syncTime').textContent = time(t)
  if (playing && ab[1] != null && t >= ab[1]) seek(ab[0])
  if (playing && lead) {
    lead.at ??= t
    if (t >= lead.at + lead.seconds) {
      lead = null
      switchTo(1, false, true)
    }
  }
  if (playing && !now.local && Date.now() - lastSaved > 4000) {
    lastSaved = Date.now()
    put('where', { id: now.id, idx, t })
  }
  $('#lyrics').hidden = !(showSub && subs.length)
  if (showSub && subs.length) {
    let l = 0,
      r = subs.length,
      at = t - delay
    while (l < r) {
      let k = (l + r) >> 1
      if (subs[k].t <= at) l = k + 1
      else r = k
    }
    let line = subs[l - 1]
    $('#lyrics div').textContent = line && (!line.end || line.end > at) ? line.text : '♪'
    $('#lyrics small').textContent = subs[l]?.text || ''
  }
}, 250)
if (recent && recent.id === now.id && recent.t > 5 && opts.mode !== 'tv') {
  $('#ready').textContent = '上次唱到 ' + time(recent.t)
  const b = document.createElement('button')
  b.className = 'mini'
  b.textContent = '接續播放'
  b.onclick = () => {
    if (!started) choose(now, recent.idx, '', recent.t)
  }
  $('.eyebrow').append(b)
}
$('#brand').onclick = (e) => {
  e.preventDefault()
  setTab('all')
  window.scrollTo(0, 0)
}
window.addEventListener('resize', scrollCheck)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && playing) { ensureAudible(); checkMuted() }
})
window.addEventListener('online', () => {
  if (wantPlay && ready && !now.local && playerState === 3) try { ensureAudible(); player.playVideo() } catch {}
})
window.addEventListener('pagehide', () => {
  music.panic(true)
  room.shutdown()
})
/* 單一播放器橋接：字幕/音高/評分模組共用本播放器與同一首歌狀態，不另建播放器 */
const externalSong = (s) => {
  const found = song(s.id) || byVideo(s.videoId) || byVideo(s.backingId)
  if (found) return found
  const ext = { id: String(s.id || 'yt' + (s.videoId || s.backingId)), title: s.title || 'YouTube MV', artist: s.artist || '', cat: s.category || '自選', v: [s.videoId || '', s.backingId || ''], labels: ['官方MV', '官方伴唱'], note: s.note || '' }
  state.extra = [ext, ...state.extra.filter((x) => x.id !== ext.id)]
  store('extra')
  return ext
}
window.KTV_MAIN = {
  current: () => ({ id: now.id, title: now.title, artist: now.artist, videoId: now.v?.[0] || null, backingId: now.v?.[1] || null, version: idx % 2 === 1 ? 'back' : 'orig', note: now.note || '', started, playing }),
  queue: () => state.queue.map((q) => { const s = song(q.id); return s ? { id: s.id, title: s.title, artist: s.artist, videoId: s.v?.[0] || null, backingId: s.v?.[1] || null, version: (q.version ?? 1) % 2 === 1 ? 'back' : 'orig', note: s.note || '' } : null }).filter(Boolean),
  getTime: () => pos(),
  getDuration: () => duration(),
  isPlaying: () => playing,
  seek: (t) => seek(t),
  playPause: () => playPause(),
  next: () => next(),
  switchVersion: (v) => switchTo(v === 'back' ? 1 : 0),
  playExternal: (s) => { const ext = externalSong(s); choose(ext, s.version === 'back' ? 1 : s.version === 'orig' ? 0 : undefined); window.scrollTo({ top: 0, behavior: 'smooth' }) },
  enqueueExternal: (s) => { const ext = externalSong(s); enqueue(ext.id, false, '', s.version === 'back' ? 1 : 0) },
  removeQueue: (i) => handleQ('remove', i),
  clearQueue: () => changeQ([], true),
  shuffleQueue: () => changeQ([...state.queue].sort(() => Math.random() - 0.5)),
  landscape: () => fullscreen(true),
}

repaint()
room.init()
// 開頁若沒有已點歌曲，自動隨機墊兩首國語待唱（不自動播放目前歌曲）
if (!isGuest() && !state.queue.length) fillRandomQueue(2)
if (!location.hash.includes('join=') && !isGuest()) {
  const panel = entry.get('panel')
  if (panel === 'premium') premium()
  if (panel === 'mic') music.open()
  if (panel === 'studio') music.recordPanel()
  if (panel === 'sources') sources()
  if (panel === 'takes') music.library()
  if (panel) updateQuery('panel', '')
}

function practice() {
  const pins = state.pins[sid()] || []
  show(
    'practice',
    '練唱工具',
    `<div class="spread"><h3>${h(now.title)}</h3><b id="syncTime">${time(pos())}</b></div>
 <div class="group">${btn('rewind', '退 10 秒', 'RotateCcw')}${btn('play', '播放 / 暫停', 'Play')}${btn('forward', '進 10 秒', 'RotateCw')}</div>
 <div class="box"><h3>反覆練習</h3>
 <div class="group">${btn('a', 'A 開始 ' + (ab[0] == null ? '' : time(ab[0])))}${btn('b', 'B 結束 ' + (ab[1] == null ? '' : time(ab[1])))}${btn('clrAB', '取消循環')}</div>
 <p>在難唱的段落前後分別設定 A 和 B。換版本時自動解除。</p></div>
 ${!tv() && !now.demo && (now.local || (now.v[0] && now.v[1])) ? `<div class="box"><h3>原唱帶唱</h3><p>從現在的位置切到原唱，唱完指定秒數後切回伴唱。雙影片載入會稍停，對時後效果較好。</p><div class="group">${[5, 10, 20].map((x) => btn('lead', x + ' 秒', 'Mic', '', '', x)).join('')}</div></div>` : ''}
 ${!now.local ? `<div class="spread"><h3>段落書籤</h3>${btn('addPin', '記住位置', 'Bookmark')}</div>${pins.map((v, i) => `<div class="spread">${btn('jumpPin', time(v.t) + '  ' + v.title, 'Play', '', '', i)}${ico('delPin', 'Trash2', '移除書籤', i)}</div>`).join('')}` : ''}
 <p>桌面快捷鍵　空白鍵播放，V 切換原唱，← 退 10 秒，→ 進 10 秒，F 全螢幕，M 麥克風靜音。</p>`,
  )
}
function captions() {
  show(
    'caption',
    '字幕與歌詞',
    `<p>YouTube 優先用影片裡的動態歌詞。可在影片的 CC 按鈕切換現有字幕。</p>${box('請求開啟 YouTube 字幕（重新載入播放器生效）', 'autoCaption', opts.cc)}
 <hr><h3>匯入自己的同步字幕</h3><p>支援 LRC、SRT、VTT。只使用有權使用的字幕，顯示於影片下方。匯入後先用 Google 翻譯成繁體中文再引用；調整延後秒數後，歌詞會自動存入資料庫，下次自動引用。</p>
 ${btn('subFile', '選擇字幕檔', 'FileText', 'outline')}<input type="file" accept=".lrc,.srt,.vtt" hidden id="captionFile">
 ${subs.length ? `<div class="box">已讀取 ${subs.length} 句${box('顯示雙行字幕', 'subToggle', showSub)}${slide('延後顯示', 'delay', delay, -10, 10, 0.1, ' 秒')}${btn('subRemove', '移除字幕', 'Trash2')}</div>` : ''}`,
  )
}
let subDbTimer
function scheduleSaveSubsToDb() {
  clearTimeout(subDbTimer)
  subDbTimer = setTimeout(async () => {
    if (!subs.length || now.local || !window.HaochangKaraoke?.saveLyricsToDb) return
    const fmt = (sec) => {
      const t = Math.max(0, sec)
      return `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]`
    }
    const lrc = [
      `[ti:${now.title}]`,
      `[ar:${now.artist || ''}]`,
      `[by:好唱KTV・Google翻譯繁體中文・秒數已調整 ${delay >= 0 ? '+' : ''}${Number(delay).toFixed(1)} 秒並存入資料庫]`,
      '[offset:0]',
      ...subs.map((l) => fmt(l.t + delay) + l.text),
    ].join('\n')
    try {
      const ok = await window.HaochangKaraoke.saveLyricsToDb({
        title: now.title,
        artist: now.artist,
        language: now.lang || null,
        youtube_id: videoID() || null,
        lrc,
      })
      if (ok) say('☁️ 調整後歌詞已存入資料庫', 2600)
    } catch {}
  }, 900)
}
function saveSub() {
  if (!now.local) put('cc-' + sid(), subs.length ? { lines: subs, delay } : null)
}
function select(id, label, choices, value) {
  return `<label>${label}<select id="${id}">${Object.entries(choices)
    .map(([v, n]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${n}</option>`)
    .join('')}</select></label>`
}
function premium() {
  const item = !now.local && videoID()
  show(
    'premium',
    'YouTube Premium 登入',
    `
    <div class="box">
      <h3>在播放歌曲的瀏覽器登入</h3>
      <p>請用一般視窗開啟好唱 KTV。按下方連結，在 Google 官方頁面選擇有 YouTube Premium 的帳號。帳密只在官方頁面輸入。</p>
      <a class="studioLink" id="youtubeLogin" href="https://www.youtube.com/signin?next=%2Fpaid_memberships" target="_blank" rel="noopener">${icon('CircleUser')}登入 YouTube${icon('ExternalLink')}</a>
      <div class="spread">${link('https://www.youtube.com/paid_memberships', '確認會員資格')} ${link('https://support.google.com/youtube/answer/7437519?hl=zh-Hant', '官方排解說明')}</div>
    </div>
    <div class="box">
      <h3>登入後回到這裡</h3>
      <p>${started && item ? '重新載入目前的播放器，保留待唱和播放位置。' : '回到歌庫後按「開始歡唱」，播放器會使用瀏覽器的登入狀態。'}</p>
      ${started && item ? btn('refreshYT', '重新載入播放器', 'RefreshCw', 'wide solid') : btn('close', '回到歡唱台', 'Music', 'wide solid')}
      <p>好唱無法讀取會員狀態或關閉廣告。在 iPhone 或 iPad 上，YouTube App 與 Safari 可能登入不同帳號。若內嵌影片仍有廣告，請確認未封鎖 YouTube Cookie，或用下方連結到 YouTube 播放。</p>
      ${item ? `<a id="directYT" href="${h(youtube(item))}" target="_blank" rel="noopener">用 YouTube 開啟〈${h(now.title)}〉 ↗</a>` : ''}
    </div>
    ${btn('sources', '比較音源與錄音方式', 'AudioLines')}`,
  )
  $('#directYT')?.addEventListener('click', pauseSong)
}
function sources() {
  show(
    'sources',
    '選擇音源',
    `
  <div class="box">
    <h3>本機音樂或影片</h3>
    <p>可削弱中央人聲、升降 Key，並把伴奏和你的歌聲混錄。選擇你有權使用的 MP3、WAV、M4A 或影片。也能從系統檔案選擇器開啟個人雲端檔案。</p>
    ${btn('local', '選音樂或影片試唱', 'FolderOpen', 'solid wide')}
    ${btn('micStudio', '進錄音室', 'AudioWaveform', 'wide')}
    <p>單聲道請改用現成伴奏。立體聲消音也可能削弱置中的樂器。</p>
  </div>
  <div class="box">
    <h3>YouTube 與 YouTube Music</h3>
    <p>用歌庫的兩個影片版本切換原唱與伴唱。可開麥加效果、錄下自己的人聲。串流與離線播放的音軌無法直接消音或混錄。</p>
    <div class="group">${btn('premium', 'Premium 登入', 'CircleUser')}${btn('add', '貼影片連結', 'Plus')}</div>
    <p>使用 TCL 電視時，可試用遙控器的卡拉 OK 功能。電視音效不會送回網頁錄音。</p>
  </div>`,
  )
}
function settings() {
  show(
    'settings',
    '歡唱設定',
    `
 <div class="group">${btn('premium', 'YouTube 登入', 'CircleUser')}${btn('sources', '音源與消音', 'Music')}${btn('micStudio', '錄音室', 'AudioWaveform')}</div>
 ${select('defaultMode', '預設播放方式', { back: '伴唱優先 · 雙影片', orig: '原唱優先 · 雙影片', tv: 'TCL 電視 · 播放原唱，遙控器控制' }, opts.mode)}
 <p>TCL 模式會載入原唱影片，請用電視卡拉 OK 開關人聲。電視瀏覽器和 HDMI 是否適用取決於機型。若只有內建 App 支援，可改用雙版本。${link('https://support.google.com/youtube/answer/7437519?hl=zh-Hant', 'Premium 登入說明')}</p>
 ${slide('播放音量', 'deviceVol', opts.volume, 0, 100)}
 ${select('autoNext', '播完一首後', { next: '接續待唱，空了隨機抓兩首國語歌', wait: '等 5 秒再接播待唱', manual: '手動切歌', shuffle: '唱完待唱後隨機抓兩首國語歌' }, opts.auto)}
 ${select('repeat', '循環播放', { off: '不循環', one: '單曲循環', queue: '待唱清單循環' }, opts.repeat)}
 ${box('電視大字與遙控器方向鍵', 'big', opts.tv)}
 ${box('高對比', 'contrast', opts.contrast)}
 <hr><label>目前演唱者<input id="nick" placeholder="選填暱稱，點歌時記在待唱清單" maxlength="16" value="${h(qname)}"></label>
 <div class="group">${btn('export', '匯出歌單', 'Download')}${btn('import', '匯入歌單', 'Upload')}<input type="file" id="importFile" accept=".json" hidden></div>
 <p>匯出收藏、待唱、對時及自訂歌曲。資料存在本機瀏覽器。匯入後合併歌曲和收藏，匯入的待唱附加到目前清單。</p>
 ${btn('help', '操作說明', 'CircleHelp')}<p>好唱 KTV · 個人練唱使用。${link('NOTICE.txt', '開源授權')}　${link('https://www.youtube.com/t/terms', 'YouTube 條款')}　${link('https://policies.google.com/privacy?hl=zh-TW', 'Google 隱私權')}</p>`,
  )
}
function backup() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          version: 1,
          extra: state.extra,
          edit: state.edit,
          fav: state.fav,
          queue: state.queue,
          sync: state.sync,
          pins: state.pins,
        }),
      ],
      { type: 'application/json' },
    ),
  )
  a.download = '好唱KTV-歌單.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}
function restore(input) {
  const data = JSON.parse(input)
  if (data.version !== 1 || ![data.extra, data.fav, data.queue].every(Array.isArray))
    throw Error('請選好唱 KTV 匯出的備份')
  const extra = data.extra
    .slice(0, 500)
    .map((x) => newSong(x.title, x.artist, x.v, /^u[\w-]{11}$/.test(x.id) ? x.id : null))
  let edit = {}
  for (const s of songs) {
    const obj = data.edit?.[s.id]
    if (obj)
      edit[s.id] = {
        ...s,
        ...newSong(obj.title, obj.artist, obj.v, s.id),
        art: s.art,
        category: s.category,
      }
  }
  state.extra = [...new Map([...state.extra, ...extra].map((x) => [x.id, x])).values()]
  Object.assign(state.edit, edit)
  state.fav = [
    ...new Set([
      ...state.fav,
      ...data.fav.filter((x) => typeof x === 'string' && all().some((s) => s.id === x)),
    ]),
  ]
  state.queue.push(
    ...data.queue
      .filter((x) => all().some((s) => s.id === x?.id))
      .slice(0, 200 - state.queue.length)
      .map((x) => ({ id: x.id, person: String(x.person || '').slice(0, 16) })),
  )
  for (const [k, x] of Object.entries(data.sync || {}))
    if (/^[\w-]{9,64}$/.test(k) && k !== '__proto__' && Array.isArray(x?.marks))
      state.sync[k] = {
        diff: clamp(x.diff, -120, 120),
        marks: x.marks
          .slice(0, 3)
          .map((p) => [0, 1].map((i) => (p?.[i] == null ? null : clamp(p[i], 0, 86400)))),
      }
  for (const [k, x] of Object.entries(data.pins || {}))
    if (/^[\w-]{11}$/.test(k) && Array.isArray(x))
      state.pins[k] = x
        .slice(0, 50)
        .map((p) => ({ t: clamp(p?.t, 0, 86400), title: String(p?.title || '').slice(0, 30) }))
  store('extra', 'edit', 'fav', 'queue', 'sync', 'pins')
  repaint()
  close()
  say('歌單已匯入')
}
const REACTIONS = {
  like: { icon: '👍', label: '點讚', bits: ['👍', '❤️', '✨'] },
  fireworks: { icon: '🎆', label: '煙火', bits: ['🎆', '✨', '⭐', '💫'] },
  confetti: { icon: '🎉', label: '彩帶', bits: ['🎉', '🎊', '✨', '🎈'] },
  clap: { icon: '👏', label: '拍手', bits: ['👏', '👏', '✨'] },
}
let reactionCount = 0
function showReaction(kind, person = '') {
  const r = REACTIONS[kind]
  if (!r || reactionCount >= 5) return
  reactionCount++
  const host = document.fullscreenElement || $('#stage') || document.body
  const layer = document.createElement('div')
  layer.className = 'ktv-reaction'
  layer.setAttribute('aria-live', 'polite')
  layer.setAttribute('aria-label', (person ? person + ' ' : '') + r.label)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const n = reduced ? 1 : kind === 'fireworks' || kind === 'confetti' ? 9 : 6
  for (let i = 0; i < n; i++) {
    const bit = document.createElement('span')
    bit.textContent = r.bits[i % r.bits.length]
    bit.style.left = 8 + Math.random() * 84 + '%'
    bit.style.bottom = 6 + Math.random() * 18 + '%'
    bit.style.fontSize = 20 + Math.random() * 18 + 'px'
    bit.style.animationDelay = Math.random() * 0.25 + 's'
    bit.style.setProperty('--dx', (Math.random() * 90 - 45).toFixed(0) + 'px')
    bit.style.setProperty('--rot', (Math.random() * 70 - 35).toFixed(0) + 'deg')
    layer.append(bit)
  }
  if (person) {
    const tag = document.createElement('small')
    tag.textContent = r.icon + ' ' + String(person).slice(0, 16)
    layer.append(tag)
  }
  host.append(layer)
  setTimeout(() => { layer.remove(); reactionCount = Math.max(0, reactionCount - 1) }, reduced ? 1200 : 2100)
}
window.KTV_REACTION = showReaction
function roomState() {
  return {
    id: now.local ? '' : now.id,
    title: now.local ? '本機歌曲' : now.title,
    artist: now.local ? '' : now.artist,
    playing,
    idx,
    queue: state.queue.map((q) => ({ ...q, title: song(q.id)?.title })),
    volume: opts.volume,
    mode: tv() ? 'tv' : 'duo',
  }
}
function renderRoom() {
  const panel = $('#roomStatus'),
    guest = isGuest(),
    s = room.state()
  panel.hidden = !room.on()
  document.body.classList.toggle('remote', guest)
  if (guest && s) {
    state.queue = s.queue || []
    panel.innerHTML = `<div id="remotePanel"><div class="spread"><b>${h(s.title)} · ${h(s.artist)}</b>${btn('room', '包廂', 'Users')}</div><small>${h(s.mode === 'tv' ? '電視原唱模式' : s.idx % 2 ? '伴唱' : '原唱')} · ${s.playing ? '播放中' : '準備中'}</small>
 <div class="group">${['play', 'next', 'orig', 'back', 'restart'].map((cmd, i) => btn('remote', [s.playing ? '暫停' : '播放', '切歌', '原唱', '伴唱', '重唱'][i], '', 'soft', '', cmd)).join('')}</div>
 <div class="group reactionGroup" aria-label="送小動畫">${btn('remote', '👍 點讚', '', 'mini', '', 'like')}${btn('remote', '🎆 煙火', '', 'mini', '', 'fireworks')}${btn('remote', '🎉 彩帶', '', 'mini', '', 'confetti')}${btn('remote', '👏 拍手', '', 'mini', '', 'clap')}</div>
 <div class="group">${btn('roomMic', room.mic() ? '🔇 關閉麥克風' : '🎤 開麥合唱', '', room.mic() ? 'solid' : 'outline')}${btn('remote', '音量 −', '', 'mini', '', 'vol-')}${btn('remote', '音量 ＋', '', 'mini', '', 'vol+')}${btn('remote', 'Echo −', '', 'mini', '', 'echo-')}${btn('remote', 'Echo ＋', '', 'mini', '', 'echo+')}</div>
 <small>${room.mic() ? '🎤 合唱中：你的歌聲在房主裝置播放，建議戴耳機。' : s.micAllow === false ? '房主目前未開放來賓麥克風。' : '可開自己的麥克風合唱，建議戴耳機避免回授。'}</small></div>`
  } else if (room.on())
    panel.innerHTML = `<span>${h(room.status())}</span>${btn('room', '包廂設定', 'QrCode')}`
  renderList()
}
function remoteAction(a, v, person) {
  if (a === 'read') return roomState()
  if (a === 'guest') {
    ++req
    clearTimeout(endTimer)
    stopYT()
    music.panic(true)
    local.pause()
    playing = false
    started = false
    tab = 'all'
    $('#mobilePlay').hidden = true
    return
  }
  if (a === 'queue' && inCatalogue(v)) return enqueue(v, false, person)
  if (a === 'cheer') return showReaction('clap', person)
  if (a === 'reaction') return showReaction(v, person)
  if (a === 'mic-on') return say('🎤 ' + person + ' 已開麥合唱')
  if (a === 'mic-off') return say(person + ' 已關閉麥克風')
  if (a === 'vol+' || a === 'vol-') return setVol(opts.volume + (a === 'vol+' ? 5 : -5), false)
  if (a === 'echo+' || a === 'echo-') return music.adjust(a === 'echo+' ? 2 : -2)
  if (['next', 'play', 'orig', 'back', 'restart'].includes(a) && !(tv() && a === 'back')) act(a)
}
function changeMode(mode) {
  opts.mode = mode
  saveOpts()
  if (!now.local && mode === 'tv' && now.v[0] && idx !== 0) {
    if (started) switchTo(0, false)
    else idx = 0
  }
  if (!started && !now.local) idx = prefer(now)
  updatePlayer()
}
async function fullscreen(landscape = false) {
  let t = $('#theater')
  if (document.fullscreenElement) {
    try { screen.orientation?.unlock?.() } catch {}
    await document.exitFullscreen()
    return
  }
  if (t.classList.contains('fakefull')) {
    t.classList.remove('fakefull', 'landscapeFake')
    try { screen.orientation?.unlock?.() } catch {}
    return
  }
  try {
    await t.requestFullscreen()
  } catch {
    t.classList.add('fakefull')
    if (landscape) t.classList.add('landscapeFake')
  }
  if (landscape) {
    try { await screen.orientation?.lock?.('landscape') } catch { say('請將手機打橫，即可橫屏歡唱') }
  }
}
function searchVoice() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Rec) return say('此裝置未提供語音辨識，可用鍵盤語音輸入')
  const r = new Rec()
  r.lang = 'zh-TW'
  r.onresult = (e) => {
    $('#q').value = e.results[0][0].transcript
    renderList()
  }
  r.onerror = () => say('未辨識到歌名，可改用文字搜尋')
  r.onend = () => $('#voice').classList.remove('onHeart')
  r.start()
  $('#voice').classList.add('onHeart')
  say('請說歌名或歌手')
}

function act(a, id = '', target) {
  const s = song(id)
  if (isGuest() && (a.startsWith('mic') || ['sources', 'premium', 'local', 'refreshYT'].includes(a))) return
  if (
    isGuest() &&
    [
      'play',
      'playSong',
      'next',
      'previous',
      'back',
      'orig',
      'restart',
      'mix',
      'versions',
      'more',
      'add',
      'random',
      'clearQ',
      'tv',
    ].includes(a)
  )
    return
  switch (a) {
    case 'close':
    case 'stayTV':
      close()
      break
    case 'premium':
      premium()
      break
    case 'refreshYT': {
      if (music.busy()) return say('請先停止錄音。')
      const t = pos(),
        wasPlaying = playing
      close()
      if (!now.local && started) {
        stopYT()
        load(t, wasPlaying)
      }
      break
    }
    case 'sources':
      sources()
      break
    case 'settings':
      if (isGuest()) room.open()
      else settings()
      break
    case 'help':
      show(
        'help',
        '如何歡唱',
        `<h3>選一首歌開始</h3><p>按歌名立即播放。按 ＋ 加入待唱，按 ⋯ 插播或編輯。搜尋可用歌號、歌名、歌手、注音首字或「三字」的數字寫法「3字」。</p>
 <h3>原唱與伴唱</h3><p>YouTube 使用兩支影片，可能會短暫載入。兩版前奏不同時，開「版本與調性」分別標記同一句，再試切。TCL 模式在設定裡開啟，切歌聲請用遙控器。若本機音檔的歌聲置中，可用立體聲消音。</p>
 <h3>開麥與錄音</h3><p>戴上有線耳機，按「開麥唱歌」選「戴耳機開唱」，允許麥克風。想錄伴奏請從「錄音室」選本機音樂。串流模式只錄你加了效果的歌聲。「我的錄音」可回放或下載。</p>
 <h3>鍵盤操作</h3><p>空白鍵播放或暫停，V 切原唱與伴唱，N 下一首，R 重唱，F 全螢幕，M 緊急關麥。電視模式下用方向鍵移動焦點。</p>`,
      )
      break
    case 'add':
      editorModal(null, $('#q').value)
      break
    case 'editPair':
      editorModal(now)
      break
    case 'edit':
      editorModal(s)
      break
    case 'exchange': {
      let x = $('#url0'),
        y = $('#url1')
      ;[x.value, y.value] = [y.value, x.value]
      x.oninput()
      break
    }
    case 'lookup':
    case 'lookupKey':
    case 'lookupOrig': {
      let q = [
        $('#songTitle').value,
        $('#artist').value,
        a === 'lookup' ? 'KTV 伴奏' : a === 'lookupKey' ? '伴奏 男調 女調' : '原唱 MV',
      ].join(' ')
      window.open(searchURL(q), '_blank', 'noopener')
      break
    }
    case 'resetEdit':
      delete state.edit[editor.id]
      store('edit')
      if (editor.id === now.id) {
        now = song(editor.id)
        idx = prefer(now)
        if (started) load()
      }
      close()
      repaint()
      break
    case 'delExtra':
      show('confirm', '確定移除這首自選歌曲？', btn('delYes', '移除', 'Trash2', 'solid'))
      break
    case 'delYes': {
      for (let k of ['fav', 'history', 'queue', 'extra'])
        state[k] = state[k].filter((x) => (x.id || x) !== editor.id)
      store('fav', 'history', 'queue', 'extra')
      close()
      repaint()
      break
    }
    case 'warmup':
      openFile(null).catch((e) => say(e.message, 5500))
      break
    case 'local':
      if (music.busy()) return say('請先停止錄音，再更換音源。')
      $('#localFile').click()
      break
    case 'voice':
      searchVoice()
      break
    case 'play':
      playPause()
      break
    case 'playSong':
      close()
      choose(s)
      break
    case 'retry':
      stopYT()
      load(lastPlay)
      break
    case 'previous':
      if (historyStack.length) {
        const [p, i, n] = historyStack.pop()
        choose(p, i, n, 0, true)
      } else if (state.history[1]) choose(song(state.history[1]))
      else seek(0)
      break
    case 'restart':
      if (!started || !playing) load(0)
      else seek(0)
      break
    case 'next':
      next()
      break
    case 'random': {
      const pool = mandarinRandomPool()
      if (!pool.length) say('目前沒有可隨機點播的國語歌')
      else enqueue(pool[Math.floor(Math.random() * pool.length)].id, false, '🎲 隨機')
      break
    }
    case 'fav':
      toggleHeart(now.id)
      break
    case 'heart':
      toggleHeart(id)
      break
    case 'searchAll':
      tab = 'all'
      cat = '全部'
      catArtist = '全部歌手'
      setFresh(false)
      $('#list').scrollTop = 0
      renderList()
      break
    case 'fresh':
      if (cat === '自選') cat = '全部'
      setFresh(!freshOnly)
      $('#list').scrollTop = 0
      renderList()
      $('[data-go="fresh"]').focus({ preventScroll: true })
      break
    case 'verFilter':
      verFilter = id; $('#list').scrollTop=0; renderList(); break
    case 'cat':
      if (id === '自選' || id === '全部') setFresh(false)
      cat = id
      $('#list').scrollTop = 0
      renderList()
      break
    case 'catMode':
      catMode = id === 'artist' ? 'artist' : 'lang'
      $('#list').scrollTop = 0
      renderList()
      break
    case 'catArtist':
      catArtist = id
      $('#list').scrollTop = 0
      renderList()
      break
    case 'openQ':
      setTab('queue')
      break
    case 'browse':
      setTab('all')
      break
    case 'queue':
      enqueue(id)
      break
    case 'playQ':
      playQ(+id)
      break
    case 'up':
    case 'down':
    case 'qMore':
    case 'remove':
    case 'assign':
    case 'pass':
    case 'top':
    case 'clearQ':
    case 'confirmClear':
    case 'undo':
    case 'rotate':
      handleQ(a, +id)
      break
    case 'more':
      if (s)
        show(
          'more',
          s.title,
          `<p>${h(s.artist)}　${h(s.id)}　${h(s.note)}</p><div class="group">${s.v[0] ? btn('singA', '🎬 官方MV版', 'MicVocal', '', '', id) : ''}${s.v[1] ? btn('singB', '🎤 官方伴唱版', 'AudioLines', '', '', id) : ''}${s.v[0] ? btn('queueMV', '點歌・MV版', 'ListPlus', '', '', id) : ''}${s.v[1] ? btn('queueBack', '點歌・伴唱版', 'ListPlus', '', '', id) : ''}${btn('first', '插播', 'ArrowUpToLine', '', '', id)}</div><label>演唱者<input id="oneName" maxlength="16" value="${h(qname)}" placeholder="暱稱（可略過）"></label>${btn('named', '加入待唱', 'ListPlus', 'solid', '', id)}${btn('edit', '版本、調性與連結', 'Pencil', '', '', id)}`,
        )
      break
    case 'queueMV': enqueue(id,false,qname,0); close(); break
    case 'queueBack': enqueue(id,false,qname,1); close(); break
    case 'named':
      enqueue(id, false, $('#oneName').value.trim())
      close()
      break
    case 'first':
      enqueue(id, true)
      close()
      break
    case 'singA':
    case 'singB':
      close()
      if (a === 'singB' && tv()) changeMode('back')
      choose(s, +(a === 'singB'))
      break
    case 'sort':
      show(
        'sort',
        '排序方式',
        ['預設排序', '依歌名', '依歌手', '常唱優先']
          .map((x, i) => {
            let name = ['default', 'title', 'artist', 'count'][i]
            return btn('doSort', x, '', opts.sort === name ? 'selected' : '', '', name)
          })
          .join(''),
      )
      break
    case 'doSort':
      opts.sort = id
      saveOpts()
      close()
      renderList()
      break
    case 'clearHistory':
      state.history = []
      store('history')
      renderList()
      break
    case 'full':
      fullscreen()
      break
    case 'landscape':
      fullscreen(true)
      break
    case 'mute':
      if (playerMuted && !muted) {
        ensureAudible(true)
        say('聲音已開啟。')
      } else setVol(opts.volume || 80, opts.volume ? !muted : false)
      break
    case 'soundOn':
      // 舞台大按鈕：這一點就是使用者手勢，強制取消靜音並續播
      markGesture()
      muted = false
      ensureAudible(true)
      if (now.local) { music.resume(); local.play().catch(() => {}) }
      else if (ready && player) { wantPlay = true; try { player.playVideo() } catch {} scheduleAudible() }
      showSoundGate(false)
      say('聲音已開啟。')
      break
    case 'tv':
      opts.tv = !opts.tv
      saveOpts()
      updatePlayer()
      if (opts.tv)
        show(
          'tv',
          '電視模式已開啟',
          `<p>方向鍵選擇，確認鍵操作。按播放器右下角可切全螢幕。</p><div class="box"><h3>使用 TCL 卡拉 OK</h3><p>選擇原唱影片，使用電視遙控器切換人聲。同一支影片會持續播放。若網頁或 HDMI 沒有這項電視音效，選雙版本。</p></div>${btn('doTV', '使用 TCL 遙控器模式', 'Tv', 'solid')}${btn('goDuo', '使用網頁雙版本', 'AudioLines', 'outline')}`,
        )
      else {
        if (tv()) changeMode('back')
        say('已切回一般版面')
      }
      break
    case 'doTV':
      close()
      changeMode('tv')
      break
    case 'tvOff':
    case 'goDuo':
      close()
      changeMode('back')
      if (a === 'goDuo' && started && idx !== 1) switchTo(1)
      break
    case 'orig':
      switchTo(0)
      break
    case 'back':
      switchTo(1)
      break
    case 'versions':
      offerVersions()
      break
    case 'version':
      close()
      if (tv() && +id !== 0) changeMode('back')
      switchTo(+id)
      break
    case 'syncSwitch':
      if (tv()) changeMode('back')
      switchTo(1 - idx, false)
      offerVersions()
      break
    case 'mark': {
      if (!started || !ready) return say('請先開始播放，在聽到這一句時標記')
      let m = meta()
      while (m.marks.length <= +id) m.marks.push([null, null])
      const point = pos()
      if (
        m.marks.some((p, k) => p[idx] != null && k !== +id && (k > +id ? p[idx] <= point : p[idx] >= point))
      )
        return say('標記時間需依照第一句、副歌、尾段排序')
      m.marks[+id][idx] = point
      saveSync(m)
      offerVersions()
      updatePlayer()
      break
    }
    case 'nudge': {
      let m = meta()
      m.diff = clamp(m.diff + Number(id), -120, 120)
      saveSync(m)
      if (started && idx === 1) seek(pos() + Number(id))
      offerVersions()
      break
    }
    case 'resetMarks':
      delete state.sync[dataKey()]
      store('sync')
      offerVersions()
      updatePlayer()
      break
    case 'practice':
      practice()
      break
    case 'rewind':
      seek(pos() - 10)
      break
    case 'forward':
      seek(pos() + 10)
      break
    case 'a':
      ab = [pos(), null]
      practice()
      updatePlayer()
      break
    case 'b':
      if (ab[0] == null || pos() - ab[0] < 1) return say('請先標 A 點，再等至少一秒')
      ab[1] = pos()
      seek(ab[0])
      practice()
      updatePlayer()
      break
    case 'clrAB':
      ab = [null, null]
      practice()
      updatePlayer()
      break
    case 'lead':
      close()
      if (idx !== 0 || !started) switchTo(0, false, true)
      else if (!playing) playPause()
      lead = { seconds: +id, at: null }
      updatePlayer()
      break
    case 'cancelLead':
      lead = null
      updatePlayer()
      break
    case 'addPin': {
      let arr = (state.pins[sid()] ??= [])
      arr.push({ t: pos(), title: '練唱 ' + (arr.length + 1) })
      store('pins')
      practice()
      break
    }
    case 'jumpPin':
      seek(state.pins[sid()][+id].t)
      close()
      break
    case 'delPin':
      state.pins[sid()].splice(+id, 1)
      store('pins')
      practice()
      break
    case 'caption':
      captions()
      break
    case 'subFile':
      $('#captionFile').click()
      break
    case 'subRemove':
      subs = []
      saveSub()
      $('#lyrics').hidden = true
      captions()
      updatePlayer()
      break
    case 'toTop':
      window.scrollTo({ top: 0, behavior: 'smooth' })
      break
    case 'export':
      backup()
      break
    case 'import':
      $('#importFile').click()
      break
    case 'room':
      room.open()
      break
    case 'remote':
      if (REACTIONS[id]) {
        showReaction(id, '你')
        room.send('reaction', id)
      } else room.send(id)
      break
    case 'mix':
      music.open()
      break
    case 'panic':
      music.panic()
      break
    default:
      if (a.startsWith('mic') || a.startsWith('fx')) music.act(a, id)
      else if (a.startsWith('room')) room.act(a, id)
  }
}
