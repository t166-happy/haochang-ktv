// Only locally processed microphone / file nodes can enter this recorder.
import { time } from './core.js'

let database
async function access(mode, operation) {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const open = indexedDB.open('haochang-recordings', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('takes', { keyPath: 'id' })
      open.onerror = () => reject(open.error)
      open.onblocked = () => reject(new Error('錄音儲存區暫時無法開啟'))
      open.onsuccess = () => {
        const db = open.result
        db.onversionchange = () => {
          db.close()
          database = null
        }
        resolve(db)
      }
    }).catch((error) => {
      database = null
      throw error
    })
  }
  const db = await database
  return new Promise((resolve, reject) => {
    const tx = db.transaction('takes', mode)
    const request = operation(tx.objectStore('takes'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}

function recorderFor(stream) {
  const types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
  if (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    types.unshift(types.splice(1, 1)[0])
  }
  for (const mimeType of types) {
    if (!MediaRecorder.isTypeSupported?.(mimeType)) continue
    try {
      return new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 192000 })
    } catch {}
  }
  return new MediaRecorder(stream)
}

// A private bus per take keeps the monitor volume independent of the recording.
export function capture({ ctx, voice, backing, offset, limiter, complete }) {
  const dest = ctx.createMediaStreamDestination()
  const safe = limiter()
  const backingDelay = ctx.createDelay(1)
  backingDelay.delayTime.value = offset / 1000
  let recorder
  const chunks = []
  let started, problem
  let cleaned = false
  function cleanup() {
    if (cleaned) return
    cleaned = true
    try {
      voice.disconnect(safe)
    } catch {}
    try {
      backing?.disconnect(backingDelay)
    } catch {}
    backingDelay.disconnect()
    safe.disconnect()
    dest.stream.getTracks().forEach((t) => t.stop())
  }
  try {
    voice.connect(safe)
    if (backing) backing.connect(backingDelay).connect(safe)
    safe.connect(dest)
    recorder = recorderFor(dest.stream)
    recorder.ondataavailable = (e) => {
      if (e.data?.size) chunks.push(e.data)
    }
    recorder.onerror = (e) => {
      problem = e.error || Error('錄音中斷')
    }
    recorder.onstop = () => {
      cleanup()
      const elapsed = Math.max(0.01, ctx.currentTime - started)
      const blob = new Blob(chunks, { type: chunks[0]?.type || recorder.mimeType || 'audio/webm' })
      complete({ blob, elapsed, problem })
    }
    recorder.start(1000)
    started = ctx.currentTime
  } catch (error) {
    cleanup()
    throw error
  }
  return {
    seconds: () => Math.max(0, ctx.currentTime - started),
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop()
    },
  }
}

