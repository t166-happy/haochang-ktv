export function extractID(input) {
  const s = String(input || '').trim()
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s.includes('://') ? s : 'https://' + s)
    if (!['http:', 'https:'].includes(u.protocol)) return ''
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
    const [path, part] = u.pathname.slice(1).split('/')
    const id =
      host === 'youtu.be'
        ? path
        : ['youtube.com', 'youtube-nocookie.com'].includes(host)
          ? path === 'watch'
            ? u.searchParams.get('v')
            : ['embed', 'live', 'shorts', 'v'].includes(path)
              ? part
              : ''
          : ''
    return /^[\w-]{11}$/.test(id || '') ? id : ''
  } catch {
    return ''
  }
}
export const clean = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/台/g, '臺')
    .replace(/[^\p{L}\p{N}]/gu, '')
export const h = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (t) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[t],
  )
export const clamp = (v, min, max) => Math.min(max, Math.max(min, Number(v) || 0))
export const time = (v) => {
  v = Math.max(0, Math.floor(v || 0))
  return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0')
}
export const idValid = (x) => /^[\w-]{11}$/.test(x || '')
export const youtube = (id) => 'https://www.youtube.com/watch?v=' + id
export function align(t, marks, from, to, delta = 0) {
  let pts = (marks || [])
    .filter((p) => Number.isFinite(p[from]) && Number.isFinite(p[to]))
    .sort((a, b) => a[from] - b[from])
  let i = pts.findIndex((p) => p[from] >= t),
    a = i < 0 ? pts.at(-1) : pts[Math.max(0, i - 1)],
    b = pts[i]
  let pos = t
  if (a && b && a !== b && b[from] > a[from] && b[to] > a[to])
    pos = a[to] + ((t - a[from]) * (b[to] - a[to])) / (b[from] - a[from])
  else if (a) pos = t + a[to] - a[from]
  return Math.max(0, pos + delta)
}
export function parseText(source) {
  let str = source
      .replace(/\r/g, '')
      .replace(/^\uFEFF/, '')
      .trim(),
    out = []
  function stamp(s) {
    let n = s.replace(',', '.').split(':').map(Number)
    return n.reduce((a, b) => a * 60 + b, 0)
  }
  const offset = Number(str.match(/\[offset:([+-]?\d+)/i)?.[1] || 0) * 0.001
  if (str.includes('-->')) {
    for (let seg of str.split(/\n\s*\n/)) {
      let m = seg.match(/([\d:,\.]+)\s*-->\s*([\d:,\.]+)[^\n]*\n([\s\S]+)/)
      if (m) out.push({ t: stamp(m[1]), end: stamp(m[2]), text: m[3].replace(/<[^>]*>/g, '').trim() })
    }
  } else {
    for (const line of str.split('\n')) {
      let tags = Array.from(line.matchAll(/\[(\d{1,3}:\d\d(?:\.\d+)?)\]/g))
      for (const tag of tags)
        out.push({
          t: stamp(tag[1]) + offset,
          text: line
            .slice(tags.at(-1).index + tags.at(-1)[0].length)
            .replace(/<\d+:[\d.]+>/g, '')
            .trim(),
        })
    }
  }
  return out.filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t)
}
export function newSong(title, artist, pair, id) {
  const v = Array.from({ length: 4 }, (_, i) => (idValid(pair?.[i]) ? pair[i] : ''))
  if (!v[0] && !v[1]) throw Error('請至少填入一個有效的 YouTube 網址')
  if (v[0] === v[1]) throw Error('原唱和伴唱需要不同的影片')
  return {
    id: id || 'u' + (v[0] || v[1]),
    title: String(title || '自選歌曲')
      .trim()
      .slice(0, 80),
    artist: String(artist || '自選影片')
      .trim()
      .slice(0, 50),
    v,
    category: '自選歌曲',
    art: 9,
    labels: ['原唱', '伴唱', '原唱備選', '伴唱備選'],
  }
}
export function loadKey(name, fallback) {
  try {
    return JSON.parse(localStorage.getItem('haochang.1.' + name)) ?? fallback
  } catch {
    return fallback
  }
}
export function saveKey(name, data) {
  try {
    localStorage.setItem('haochang.1.' + name, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