export function recordings({ $, h, btn, icon, show, say, view, beforePlay }) {
  const temporary = new Map()
  let currentURL = '',
    selected,
    request = 0
  const releases = () => {
    ++request
    $('#takePlayer')?.pause()
    if (currentURL) URL.revokeObjectURL(currentURL)
    currentURL = ''
  }
  $('#sheet').addEventListener('close', () => {
    if (!$('#sheet').open) releases()
  })
  const extension = (t) => (t.includes('mp4') ? 'm4a' : t.includes('ogg') ? 'ogg' : 'webm')
  const filename = (item) => {
    const stem = item.title.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 44) || '試唱'
    const date = new Date(item.created)
    const stamp = [
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    ]
      .map((n) => String(n).padStart(2, '0'))
      .join('')
    return `好唱_${stem}_${item.kind}_${stamp}.${extension(item.blob.type)}`
  }
  async function save(item) {
    try {
      await access('readwrite', (s) => s.put(item))
      return true
    } catch {
      temporary.set(item.id, item)
      return false
    }
  }
  async function open(id) {
    releases()
    const n = request
    show('takes', '我的錄音', '<p>正在讀取此瀏覽器的錄音…</p>')
    let items = [],
      unavailable = false
    try {
      items = await access('readonly', (s) => s.getAll())
    } catch {
      unavailable = true
    }
    if (n !== request || view() !== 'takes') return
    items = [...temporary.values(), ...items].sort((a, b) => b.created - a.created)
    selected = items.find((x) => x.id === id) || items[0]
    if (!selected) {
      show(
        'takes',
        '我的錄音',
        `<div class="box takeEmpty">${icon('AudioWaveform')}<h3>還沒有錄音</h3><p>錄一段加上 Echo 的歌聲，或選擇自己的伴奏錄完整首歌。</p>${btn('micStudio', '進錄音室', 'Mic', 'wide solid')}</div>${unavailable ? '<p class="warn">這個瀏覽器無法存取錄音，請在錄完後立即下載。</p>' : ''}`,
      )
      return
    }
    currentURL = URL.createObjectURL(selected.blob)
    const detail = (it) =>
      [
        it.kind,
        time(Math.max(1, Math.round(it.elapsed))),
        new Date(it.created).toLocaleString('zh-TW', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      ].join(' · ')
    show(
      'takes',
      '我的錄音',
      `
      <div class="box takeCard">
       <span class="studioEyebrow">${h(detail(selected))}</span>
       <h3>${h(selected.title)}</h3>
       <audio id="takePlayer" controls playsinline preload="metadata" src="${currentURL}"></audio>
       <div class="group">
        <a class="studioLink" id="downloadTake" download="${h(filename(selected))}" href="${currentURL}">${icon('Download')}下載音檔</a>
        ${btn('micDelete', '刪除', 'Trash2', '', '', selected.id)}
       </div>
       ${temporary.has(selected.id) ? '<p class="warn">無法寫入儲存區，這份錄音只在分頁中暫存。請在離開前下載。</p>' : '<p>保存在這個瀏覽器。清除網站資料會刪除錄音，請下載想保留的作品。</p>'}
       ${selected.problem ? '<p class="warn">錄音曾中斷，請確認檔案是否完整。</p>' : ''}
      </div>
      <div class="spread"><h3>作品 · ${items.length}</h3>${btn('micStudio', '再錄一首', 'Mic')}</div>
      <div class="takeList">${items.map((it) => `<button data-go="micSelect" data-id="${h(it.id)}" class="${it.id === selected.id ? 'selected' : ''}">${icon('AudioWaveform')}<span><strong>${h(it.title)}</strong><small>${h(detail(it))}</small></span>${icon('ChevronRight')}</button>`).join('')}</div>`,
    )
    const shareFile = new File([selected.blob], filename(selected), {
      type: selected.blob.type.split(';')[0],
    })
    if (navigator.canShare?.({ files: [shareFile] })) {
      const saveButton = document.createElement('button')
      saveButton.innerHTML = icon('Share2') + '分享或儲存'
      saveButton.onclick = async () => {
        try {
          await navigator.share({ files: [shareFile] })
        } catch (e) {
          if (e.name !== 'AbortError') say('此裝置無法直接分享，請先下載。')
        }
      }
      $('#downloadTake').after(saveButton)
    }
    const player = $('#takePlayer')
    player.onplay = beforePlay
    player.onerror = () => say('此裝置無法回放這個格式，請先下載音檔。')
    // A live WebM stream can report an unknown duration until the first seek.
    player.onloadedmetadata = () => {
      if (player.duration !== Infinity || !player.paused || !player.seekable.length) return
      player.addEventListener(
        'seeked',
        () => {
          if (player.paused) player.currentTime = 0
        },
        { once: true },
      )
      try {
        player.currentTime = selected.elapsed + 1
      } catch {}
    }
  }
  async function remove(id) {
    if (!selected || selected.id !== id || !confirm('確定刪除這份錄音？刪除後無法復原。')) return
    if (!temporary.delete(id)) {
      try {
        await access('readwrite', (s) => s.delete(id))
      } catch {
        say('刪除失敗，請再試一次。')
        return
      }
    }
    if (view() === 'takes') open()
  }
  return { open, save, remove, releases }
}
