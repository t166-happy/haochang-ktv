// 好唱 KTV — 字幕伴唱（karaoke.js）：主畫面播放/字幕/音高評分＋曲庫點歌分頁
// MV 單影片（YouTube IFrame 官方嵌入）＋ LRC 逐字導唱 ＋ 本機音檔去人聲
// ＋ 麥克風即時音高/節拍/評分 ＋ 擴充曲庫點歌 ＋ 包廂（電視投影/手機點歌）
// 自包含模組：不修改 app.js 既有邏輯，只在 index.html 加入口按鈕與本檔。
// 說明與限制見 KARAOKE.md。
import { KTV_SONGS, categoryOrder, LANGUAGES, langOf } from "./songs.js?v=5";

/* ================= 純函式（可單元測試） ================= */

export function extractYouTubeId(input) {
  if (!input) return null;
  const s = String(input).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/|music\.youtube\.com\/watch\?[^#]*v=)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

export function extractPlaylistId(input) {
  if (!input) return null;
  const m = String(input).match(/[?&]list=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

const TS_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_RE = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
function tsToSec(min, sec, frac) {
  let f = 0;
  if (frac) f = Number(frac) / Math.pow(10, frac.length);
  return Number(min) * 60 + Number(sec) + f;
}

// 解析 LRC：逐行時間戳（可多個）、[offset:毫秒]、Enhanced LRC 逐字 <mm:ss.xx>
export function parseLRC(text) {
  const meta = {};
  let offset = 0;
  const lines = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const metaM = line.match(/^\[([a-zA-Z#]+):([^\]]*)\]$/);
    if (metaM && !/^\d+$/.test(metaM[1])) {
      meta[metaM[1].toLowerCase()] = metaM[2].trim();
      if (metaM[1].toLowerCase() === "offset") offset = (parseFloat(metaM[2]) || 0) / 1000;
      continue;
    }
    const stamps = [...line.matchAll(TS_RE)];
    if (!stamps.length) continue;
    const body = line.replace(TS_RE, "").trim();
    for (const st of stamps) {
      const start = tsToSec(st[1], st[2], st[3]) + offset;
      lines.push({ start, text: body.replace(WORD_RE, ""), words: parseWords(body, start, offset) });
    }
  }
  const cleanLines = lines.filter((l) => /[\p{L}\p{N}]/u.test(l.text));
  cleanLines.sort((a, b) => a.start - b.start);
  lines.length = 0;
  for (const l of cleanLines) {
    const prev = lines[lines.length - 1];
    if (prev && Math.abs(prev.start - l.start) < 0.05) { if (l.text.length > prev.text.length) lines[lines.length - 1] = l; continue; }
    lines.push(l);
  }
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1];
    lines[i].end = next ? next.start : lines[i].start + 5;
    if (!lines[i].words.length) lines[i].words = estimateWords(lines[i]);
    else for (let j = 0; j < lines[i].words.length; j++) {
      const w = lines[i].words[j];
      w.end = lines[i].words[j + 1] ? lines[i].words[j + 1].start : lines[i].end;
    }
  }
  return { meta, offset, lines };
}
function parseWords(body, lineStart, offset) {
  const parts = body.split(WORD_RE); // [前綴, min, sec, frac, 文字, min, ...]
  if (parts.length < 5) return [];
  const words = [];
  if (parts[0].trim()) words.push({ start: lineStart, text: parts[0] });
  for (let i = 1; i + 3 < parts.length + 1 && i + 3 <= parts.length - 1; i += 4) {
    const t = tsToSec(parts[i], parts[i + 1], parts[i + 2]) + offset;
    const txt = parts[i + 3] || "";
    if (txt) words.push({ start: t, text: txt });
  }
  return words;
}
export function charWeight(c) {
  if (/\s/.test(c)) return 0.25;
  if (/[，。！？、；：,.!?;:~～…—-]/.test(c)) return 0.45;
  if (/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(c)) return 1;
  return 0.55; // 英文字母/數字：一個英文單字約等於 2-3 個中文字的唱時
}
function estimateWords(line) {
  const chars = Array.from(line.text);
  if (!chars.length) return [];
  const gap = Math.max(0.4, line.end - line.start);
  const weights = chars.map(charWeight);
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  // 唱完一句的合理時間：每權重約 0.42 秒。間奏長時圓點唱完停在句尾等下一句，
  // 不再均速爬完整段間奏（舊版圓點越唱越落後旋律的主因）；間奏短時以間隔為準。
  const singSpan = Math.min(gap * 0.94, Math.max(0.8, totalW * 0.42));
  let t = line.start;
  return chars.map((c, i) => {
    const d = singSpan * weights[i] / totalW;
    const w = { start: t, end: t + d, text: c }; t += d; return w;
  });
}
// 每首歌歌詞時間軸校驗：與影片長度比對，版本長度不同時等比例校正
export function alignLrcToDuration(parsed, videoDur) {
  const lines = parsed?.lines || [];
  if (!lines.length || !(videoDur > 60)) return { parsed, scaled: 1, ok: true };
  const last = lines[lines.length - 1];
  const lrcEnd = Math.max(last.end || 0, last.start + 3);
  const ratio = videoDur / lrcEnd;
  // 歌詞總長與影片差 4%~25%：多半是不同版本（前奏/尾奏長度不同），等比例校正
  if (ratio >= 0.8 && ratio <= 1.25 && Math.abs(ratio - 1) > 0.04) {
    const scaledLines = lines.map((l) => ({
      ...l, start: l.start * ratio, end: (l.end || l.start + 3) * ratio,
      words: (l.words || []).map((w) => ({ ...w, start: w.start * ratio, end: (w.end || w.start) * ratio })),
    }));
    return { parsed: { ...parsed, lines: scaledLines }, scaled: ratio, ok: true };
  }
  return { parsed, scaled: 1, ok: ratio > 0.6 && ratio < 1.6 };
}

// 解析 YouTube 留言字幕：支援 0:12 歌詞、【0:12】歌詞、[0:12] 歌詞、(0:12) 歌詞、
// 0:12 - 歌詞、0:12：歌詞、1:02:03 歌詞、一行多時間戳、時間在行尾；無時間續行併入上一句。
export function parseCommentLyrics(text) {
  const TIME = "(?:(\\d{1,2}):)?(\\d{1,3}):(\\d{2})(?:[.:](\\d{1,3}))?";
  const re = new RegExp("[\\[\\(【\\u3010]?\\s*" + TIME + "\\s*[\\]\\)】\\u3011]?\\s*[-–—:：]?\\s*", "g");
  const out = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || /^https?:\/\//.test(line)) continue;
    const matches = [...line.matchAll(re)].filter(m => {
      const sec = Number(m[3]); return sec < 60;
    });
    if (!matches.length) {
      if (out.length && line.length > 1 && !/^\d+[\d.,]*[kKmM萬]?$/.test(line)) out[out.length-1].text += line;
      continue;
    }
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const h = m[1] ? Number(m[1]) : 0, min = Number(m[2]), sec = Number(m[3]);
      const frac = m[4] ? Number(m[4]) / Math.pow(10, m[4].length) : 0;
      const start = h * 3600 + min * 60 + sec + frac;
      const segStart = m.index + m[0].length;
      const segEnd = i + 1 < matches.length ? matches[i+1].index : line.length;
      let lyric = line.slice(segStart, segEnd).trim();
      if (!lyric && m.index > 0) lyric = line.slice(0, m.index).replace(/[\[\(【\-–—:：\s]+$/,"").trim();
      lyric = lyric.replace(/https?:\/\/\S+/g,"").trim();
      if (lyric) out.push({ start, text: lyric });
    }
  }
  out.sort((a,b)=>a.start-b.start);
  const dedup = out.filter((v,i)=> i===0 || v.start!==out[i-1].start || v.text!==out[i-1].text);
  const fmt = (t)=>`[${String(Math.floor(t/60)).padStart(2,"0")}:${String(Math.floor(t%60)).padStart(2,"0")}.${String(Math.floor((t%1)*100)).padStart(2,"0")}]`;
  return { lines: dedup, lrc: dedup.map(v=>fmt(v.start)+v.text).join("\n") };
}


export function formatLrcTime(sec) {
  const t = Math.max(0, Number(sec) || 0);
  return `[${String(Math.floor(t / 60)).padStart(2, "0")}:${(t % 60).toFixed(2).padStart(5, "0")}]`;
}
// 把使用者調整的秒數「烘焙」進 LRC 時間戳後存入資料庫；下次讀回偏移歸零、不重複套用。
export function shiftLrcOffset(text, offsetSec) {
  const parsed = parseLRC(text);
  const off = Math.round((Number(offsetSec) || 0) * 10) / 10;
  const out = [];
  if (parsed.meta.ti) out.push(`[ti:${parsed.meta.ti}]`);
  if (parsed.meta.ar) out.push(`[ar:${parsed.meta.ar}]`);
  out.push(`[by:好唱KTV・Google翻譯繁體中文・秒數已調整 ${off >= 0 ? "+" : ""}${off.toFixed(1)} 秒並存入資料庫]`);
  out.push("[offset:0]");
  for (const line of parsed.lines) out.push(formatLrcTime(line.start + off) + line.text);
  return out.join("\n");
}
// 拆出 LRC 每行時間戳與歌詞文字，供 Google 翻譯後原位組回（時間軸不變）。
export function splitLrcLines(text) {
  // 保留逐字時間標籤位置：簡轉繁字數不變時可原位放回，逐字對應不遺失
  return String(text || "").split(/\r?\n/).map((raw) => {
    const line = raw.trim();
    const meta = line.match(/^\[([a-zA-Z#]+):([^\]]*)\]$/);
    if (meta && !/^\d+$/.test(meta[1])) return { kind: "meta", raw: line };
    const stamps = [...line.matchAll(TS_RE)];
    if (!stamps.length) return { kind: "other", raw: line };
    const prefix = stamps.map((m) => m[0]).join("");
    const rawBody = line.replace(TS_RE, "").trim();
    const body = rawBody.replace(WORD_RE, "").trim();
    const wordTags = [...rawBody.matchAll(WORD_RE)].map((m) => ({ tag: m[0], at: rawBody.replace(WORD_RE, "").indexOf(rawBody.slice(m.index).replace(WORD_RE, "")) }));
    return { kind: "lyric", prefix, text: body, wordTags: wordTags.length ? wordTags : null };
  }).filter((r) => r.kind !== "other" || r.raw);
}
export function joinLrcLines(rows, translatedByText) {
  return rows.map((r) => {
    if (r.kind !== "lyric") return r.raw;
    const text = translatedByText.get(r.text) ?? r.text;
    if (r.wordTags && Array.from(text).length === Array.from(r.text).length) {
      let out = "", last = 0;
      const chars = Array.from(text);
      for (const wt of r.wordTags) {
        const at = Math.max(last, Math.min(chars.length, wt.at));
        out += chars.slice(last, at).join("") + wt.tag; last = at;
      }
      return r.prefix + out + chars.slice(last).join("");
    }
    return r.prefix + text;
  }).join("\n");
}

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function freqToMidi(f) { return 69 + 12 * Math.log2(f / 440); }
export function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
export function midiToName(m) {
  const r = Math.round(m);
  return NOTE_NAMES[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1);
}
export function nameToMidi(name) {
  const m = String(name).trim().match(/^([A-Ga-g])(#|b)?(-?\d)$/);
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  const acc = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return base + acc + (Number(m[3]) + 1) * 12;
}

// 自相關音高偵測（YIN 的簡化版：正規化自相關＋拋物線內插）
export function detectPitch(buf, sampleRate, minFreq = 65, maxFreq = 1200) {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.008) return { freq: 0, rms, clarity: 0 };
  const minLag = Math.floor(sampleRate / maxFreq);
  const maxLag = Math.min(n - 2, Math.ceil(sampleRate / minFreq));
  // 差分函數（YIN）取第一個低於門檻的谷值，避免八度錯誤
  const diff = new Float32Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) { const d = buf[i] - buf[i + lag]; sum += d * d; }
    diff[lag] = sum;
  }
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  let running = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    running += diff[lag];
    cmnd[lag] = running ? diff[lag] * lag / running : 1;
  }
  let lag = -1;
  for (let l = minLag; l <= maxLag; l++) {
    if (cmnd[l] < 0.12) {
      while (l + 1 <= maxLag && cmnd[l + 1] < cmnd[l]) l++;
      lag = l; break;
    }
  }
  if (lag < 0) { // 退而求其次：全域最小值且夠清楚才採用
    let best = 1;
    for (let l = minLag; l <= maxLag; l++) if (cmnd[l] < best) { best = cmnd[l]; lag = l; }
    if (best > 0.35) return { freq: 0, rms, clarity: 1 - best };
  }
  // 拋物線內插微調 lag
  let shift = 0;
  if (lag > 0 && lag < maxLag) {
    const a = cmnd[lag - 1], b = cmnd[lag], c = cmnd[lag + 1];
    const denom = a + c - 2 * b;
    if (denom) shift = 0.5 * (a - c) / denom;
  }
  return { freq: sampleRate / (lag + shift), rms, clarity: 1 - cmnd[lag] };
}

// 目標旋律譜： "C4:1 D4:1 E4:2 G4:1 R:1"（音名:拍數，R=休止）或每行一音
export function parseMelody(text) {
  const notes = [];
  let beat = 0;
  for (const tok of String(text || "").split(/[\s,;|]+/).filter(Boolean)) {
    const m = tok.match(/^([A-Ga-g][#b]?-?\d|R|r)(?::(\d+(?:\.\d+)?))?$/);
    if (!m) continue;
    const beats = m[2] ? parseFloat(m[2]) : 1;
    if (/^[Rr]$/.test(m[1])) { beat += beats; continue; }
    const midi = nameToMidi(m[1]);
    if (midi == null) continue;
    notes.push({ midi, label: m[1].toUpperCase(), startBeat: beat, beats });
    beat += beats;
  }
  return { notes, totalBeats: beat };
}

export function scoreFromCents(cents) {
  const a = Math.abs(cents);
  if (a <= 25) return 100;
  if (a <= 50) return 100 - (a - 25) * 0.8;        // 50¢ → 80
  if (a <= 100) return 80 - (a - 50) * 0.8;        // 100¢ → 40
  if (a <= 200) return 40 - (a - 100) * 0.4;       // 200¢ → 0
  return 0;
}
export function gradeForScore(score) {
  if (score >= 90) return "S";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  return "C";
}
export function makeRoomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/* ================= 介面 ================= */
const CSS = `
.hk-inline{color:#f4f2ff;font-family:system-ui,"Noto Sans TC",sans-serif;margin-top:14px}
.hk-inline[hidden]{display:none}
.hk-head{display:flex;gap:8px;align-items:center;padding:10px 14px;background:rgba(13,13,22,.94);border-bottom:1px solid #2b2b44}
.hk-head h2{font-size:18px;margin:0;flex:1}
.hk-grid{display:grid;grid-template-columns:1fr;gap:14px;padding:14px 0}
@media(max-width:900px){.hk-grid{grid-template-columns:1fr}}
.hk-stage{background:#000;border-radius:14px;overflow:hidden;aspect-ratio:16/9;position:relative}
.hk-stage iframe,.hk-stage video{width:100%;height:100%;border:0;display:block}
.hk-stage .hk-empty{position:absolute;inset:0;display:grid;place-items:center;color:#9a97b8;text-align:center;padding:20px}
.hk-lyrics{position:absolute;left:0;right:0;bottom:0;top:auto;width:auto;height:auto;z-index:5;pointer-events:none;background:transparent!important;border:0;box-shadow:none;padding:2px 10px 5px;text-align:center;text-shadow:none}
.hk-lyrics[hidden]{display:none}
.hk-pitch-overlay{position:absolute;left:0;right:0;bottom:40px;top:auto;width:auto;height:54px;z-index:4;pointer-events:none;background:transparent!important;border:0;box-shadow:none;padding:0 10px}
.hk-pitch-overlay[hidden]{display:none}
.hk-pitch-overlay canvas{width:100%;height:60px;display:block;background:transparent!important;border:0}
.hk-overlay-tools{position:static!important;inset:auto!important;width:auto!important;height:auto!important;display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:center;margin:0;padding:0 0 10px;background:transparent}
#stage .hk-overlay-tools{display:none!important}
#stage .hk-lyrics,#stage .hk-pitch-overlay{inset:auto;left:0;right:0;width:auto}
#stage .hk-lyrics{bottom:0;height:auto}
#stage .hk-pitch-overlay{bottom:40px;height:54px}
.hk-overlay-tools button{flex:0 0 auto!important;align-self:center;width:auto!important;height:28px!important;min-height:28px!important;max-height:28px;background:rgba(255,255,255,.06);color:#d8d5f2;border:1px solid #3f3f6e;border-radius:999px;padding:0 10px;font-size:11px;line-height:1;cursor:pointer}
.hk-overlay-tools button.active{background:#ffb340;color:#241a00;border-color:#ffb340;font-weight:700}
body.hk-tv .hk-overlay-tools{display:none}
#songOverlay,#songOverlay>div,#lyrics{background:transparent!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important}
#songOverlay,#lyrics{text-shadow:0 2px 8px #000,0 0 3px #000}
/* 遮罩只顯示必要資訊：歌詞、音準線條、歌名 */
.hk-lyrics .hk-progress{display:none}
#lyrics{display:none!important} /* 避免主播放器舊字幕與導唱重複成兩行 */
#songOverlay span,.hk-song-overlay span{display:none}
.hk-song-overlay{position:absolute;top:8px;right:8px;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:min(52%,430px);text-align:right}
.hk-song-overlay[hidden]{display:none}
.hk-song-overlay>div{background:transparent;border:0;border-radius:999px;padding:7px 13px;color:#fff;font-size:clamp(13px,1.5vw,18px);line-height:1.35;text-shadow:0 2px 8px #000,0 0 2px #000;box-shadow:none;overflow-wrap:anywhere}
.hk-song-overlay span{color:#ffb340;font-weight:800;margin-right:8px;white-space:nowrap}
.hk-song-overlay .hk-song-next{background:transparent}
.hk-song-overlay .hk-song-next[hidden]{display:none}
.hk-song-overlay.ending .hk-song-next{animation:none}
@keyframes hkNextPulse{from{box-shadow:0 4px 18px rgba(0,0,0,.45)}to{box-shadow:0 0 22px rgba(255,179,64,.85)}}
@media(max-width:640px){.hk-song-overlay{top:6px;right:6px;max-width:70%}.hk-song-overlay>div{padding:5px 10px;font-size:13px}}
.hk-line{position:relative;font-weight:800;line-height:1.3;letter-spacing:.02em;word-break:break-all;color:#fff;min-height:1.3em;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;padding-top:.22em;box-sizing:border-box;filter:drop-shadow(0 2px 3px rgba(0,0,0,.95)) drop-shadow(0 0 2px rgba(0,0,0,.9))}
.hk-line .w{color:#fff;background:none}
/* 導唱圓點：小圓點直接貼在原本白字上（圓心落在字頂），唱到哪移到哪，不另成一行、不與文字分開 */
.hk-guide-dot{position:absolute;left:0;top:0;width:.34em;height:.34em;min-width:7px;min-height:7px;border-radius:50%;background:#00d4ff;box-shadow:0 0 0 2px rgba(0,0,0,.65),0 0 8px rgba(0,212,255,.95);transform:translate(-50%,-50%);pointer-events:none;z-index:2;will-change:left,top}
.hk-next{display:none!important} /* 導唱只顯示一行白字＋圓點指示，不顯示下一句 */
.hk-progress{height:5px;background:#2b2b44;border-radius:3px;margin-top:12px;overflow:hidden}
.hk-progress i{display:block;height:100%;background:#ffb340;width:0}
.hk-panel{background:#151527;border:1px solid #2b2b44;border-radius:14px;padding:14px;margin-bottom:12px}
.hk-panel h3{margin:0 0 10px;font-size:15px}
.hk-panel label{display:block;font-size:13px;color:#b9b6d6;margin:8px 0 4px}
.hk-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.hk-inline input[type=text],.hk-inline input[type=search],.hk-inline input[type=number],.hk-inline textarea,.hk-inline select{background:#0d0d16;color:#f4f2ff;border:1px solid #3a3a5c;border-radius:9px;padding:9px 10px;font-size:14px;width:100%;box-sizing:border-box}
.hk-inline textarea{min-height:86px;resize:vertical}
.hk-btn{background:#26264a;color:#f4f2ff;border:1px solid #3f3f6e;border-radius:9px;padding:9px 13px;cursor:pointer;font-size:14px}
.hk-btn:hover{background:#30305c}.hk-btn.primary{background:#ffb340;color:#241a00;border-color:#ffb340;font-weight:700}
.hk-btn.active{background:#ffb340;color:#241a00;border-color:#ffb340;font-weight:700}
.hk-btn:disabled{opacity:.45;cursor:not-allowed}
.hk-note{font-size:12.5px;color:#9a97b8;line-height:1.65}
.hk-note a{color:#ffc978}
.hk-beats{display:flex;gap:10px;align-items:center;margin:8px 0}
.hk-dot{width:20px;height:20px;border-radius:50%;background:#2b2b44;transition:transform .08s,background .08s}
.hk-dot.on{background:#ffb340;transform:scale(1.35)}
.hk-dot.bar{background:#3a3a5c}.hk-dot.bar.on{background:#ff5d8f}
#hkPitch{width:100%;height:60px;background:transparent!important;border:0;display:block}
.hk-big{font-size:30px;font-weight:800}
.hk-list{max-height:340px;overflow:auto;display:flex;flex-direction:column;gap:6px;margin-top:8px}
.hk-song{display:flex;gap:8px;align-items:center;background:#0d0d16;border:1px solid #2b2b44;border-radius:10px;padding:8px 10px}
.hk-song .t{flex:1;min-width:0}.hk-song .t b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hk-song .t small{color:#9a97b8}
.hk-chip{border:1px solid #3f3f6e;background:#1b1b33;color:#d8d5f2;border-radius:999px;padding:6px 12px;cursor:pointer;font-size:13px}
.hk-chip.active{background:#ffb340;color:#241a00;font-weight:700;border-color:#ffb340}
.hk-score{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;text-align:center}
.hk-score .cell{background:#0d0d16;border:1px solid #2b2b44;border-radius:12px;padding:12px}
.hk-grade{font-size:64px;font-weight:900;color:#ffb340;line-height:1}
.hk-bar{height:9px;background:#2b2b44;border-radius:5px;overflow:hidden;margin-top:6px}
.hk-bar i{display:block;height:100%;background:#ffb340}
.hk-qr{background:#fff;padding:10px;border-radius:12px;width:220px;height:220px}
.hk-roomcode{font-size:34px;font-weight:900;letter-spacing:.18em;color:#ffb340}
.hk-tabs{display:flex;gap:8px;padding:12px 0 2px;flex-wrap:wrap}
.hk-tab{flex:1;min-width:150px;background:#1b1b33;color:#d8d5f2;border:1px solid #3f3f6e;border-radius:12px;padding:12px 14px;cursor:pointer;font-size:16px;font-weight:800}
.hk-tab.active{background:#ffb340;color:#241a00;border-color:#ffb340}
.hk-view[hidden]{display:none}
#hkViewLibrary .hk-list{max-height:520px}
#hkViewLibrary{padding-top:12px}
body.hk-tv .hk-tabs,body.hk-tv #hkViewLibrary{display:none!important}
body.hk-tv .hk-side{display:none}
body.hk-tv .hk-grid{grid-template-columns:1fr;max-width:none}
body.hk-tv .hk-line{font-size:clamp(28px,4vw,44px)!important}
body.hk-phone .hk-main .hk-panel:not(.hk-keep){display:none}

/* ===== 全站分頁整理：歌唱清爽、功能各歸分頁、移除重複入口 ===== */
.ktv-tabs{grid-column:1/-1;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;width:100%;box-sizing:border-box;position:sticky;top:0;z-index:60;background:rgba(13,13,22,.96);padding:10px 0;backdrop-filter:blur(6px)}
.ktv-tab{min-width:0;width:100%;box-sizing:border-box;background:#1b1b33;color:#d8d5f2;border:1px solid #3f3f6e;border-radius:12px;padding:10px 2px;cursor:pointer;font-size:15px;font-weight:800;white-space:normal;line-height:1.3;text-align:center}
.ktv-tab.active{background:#ffb340;color:#241a00;border-color:#ffb340}
#hkOverlay{grid-column:1/-1;margin-top:0}
main.wrap{grid-template-columns:minmax(0,1fr)!important}
main .left,main .browser{width:100%;max-width:1020px;margin:0 auto}
.ktv-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
.ktv-tools:empty{display:none}
.ktv-note-panel{background:#151527;border:1px solid #2b2b44;border-radius:14px;padding:14px;margin-bottom:12px}
body[data-ktv-tab="library"] main .left{display:none}
body:not([data-ktv-tab="library"]) main .browser{display:none}
body[data-ktv-tab="sing"] #hkOverlay{display:none}
body[data-ktv-tab="record"] .hk-panel{display:none}
body[data-ktv-tab="practice"] .hk-panel[data-panel="settings"],
body[data-ktv-tab="settings"] .hk-panel[data-panel="practice"]{display:none}
body:not([data-ktv-tab="practice"]) .ktv-only-practice,
body:not([data-ktv-tab="settings"]) .ktv-only-settings,
body:not([data-ktv-tab="record"]) .ktv-only-record{display:none!important}
/* 重複入口移除：下一首列（遮罩已有）、功能架（按鈕已歸位）、唱歌列只在錄音分頁 */
#nextbar,.rack{display:none!important}
body:not([data-ktv-tab="record"]) #singBar{display:none!important}
header .tools{display:none!important}
#nowFav,.playingMeta [data-go="versions"]{display:none!important}
#hkLandscape{display:none!important}
.hk-row:has(>#hkVerOrig){display:none!important}
#hkLibraryPanel,#hkQueuePanel{display:none!important}
body.hk-phone #hkLibraryPanel,body.hk-phone #hkQueuePanel{display:block!important}
body.hk-tv .ktv-tabs{display:none!important}
body.hk-tv main .browser{display:none!important}
body.hk-phone .ktv-tab:not([data-ktv-view="library"]){display:none}
body.hk-phone main .browser,body.hk-phone main .left{display:none!important}
@media(max-width:640px){
.ktv-tabs{gap:4px;padding:8px 0}
.ktv-tab{min-width:0;font-size:12.5px;padding:8px 1px;border-radius:10px}
.console .controls{flex-wrap:wrap;justify-content:center;row-gap:8px;padding:8px 4px;min-height:0}
.console .transport{order:1}
.console .sound{order:2;width:auto;align-items:center}
.console .sound input{display:block;width:64px;flex:0 0 64px}
.console .duo{order:3;flex:1 1 100%;justify-content:center;box-sizing:border-box}
.console .duo button{flex:1 1 0;min-width:0;padding:0 6px;font-size:14px}
#landscapeBtn{order:4}
.console .controls>#fs{order:5}
#singBar{flex-wrap:wrap;justify-content:center}
#singBar button{flex:1 1 30%;min-width:0;padding:0 4px;font-size:13px}
.hk-line{font-size:clamp(17px,5vw,21px)}
.hk-song-overlay{max-width:76%}
.ktv-tools{justify-content:center}
.ktv-tools button{flex:0 1 auto;min-width:0;padding:0 10px;font-size:13px}
.hk-row{justify-content:center}
.hk-panel .hk-row button{flex:0 1 auto;min-width:0}
.hk-inline input[type=text],.hk-inline input[type=search]{min-width:0}
header .bar{justify-content:center}
}
@media(max-height:520px) and (orientation:landscape){
.ktv-tabs{padding:4px 0;gap:4px}
.ktv-tab{font-size:12px;padding:5px 2px;border-radius:9px}
#stage .hk-pitch-overlay{bottom:34px;height:36px}
.hk-pitch-overlay canvas,#hkPitch{height:36px}
.hk-lyrics{padding:2px 12px calc(4px + env(safe-area-inset-bottom))}
.hk-line{font-size:18px;line-height:1.25;min-height:1.25em;padding-top:.2em}
.hk-guide-dot{width:.3em;height:.3em;min-width:6px;min-height:6px}
.hk-next{display:none!important}
.hk-song-overlay{top:6px;right:calc(6px + env(safe-area-inset-right));max-width:46%}
.hk-song-overlay>div{padding:4px 8px;font-size:12.5px}
.console .controls{flex-wrap:nowrap;min-height:0;padding:4px}
.console .sound input{display:none}
.hk-overlay-tools{padding-bottom:4px}
}

/* ===== 全面版面檢視修復（直屏/橫屏/全分頁） ===== */
html,body{overflow-x:hidden}
img,canvas,video,iframe{max-width:100%}
.hk-tab{flex:1 1 0;min-width:0}
.hk-qr{width:min(220px,70vw);height:auto;aspect-ratio:1;box-sizing:border-box}
.hk-song{flex-wrap:wrap}
.hk-song .t{flex:1 1 140px}
.hk-row>input[type=text],.hk-row>input[type=search],.hk-row>select{flex:1 1 160px;min-width:0}
.chips button{flex:0 0 auto}
dialog{max-width:96vw;box-sizing:border-box}
@media(max-width:640px){
.browser{min-height:0}
nav button{flex:1 1 0;min-width:0;font-size:14px;padding:0 2px}
.song{padding:8px 6px;gap:4px}
.art{width:44px;height:44px}
.hk-panel{padding:12px}
.hk-grade{font-size:48px}
.hk-big{font-size:24px}
.hk-roomcode{font-size:28px}
#content{padding:16px}
.sheetHeading{padding:12px 16px}
.bottombar{box-sizing:border-box}
.bottombar button{min-width:0}
.playingMeta{flex-wrap:wrap;gap:6px}
#info{overflow-wrap:anywhere}
}
@media(max-height:520px) and (orientation:landscape){
header .bar{height:44px}
#brand{font-size:20px}
#brand img{width:30px;height:30px}
main.wrap{padding-top:6px}
.stage{width:min(100%,calc((100dvh - 196px)*16/9));margin:0 auto;min-height:0}
.browser{height:auto;min-height:0;position:static}
.results{max-height:calc(100dvh - 230px)}
.hk-panel{padding:10px}
dialog{max-height:94dvh}
.console .controls{gap:4px}
.console .duo button{padding:0 8px;font-size:13px}
#singBar{padding:6px 0 8px}
.hk-grid{padding:8px 0}
}

/* ===== 全面 UI 檢視重排：上方播放畫面、下方五分頁、直屏待唱填滿 ===== */
main.wrap{display:flex!important;flex-direction:column;gap:10px;padding-top:10px;padding-bottom:calc(24px + env(safe-area-inset-bottom))}
main .left{order:1} .ktv-tabs{order:2} #ktvQueueBelow{order:3} main .browser{order:4} #hkOverlay{order:5}
.ktv-tabs{position:static!important;top:auto;background:transparent;backdrop-filter:none;padding:2px 0}
.ktv-tab{min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
.ktv-tab #hkQueueBadge{font-size:11px;font-weight:700;opacity:.85}
body[data-ktv-tab="library"] main .left{display:block!important}
body.hk-phone main .left{display:none!important}
body.hk-tv .ktv-tabs,body.hk-tv #ktvQueueBelow,body.hk-tv header{display:none!important}
#ktvQueueBelow{display:none;background:#151527;border:1px solid #2b2b44;border-radius:14px;padding:14px;width:100%;max-width:1020px;margin:0 auto;box-sizing:border-box}
@media(orientation:portrait){body[data-ktv-tab="sing"]:not(.hk-tv):not(.hk-phone) #ktvQueueBelow{display:block}}
@media(orientation:landscape){#ktvQueueBelow{display:none!important}}
#ktvQueueBelow h3{margin:0 0 4px;font-size:17px}
#ktvQueueBelow .hk-list{max-height:none}
.ktv-queue-empty{color:#b8b5d6;line-height:1.6;margin:8px 0}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid #ffb340;outline-offset:2px}
input,select,textarea{font-size:16px}
.hk-note{color:#b8b5d6}
.browser{height:auto!important;min-height:0!important;position:static!important}
.results{max-height:62dvh}
.hk-list{max-height:56dvh}
@media(max-width:640px){
 header .bar{height:52px} #brand{font-size:21px} #brand img{width:32px;height:32px}
 .ktv-tab{min-height:52px;font-size:12.5px}
 .stage{min-height:0}
 .console .controls button{min-height:42px}
 .hk-overlay-tools button{min-height:34px}
 dialog{width:calc(100vw - 20px);max-height:92dvh;border-radius:18px}
 .song button,.hk-song button{min-height:40px}
 .bottombar{bottom:calc(10px + env(safe-area-inset-bottom))}
}
@media(max-height:520px) and (orientation:landscape){
 header{display:none}
 main.wrap{padding-top:6px;gap:6px}
 .ktv-tab{min-height:38px;flex-direction:row;font-size:12px}
 .stage{width:min(100%,calc((100dvh - 150px)*16/9));margin:0 auto}
 .results{max-height:52dvh}
}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
/* ===== 包廂明確入口：歌唱/曲庫分頁下方一眼可見，不必進曲庫找 ===== */
#ktvRoomEntry{order:3;display:none;background:#151527;border:1px solid #ffb340;border-radius:14px;padding:12px 14px;width:100%;max-width:1020px;margin:0 auto;box-sizing:border-box}
#ktvQueueBelow{order:4} main .browser{order:5} #hkOverlay{order:6}
body[data-ktv-tab="sing"] #ktvRoomEntry,body[data-ktv-tab="library"] #ktvRoomEntry{display:block}
body.hk-tv #ktvRoomEntry{display:none!important}
.ktv-room-head{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.ktv-room-head .ktv-room-meta{flex:1 1 180px;min-width:0}
.ktv-room-head strong{font-size:17px}
.ktv-room-head .hk-note{margin-top:2px;overflow-wrap:anywhere}
.ktv-room-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ktv-room-actions .hk-btn{min-height:44px;font-size:15px}
#ktvRoomEntryBody{margin-top:12px;border-top:1px solid #2b2b44;padding-top:12px}
#ktvRoomEntryBody[hidden]{display:none}
.ktv-room-grid{display:grid;grid-template-columns:minmax(0,240px) minmax(0,1fr);gap:14px;align-items:start}
.ktv-room-qr{text-align:center}
.ktv-room-links label{display:block;font-size:13px;color:#b9b6d6;margin:8px 0 4px}
.ktv-room-links label:first-child{margin-top:0}
.ktv-room-links input[type=text]{background:#0d0d16;color:#f4f2ff;border:1px solid #3a3a5c;border-radius:9px;padding:9px 10px;width:100%;box-sizing:border-box}
@media(max-width:640px){
 #ktvRoomEntry{padding:10px 12px}
 .ktv-room-head{align-items:stretch}
 .ktv-room-actions{flex:1 1 100%}
 .ktv-room-actions .hk-btn{flex:1 1 auto;min-width:0;padding:9px 8px}
 .ktv-room-grid{grid-template-columns:minmax(0,1fr)}
}
@media(max-height:520px) and (orientation:landscape){
 #ktvRoomEntry{padding:8px 12px}
 .ktv-room-head strong{font-size:15px}
 .ktv-room-actions .hk-btn{min-height:38px;font-size:13.5px;padding:7px 10px}
 .ktv-room-grid{grid-template-columns:minmax(0,180px) minmax(0,1fr)}
 #ktvRoomEntry .hk-qr{width:min(170px,38dvh)}
 #ktvRoomEntry .hk-roomcode{font-size:24px}
}


/* ===== 全面檢視修復：所有分頁直屏/橫屏不重疊 ===== */
main.wrap>*{flex:0 0 auto;min-width:0;width:100%;box-sizing:border-box}
main .left,main .browser,#hkOverlay{max-width:1020px;margin-left:auto;margin-right:auto;box-sizing:border-box}
#hkOverlay{margin-top:0}
#ktvRoomEntry{position:static;flex:0 0 auto}
#hkRoomPanel{display:none!important}
#ktvLibraryTools [data-go="room"]{display:none!important}
body[data-ktv-tab="library"] #ktvQueueBelow{display:none!important}
.browser{overflow:hidden!important;contain:layout paint}
.results{overscroll-behavior:contain;min-height:0;overflow-y:auto!important;overflow-x:hidden!important;flex:0 1 auto}
.hk-list{overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain}
#hkOverlay{overflow:hidden}
.hk-view,.hk-panel,.hk-grid,.hk-main{min-width:0;max-width:100%;box-sizing:border-box}
.hk-panel{overflow-wrap:anywhere}
.hk-row>*{min-width:0}
.hk-btn{white-space:normal;text-align:center}
.hk-inline input,.hk-inline select,.hk-inline textarea{max-width:100%}
main.wrap{padding-bottom:calc(110px + env(safe-area-inset-bottom))}
.bottombar{z-index:80}
#toast{z-index:140;bottom:calc(env(safe-area-inset-bottom) + 96px)}
dialog{max-width:calc(100vw - 20px);max-height:92dvh;box-sizing:border-box}
@media(orientation:portrait){
 .results{max-height:56dvh}
 .hk-list{max-height:52dvh}
 .ktv-room-grid{grid-template-columns:minmax(0,1fr)}
}
@media(max-height:520px) and (orientation:landscape){
 .results{max-height:44dvh}
 .hk-list{max-height:40dvh}
 #ktvRoomEntry{padding:8px 12px}
 .ktv-room-grid{grid-template-columns:minmax(0,180px) minmax(0,1fr)}
 main.wrap{padding-bottom:calc(84px + env(safe-area-inset-bottom))}
}

/* ===== 五分頁按鈕文字不溢出 v29：圖示/標籤分行、標籤單行、待唱數字徽章 ===== */
.ktv-tabs{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:5px;width:100%;max-width:1020px;margin:0 auto;box-sizing:border-box}
.ktv-tab{position:relative;min-width:0!important;width:100%;box-sizing:border-box;overflow:hidden;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:56px;padding:6px 1px!important;line-height:1.15!important;white-space:nowrap!important}
.ktv-tab-icon{display:block;font-size:19px;line-height:1;flex:0 0 auto}
.ktv-tab-label{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:clamp(12px,3.5vw,15px);font-weight:800;line-height:1.2;letter-spacing:0}
.ktv-tab #hkQueueBadge{position:absolute;top:3px;right:3px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:999px;background:#ff4d7e;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center;pointer-events:none}
.ktv-tab #hkQueueBadge[hidden]{display:none!important}
@media(max-width:380px){.ktv-tabs{gap:3px}.ktv-tab{min-height:52px;padding:5px 0!important;border-radius:10px}.ktv-tab-icon{font-size:17px}.ktv-tab-label{font-size:12px}}
@media(max-height:520px) and (orientation:landscape){
 .ktv-tabs{gap:5px;padding:2px 0!important}
 .ktv-tab{flex-direction:row!important;min-height:40px;padding:4px 6px!important;gap:6px}
 .ktv-tab-icon{font-size:16px}
 .ktv-tab-label{font-size:13.5px}
 .ktv-tab #hkQueueBadge{position:static;flex:0 0 auto}
}
@media(min-width:641px) and (orientation:landscape){
 .ktv-tab{flex-direction:row!important;min-height:48px;gap:7px}
 .ktv-tab-label{font-size:15px}
}
/* 全面檢視：其他按鈕列文字不溢出（直屏/橫屏） */
.console .duo button,.hk-overlay-tools button,#landscapeBtn{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
#tabs button,.chips button{white-space:nowrap;min-width:0}
.ktv-room-actions .hk-btn{white-space:normal;overflow-wrap:anywhere}


/* ===== 錄音分頁不溢出 v30：我的錄音擺下方、錄音列表框內捲動 ===== */
html,body{overflow-x:hidden}
main.wrap,main.wrap>*,.console,.panel,.hk-panel,.ktv-note-panel,#ktvRoomEntry,#ktvQueueBelow{max-width:100%;box-sizing:border-box;min-width:0}
#singBar{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;width:100%;max-width:100%;box-sizing:border-box;align-items:stretch}
#singBar button{width:100%;min-width:0!important;max-width:100%;box-sizing:border-box;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:0 7px}
#singBar button span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#singBar svg.i{flex:0 0 auto}
#sheet{width:min(510px,calc(100vw - 20px));max-width:calc(100vw - 20px);max-height:calc(100dvh - 20px);box-sizing:border-box;overflow:hidden}
#sheet[open]{display:flex;flex-direction:column}
#sheet .sheetHeading{flex:0 0 auto;min-width:0}
#sheet #content{flex:1 1 auto;min-height:0;min-width:0;max-width:100%;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding-bottom:calc(22px + env(safe-area-inset-bottom))}
#content>*,#content .box,#content .micCard,#content .routeCard,#content .takeCard{min-width:0;max-width:100%;box-sizing:border-box}
#content .spread{flex-wrap:wrap;min-width:0}
#content .group{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(132px,100%),1fr));width:100%;min-width:0}
#content .group>*{min-width:0;max-width:100%;box-sizing:border-box;white-space:normal;overflow-wrap:anywhere}
#content .micPair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;min-width:0}
#content .micPair button{min-width:0;width:100%;white-space:normal;overflow-wrap:anywhere}
#content select,#content audio,#takePlayer{width:100%;max-width:100%;min-width:0;box-sizing:border-box}
#content .takeCard h3,#content .routeCard h3{overflow-wrap:anywhere}
#content .takeList{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:100%;max-width:100%;max-height:min(42dvh,360px);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding-right:2px;box-sizing:border-box}
#content .takeList button{width:100%;min-width:0;max-width:100%;min-height:54px;box-sizing:border-box;overflow:hidden}
#content .takeList span{min-width:0;flex:1 1 auto}
#content .takeList strong,#content .takeList small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media(max-width:640px) and (orientation:portrait){
 #singBar{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:9px 0 11px}
 #singBar #takesBtn{grid-column:1/-1;order:3;min-height:44px}
 #singBar button{min-height:44px;font-size:14px}
 #sheet{width:calc(100vw - 16px);max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);border-radius:19px}
 #sheet #content{padding:15px 14px calc(20px + env(safe-area-inset-bottom));gap:13px}
 #content .takeList{max-height:min(40dvh,340px)}
}
@media(max-width:380px) and (orientation:portrait){
 #singBar{gap:6px}
 #singBar button{font-size:13.5px;padding:0 4px;gap:5px}
 #content .group{grid-template-columns:minmax(0,1fr)}
 #content .micPair{grid-template-columns:minmax(0,1fr)}
}
@media(max-height:520px) and (orientation:landscape){
 #singBar{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:6px 0 8px}
 #singBar #takesBtn{grid-column:auto;order:initial}
 #singBar button{min-height:36px;font-size:13px;padding:0 6px}
 #sheet{width:min(720px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:calc(100dvh - 16px);border-radius:18px}
 #sheet .sheetHeading{padding:10px 16px 8px}
 #sheet #content{padding:12px 16px calc(16px + env(safe-area-inset-bottom));gap:11px}
 #content .box{padding:11px;gap:9px}
 #content .takeList{max-height:min(36dvh,240px)}
 #content .takeList button{min-height:48px}
}
@media(min-width:641px) and (orientation:landscape){
 #singBar{grid-template-columns:repeat(3,minmax(0,1fr))}
 #singBar #takesBtn{grid-column:auto}
}

#sheet #toast{align-self:center;max-width:calc(100% - 24px);box-sizing:border-box}
#content .sl{grid-template-columns:minmax(64px,100px) minmax(0,1fr) minmax(48px,70px);min-width:0}
#content .sl>*{min-width:0}
@media(min-width:641px) and (max-width:840px) and (orientation:portrait){
 #singBar{grid-template-columns:repeat(2,minmax(0,1fr))}
 #singBar #takesBtn{grid-column:1/-1;order:3;min-height:44px}
}

/* 包廂小動畫＋來賓合唱 v31 */
.ktv-room-social{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin-top:10px;min-width:0}
.ktv-room-social[hidden]{display:none!important}
.ktv-room-social .hk-btn{min-width:0;min-height:42px;padding:7px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}
.ktv-room-social .ktv-guest-mic{grid-column:1/-1;background:#ff4d7e;color:#fff;border-color:#ff7aa2;font-weight:900}
.ktv-room-social .ktv-guest-mic.on{background:#26324d;color:#b9f4dc}
.ktv-room-social-status{grid-column:1/-1;color:#b9b6d6;font-size:12.5px;line-height:1.45;overflow-wrap:anywhere}
@media(max-width:420px) and (orientation:portrait){
 .ktv-room-social{gap:5px}
 .ktv-room-social .hk-btn{min-height:44px;font-size:13px;padding-inline:1px}
}
@media(max-height:520px) and (orientation:landscape){
 .ktv-room-social{grid-template-columns:repeat(4,minmax(0,1fr)) minmax(118px,1.35fr);gap:5px;margin-top:6px}
 .ktv-room-social .hk-btn{min-height:34px;padding:4px 5px;font-size:12.5px}
 .ktv-room-social .ktv-guest-mic{grid-column:auto}
 .ktv-room-social-status{font-size:11px}
}
/* 歌庫捲動修復 v31：直屏整頁自然捲、橫屏框內觸控捲 */
html,body{overflow-y:auto;touch-action:pan-y}
.browser{contain:none}
.results,.hk-list{touch-action:pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior-y:auto}
.results .song,.results button,.hk-list .hk-song,.hk-list button{touch-action:pan-y}
@media(max-width:840px) and (orientation:portrait){
 .browser{height:auto!important;min-height:0!important;position:static!important;overflow:visible!important;contain:none!important}
 .results{max-height:none!important;overflow:visible!important;flex:none!important;padding-bottom:calc(28px + env(safe-area-inset-bottom))}
 .hk-list{max-height:none!important;overflow:visible!important}
 #hkOverlay{overflow:visible!important}
}
@media(max-height:520px) and (orientation:landscape){
 .browser{height:auto!important;min-height:0!important;position:static!important;overflow:hidden!important}
 .results{max-height:52dvh!important;overflow-y:auto!important;overflow-x:hidden!important}
 .hk-list{max-height:46dvh!important;overflow-y:auto!important;overflow-x:hidden!important}
}

/* 歌庫框內捲動 v33：歌曲列表在框內捲，不是整頁一整排 */
.browser{overflow:hidden!important;contain:layout paint;min-height:0}
.results,.hk-list{touch-action:pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-gutter:stable;scrollbar-width:thin}
.results .song,.results button,.hk-list .hk-song,.hk-list button{touch-action:pan-y}
.results::-webkit-scrollbar,.hk-list::-webkit-scrollbar{width:6px}
.results::-webkit-scrollbar-thumb,.hk-list::-webkit-scrollbar-thumb{background:#454258;border-radius:99px}
@media(max-width:840px) and (orientation:portrait){
 .browser{height:auto!important;min-height:0!important;position:static!important;overflow:hidden!important}
 .results{height:min(56dvh,620px)!important;max-height:56dvh!important;min-height:260px;overflow-y:auto!important;overflow-x:hidden!important;flex:none!important;padding-bottom:calc(18px + env(safe-area-inset-bottom))}
 .hk-list{max-height:52dvh!important;overflow-y:auto!important;overflow-x:hidden!important}
 #hkOverlay{overflow:hidden!important}
}
@media(max-height:520px) and (orientation:landscape){
 .browser{height:auto!important;min-height:0!important;position:static!important;overflow:hidden!important}
 .results{height:min(52dvh,420px)!important;max-height:52dvh!important;min-height:180px;overflow-y:auto!important;overflow-x:hidden!important;flex:none!important}
 .hk-list{max-height:46dvh!important;overflow-y:auto!important;overflow-x:hidden!important}
}

/* ===== 包廂獨立分頁 v41：六分頁、包廂區只在包廂分頁，歌唱/曲庫不被擠壓卡頓 ===== */
.ktv-tabs{grid-template-columns:repeat(6,minmax(0,1fr))!important}
#ktvRoomEntry{display:none!important}
body[data-ktv-tab="room"] #ktvRoomEntry{display:block!important}
body.hk-tv #ktvRoomEntry{display:none!important}
body[data-ktv-tab="room"] main .browser,body[data-ktv-tab="room"] #ktvQueueBelow,body[data-ktv-tab="room"] #hkOverlay{display:none!important}
.ktv-tab #hkRoomBadge{position:absolute;top:3px;right:3px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:999px;background:#2fbf71;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center;pointer-events:none}
.ktv-tab #hkRoomBadge[hidden]{display:none!important}
body.hk-phone .ktv-tab:not([data-ktv-view="library"]):not([data-ktv-view="room"]){display:none!important}
body.hk-phone .ktv-tabs{grid-template-columns:repeat(2,minmax(0,1fr))!important}
@media(max-width:420px) and (orientation:portrait){
 .ktv-tabs{gap:3px}
 .ktv-tab-label{font-size:11.5px}
 .ktv-tab-icon{font-size:16px}
}
@media(max-height:520px) and (orientation:landscape){
 .ktv-tab #hkRoomBadge{position:static;flex:0 0 auto}
 body[data-ktv-tab="room"] .stage{width:min(100%,calc((100dvh - 150px)*16/9))}
}
`;

const HTML = `
<nav class="ktv-tabs" role="tablist" aria-label="好唱 KTV 分頁">
  <button class="ktv-tab active" type="button" role="tab" aria-selected="true" data-ktv-view="sing" aria-label="歌唱"><span class="ktv-tab-icon" aria-hidden="true">🎤</span><span class="ktv-tab-label">歌唱</span></button>
  <button class="ktv-tab" type="button" role="tab" aria-selected="false" data-ktv-view="library" aria-label="曲庫點歌"><span class="ktv-tab-icon" aria-hidden="true">🎵</span><span class="ktv-tab-label">曲庫點歌</span><span id="hkQueueBadge" hidden></span></button>
  <button class="ktv-tab" type="button" role="tab" aria-selected="false" data-ktv-view="room" aria-label="包廂"><span class="ktv-tab-icon" aria-hidden="true">🚪</span><span class="ktv-tab-label">包廂</span><span id="hkRoomBadge" hidden></span></button>
  <button class="ktv-tab" type="button" role="tab" aria-selected="false" data-ktv-view="practice" aria-label="練唱評分"><span class="ktv-tab-icon" aria-hidden="true">🎯</span><span class="ktv-tab-label">練唱評分</span></button>
  <button class="ktv-tab" type="button" role="tab" aria-selected="false" data-ktv-view="record" aria-label="錄音"><span class="ktv-tab-icon" aria-hidden="true">⏺</span><span class="ktv-tab-label">錄音</span></button>
  <button class="ktv-tab" type="button" role="tab" aria-selected="false" data-ktv-view="settings" aria-label="設定工具"><span class="ktv-tab-icon" aria-hidden="true">⚙️</span><span class="ktv-tab-label">設定工具</span></button>
</nav>
<div class="hk-view" id="hkViewMain">
<div class="ktv-tools ktv-only-practice" id="ktvPracticeTools"></div>
<div class="ktv-tools ktv-only-settings" id="ktvSettingsTools"><button class="hk-btn" id="hkTvBtn" type="button">📺 電視投影</button></div>
<div class="ktv-note-panel ktv-only-record"><h3 style="margin:0 0 8px">⏺ 錄音</h3><p class="hk-note" style="margin:0">開麥唱歌與錄音室在上方播放器下方，「我的錄音」整排放在下方；點開後作品列表在播放器下方框內捲動，不會超出頁面。</p></div>
<div class="hk-grid">
 <div class="hk-main">
  <div id="hkOverlays" hidden>
    <div class="hk-overlay-tools">
      <button type="button" id="hkToggleLyrics" class="active" title="字幕遮罩顯示/隱藏">字幕遮罩</button>
      <button type="button" id="hkTogglePitch" class="active" title="音高橫線覆蓋顯示/隱藏">音高覆蓋</button>
      <button type="button" id="hkLandscape" title="橫屏全螢幕歡唱">📱 橫屏</button>
    </div>
    <div class="hk-pitch-overlay" id="hkPitchOverlay"><canvas id="hkPitch" width="900" height="190"></canvas></div>
    <div class="hk-lyrics" id="hkLyricsOverlay" aria-live="off">
      <div class="hk-line" id="hkLine">歌詞自動匯入中…</div>
      <div class="hk-line hk-next" id="hkNext"></div>
      <div class="hk-progress"><i id="hkLineBar"></i></div>
    </div>
  </div>
  <div class="hk-panel">
    <h3>🎯 音高與節拍 <span class="hk-note">橫線＝目標音高，曲線＝你唱的音高</span></h3>
    <p class="hk-note">音高橫線已覆蓋顯示在 MV 畫面上（字幕遮罩上方），可用播放器下方控制列的小按鈕開關，不遮擋影片。</p>
    <div class="hk-row" style="margin-top:8px">
      <span class="hk-big" id="hkNoteNow">—</span>
      <span id="hkCents" class="hk-note">開啟麥克風後顯示音準偏差（cents）</span>
      <span style="flex:1"></span>
      <span class="hk-note">即時分數</span><span class="hk-big" id="hkLiveScore">—</span>
    </div>
    <div class="hk-beats" id="hkBeats"><span class="hk-note">節拍</span></div>
    <div class="hk-progress"><i id="hkBeatBar"></i></div>
  </div>
  <div class="hk-panel" id="hkScoreCard" hidden>
    <h3>🏆 演唱成績單</h3>
    <div id="hkScoreBody"></div>
  </div>
 </div>
 <div class="hk-side">
  <div class="hk-panel">
    <h3>▶️ MV 單影片</h3>
    <div id="hkYtStatus" style="border:1px solid #2b2b44;border-radius:10px;padding:10px;margin-bottom:10px"></div>
    <label>YouTube 連結（官方 MV 版）</label>
    <div class="hk-row"><input type="text" id="hkYtUrl" placeholder="貼上 YouTube 連結" style="flex:1">
    <button class="hk-btn primary" id="hkLoadYt" type="button">載入</button></div>
    <label>官方伴唱版連結（可選，切換自動對齊進度）</label>
    <input type="text" id="hkBackUrl" placeholder="伴唱／KTV 版 YouTube 連結">
    <div class="hk-row" style="margin-top:8px">
      <button class="hk-btn active" id="hkVerOrig" type="button">🎬 官方MV版</button>
      <button class="hk-btn" id="hkVerBack" type="button">🎤 官方伴唱版</button>
      <button class="hk-btn" id="hkPlayPause" type="button">⏯ 播放/暫停</button>
      <button class="hk-btn" id="hkBack10" type="button">⏪ 10秒</button>
      <button class="hk-btn" id="hkFwd10" type="button">10秒 ⏩</button>
    </div>
    <p class="hk-note">YouTube Premium：請先在 <a href="https://www.youtube.com" target="_blank" rel="noopener">youtube.com 官方頁面</a>登入 Premium 帳號，嵌入播放器會繼承同一瀏覽器的登入狀態（無廣告等權益依 YouTube 規則）。本模式不下載影片、不繞過 DRM；部分影片上傳者禁止嵌入時，請改用「在 YouTube 開啟」或換一支 MV。</p>
    <div class="hk-row"><button class="hk-btn" id="hkOpenYt" type="button">在 YouTube 開啟目前影片</button></div>
  </div>
  <div class="hk-panel">
    <h3>🎙 去人聲與麥克風</h3>
    <label>本機音檔（自有檔案，mp3/wav/m4a…）</label>
    <input type="file" id="hkLocalFile" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac">
    <label>聲道處理（僅本機音檔）</label>
    <div class="hk-row">
      <button class="hk-btn active" data-hk-mode="original" type="button">原音</button>
      <button class="hk-btn" data-hk-mode="cut" type="button">去人聲 L−R</button>
      <button class="hk-btn" data-hk-mode="center" type="button">人聲加強 L+R</button>
    </div>
    <p class="hk-note">YouTube 嵌入音訊因跨域（CORS）無法即時處理，無法對 MV 直接去人聲。替代方案：①切換伴唱版影片；②用 AI 分離（Demucs／UVR）處理你自有的音檔後，再從上方載入。見 KARAOKE.md。</p>
    <div class="hk-row">
      <button class="hk-btn primary" id="hkMicBtn" type="button">🎤 開啟麥克風</button>
      <span class="hk-note" id="hkMicInfo">音高偵測與評分需要麥克風；聲音只在本機處理、不上傳。</span>
    </div>
    <label>麥克風監聽音量（耳機建議，喇叭易回授）<span id="hkMicVolVal">0</span>%</label>
    <input type="range" id="hkMicVol" min="0" max="100" value="0" style="width:100%">
  </div>
  <div class="hk-panel">
    <h3>📝 字幕導唱（歌詞自動匯入）</h3>
    <div class="hk-row"><button class="hk-btn primary" id="hkAutoLrc" type="button">🤖 自動找歌詞匯入</button><span class="hk-note" id="hkAutoLrcInfo">切歌時先讀資料庫已調整秒數的歌詞，沒有再自動搜尋多個公開歌詞來源；所有歌詞都先用 Google 翻譯成繁體中文再引用套用，不用手動貼。</span></div>
    <label>貼上 LRC 歌詞（支援逐字 &lt;mm:ss.xx&gt; 時間軸）</label>
    <textarea id="hkLrcText" placeholder="[00:12.00]第一句歌詞&#10;[00:16.50]&lt;00:16.50&gt;逐&lt;00:17.00&gt;字&lt;00:17.50&gt;變色"></textarea>
    <div class="hk-row" style="margin-top:8px">
      <button class="hk-btn primary" id="hkApplyLrc" type="button">套用歌詞</button>
      <label class="hk-btn" style="margin:0">匯入 .lrc 檔<input type="file" id="hkLrcFile" accept=".lrc,text/plain" hidden></label>
      <button class="hk-btn" id="hkSampleLrc" type="button">範例</button>
    </div>
    <div class="hk-panel" style="margin-top:10px">
      <h3>💬 從 YouTube 留言找字幕</h3>
      <p class="hk-note">MV 沒有 LRC 時，開啟留言區找置頂/熱門留言中附秒數的歌詞，複製整段貼回來解析（不爬取留言）。</p>
      <div class="hk-row">
        <button class="hk-btn" id="hkOpenComments" type="button">開啟留言區</button>
        <button class="hk-btn primary" id="hkParseComment" type="button">解析留言字幕</button>
        <button class="hk-btn" id="hkExportLrc" type="button">匯出 .lrc</button>
      </div>
      <textarea id="hkCommentText" placeholder="貼上留言歌詞，例：&#10;0:12 第一句歌詞&#10;【0:16】第二句歌詞&#10;0:20 - 第三句歌詞"></textarea>
      <p class="hk-note" id="hkCommentInfo"></p>
    </div>
    <label>歌詞對齊微調 <span id="hkOffsetVal">0.0</span> 秒（歌詞太早按＋延後、太晚按−提前；每首歌分別保存；調整後自動存入資料庫）</label>
    <div class="hk-row">
      <button class="hk-btn" id="hkOffMinus1" type="button">−1s</button>
      <button class="hk-btn" id="hkOffMinus" type="button">−0.1s</button>
      <button class="hk-btn" id="hkOffPlus" type="button">＋0.1s</button>
      <button class="hk-btn" id="hkOffPlus1" type="button">＋1s</button>
      <button class="hk-btn" id="hkOffReset" type="button">歸零</button>
    </div>
    <label>字體大小 <span id="hkFontVal">24</span>px</label>
    <input type="range" id="hkFont" min="16" max="40" value="24" style="width:100%">
    <div class="hk-row">
      <label style="flex:1">導唱圓點顏色<input type="color" id="hkSungColor" value="#00d4ff" style="width:100%"></label>
      <label style="flex:1">歌詞顏色（白）<input type="color" id="hkUnsungColor" value="#ffffff" style="width:100%"></label>
    </div>
  </div>
  <div class="hk-panel">
    <h3>🥁 節拍與目標音高</h3>
    <div class="hk-row">
      <label style="flex:1;margin:0">BPM<input type="number" id="hkBpm" min="40" max="240" value="90"></label>
      <button class="hk-btn" id="hkTap" type="button">👆 Tap 測速</button>
      <button class="hk-btn" id="hkBeatAlign" type="button">以現在為第一拍</button>
    </div>
    <label>目標音高模式</label>
    <select id="hkTargetMode">
      <option value="melody">目標旋律譜（橫線對照）</option>
      <option value="reference">單一參考音（橫線）</option>
      <option value="nearest">無目標（以最近半音計音準）</option>
    </select>
    <label>參考音</label>
    <select id="hkRefNote"></select>
    <label>目標旋律譜（音名:拍數，R=休止；例 C4:1 D4:1 E4:2）</label>
    <textarea id="hkMelody" style="min-height:56px">C4:1 D4:1 E4:1 F4:1 G4:2 E4:2 C4:1 D4:1 E4:1 C4:1 D4:4</textarea>
    <div class="hk-row">
      <label style="flex:1;margin:0">旋律起始（秒）<input type="number" id="hkMelodyStart" min="0" step="0.1" value="0"></label>
      <button class="hk-btn" id="hkScale" type="button">音階練習譜</button>
    </div>
    <p class="hk-note">LRC 只有時間、沒有音高；要對照原曲旋律，請把該曲旋律以音名譜貼上（或用音階練習）。沒有旋律譜時，評分改以「唱得準不準（最近半音）＋節拍＋穩定度」計算。</p>
  </div>
  <div class="hk-panel">
    <h3>🏆 演唱評分</h3>
    <div class="hk-row">
      <button class="hk-btn primary" id="hkScoreStart" type="button">開始評分</button>
      <button class="hk-btn" id="hkScoreStop" type="button" disabled>結束並看成績單</button>
    </div>
    <p class="hk-note">綜合音準 45%＋節拍 25%＋穩定度 20%＋覆蓋率 10%（缺項自動重新配權），等級 S≥90、A≥80、B≥65、C&lt;65。唱完整首自動結算。</p>
  </div>
 </div>
</div>
</div>
<div class="hk-view" id="hkViewLibrary" hidden>
  <p class="hk-note" style="margin:0 0 12px">上方歌本搜尋歌手/歌名點歌（歌庫・待唱・收藏・最近）；開包廂請切到「🚪 包廂」分頁（QR Code／連結都在那裡），開好再回曲庫點歌，不會擠在一起。播放後切到「🎤 歌唱」分頁。</p>
  <div class="hk-panel" id="hkLibraryPanel">
    <h3>🎵 曲庫點歌 <span class="hk-note" id="hkLibInfo"></span></h3>
    <input type="search" id="hkSearch" placeholder="搜尋歌手姓名或歌曲名稱…" aria-label="搜尋歌手或歌名">
    <div class="hk-row hk-cats" id="hkCats" style="margin-top:8px"></div><div class="hk-row" id="hkVerCats" style="margin-top:6px"></div>
    <div class="hk-list" id="hkSongs"></div>
    <details style="margin-top:10px"><summary class="hk-note">＋ 新增歌曲到曲庫（存本機）／匯入匯出</summary>
      <label>歌名</label><input type="text" id="hkNewTitle">
      <label>歌手</label><input type="text" id="hkNewArtist">
      <label>YouTube 連結（歌手 MV）</label><input type="text" id="hkNewUrl" placeholder="https://www.youtube.com/watch?v=…">
      <label>分類</label><input type="text" id="hkNewCat" value="我的新增">
      <div class="hk-row" style="margin-top:8px">
        <button class="hk-btn primary" id="hkAddSong" type="button">加入曲庫</button>
        <button class="hk-btn" id="hkExport" type="button">匯出 JSON</button>
        <label class="hk-btn" style="margin:0">匯入 JSON<input type="file" id="hkImport" accept=".json,application/json" hidden></label>
      </div>
    </details>
  </div>
  <div class="hk-panel hk-keep" id="hkQueuePanel">
    <h3>📋 點歌佇列 <span class="hk-note" id="hkQueueInfo"></span></h3>
    <div class="hk-list" id="hkQueue" style="max-height:220px"></div>
    <div class="hk-row" style="margin-top:8px">
      <button class="hk-btn" id="hkSkip" type="button">⏭ 下一首</button>
      <button class="hk-btn" id="hkShuffle" type="button">🔀 隨機排序</button>
      <button class="hk-btn" id="hkClearQueue" type="button">清空佇列</button>
    </div>
  </div>
</div>`;

/* ================= 狀態與工具 ================= */
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem("hk-" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("hk-" + k, JSON.stringify(v)); } catch {} },
};
const S = {
  open: false, source: "yt", // yt | local
  player: null, playerReady: false, pendingVideo: null, pendingPlaylist: null,
  origId: null, backId: null, version: "orig", nowPlaying: null,
  lrc: { lines: [] }, offset: store.get("offset", 0), curLine: -1, currentLrc: "", currentLrcSource: "", _lyricsSaveTimer: null, _lyricsSavedSig: "",
  font: store.get("font", 24), sung: store.get("sung", "#00d4ff"), unsung: store.get("unsung", "#ffffff"), /* 導唱：白字歌詞，sung=圓點顏色，唱到哪圓點移到哪 */
  audioCtx: null, mediaSrc: null, gains: null, vocalMode: "original",
  micStream: null, micAnalyser: null, micGain: null, pitchBuf: null,
  pitchHistory: [], smoothMidi: null, lastVoiced: false, lastOnsetAt: 0,
  bpm: store.get("bpm", 90), beatOffset: 0, lastBeat: -1, taps: [],
  melody: parseMelody("C4:1 D4:1 E4:1 F4:1 G4:2 E4:2 C4:1 D4:1 E4:1 C4:1 D4:4"),
  library: [], category: "全部", catMode: "lang", catArtist: "全部歌手", verFilter: "all", queue: store.get("queue", []),
  scoring: null, role: "host", roomCode: null, channel: null, roomPanelOpen: false,
  roomPeer: null, roomConn: null, roomConns: new Map(), guestMicOn: false, guestMicCall: null, guestMicStream: null, remoteMicAudios: new Map(), roomPeerStatus: "", _reactionIds: new Set(),
};
// 舊版導唱配色（橘黃/灰紫）自動遷移為白字＋亮藍圓點
if (S.sung === "#ffb340" || S.sung === "#38b6ff") { S.sung = "#00d4ff"; store.set("sung", S.sung); }
if (S.font === 34) { S.font = 24; store.set("font", S.font); } /* 舊預設 34px 太大遮影片，改適中 24px（手機再依舞台寬度縮放） */
if (S.unsung === "#8f8cb5") { S.unsung = "#ffffff"; store.set("unsung", S.unsung); }
function toast(msg) { const el = $("hkCents"); if (el) el.textContent = msg; console.info("[karaoke]", msg); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

const hkVerBadge=(s)=>{const sub=(s.note||"").includes("替代伴唱版");return s.videoId&&s.backingId?(sub?"🎬🎤 雙版本・替代伴唱":"🎬🎤 雙版本"):s.backingId?(sub?"🎤 替代伴唱版":"🎤 官方伴唱版"):s.videoId||s.playlistId?"🎬 官方MV版・待補伴唱版":"待補版本"};
const hkVerLabel=(v,s)=>v==="back"?((s?.note||"").includes("替代伴唱版")?"🎤 替代伴唱版":"🎤 官方伴唱版"):"🎬 官方MV版";
function getTime() { return window.KTV_MAIN?.getTime?.() || 0; }
// MV 版與伴唱版前奏長度常不同，偏移必須依「目前版本影片」分別保存，否則切版整首對不上
function offsetKeyOf(song) {
  const cur = song || window.KTV_MAIN?.current?.() || S.nowPlaying || {};
  const vid = cur.version === "back" ? (cur.backingId || cur.videoId) : (cur.videoId || cur.backingId);
  return "offset-" + (vid || cur.title || "");
}
function loadOffsetFor(song) {
  S.offset = store.get(offsetKeyOf(song), 0);
  const ov = $("hkOffsetVal"); if (ov) ov.textContent = Number(S.offset).toFixed(1);
}
function isPlaying() { return !!window.KTV_MAIN?.isPlaying?.(); }
function getDuration() { return window.KTV_MAIN?.getDuration?.() || 0; }
function updateSongOverlay() {
  const el = $("hkSongOverlay"); if (!el) return;
  const cur = S.nowPlaying;
  el.hidden = !cur;
  if (!cur) return;
  const total = getDuration(), remain = total > 0 ? total - getTime() : Infinity;
  const nxt = S.queue[0] || null;
  const ending = !!nxt && total > 20 && remain <= 15 && remain >= -1;
  const nowText = cur.title + (cur.artist ? " / " + cur.artist : "") + " · " + hkVerLabel(S.version,cur);
  const nextText = nxt ? nxt.title + (nxt.artist ? " / " + nxt.artist : "") + " · " + hkVerLabel(nxt.version || (nxt.backingId?"back":"orig"),nxt) : "";
  const nextLabel = ending ? `⏭ 下一首（${Math.max(0, Math.ceil(remain))} 秒）` : "⏭ 下一首";
  const sig = [nowText, ending ? nextText : "", nextLabel].join("|");
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.classList.toggle("ending", ending);
  $("hkOverlayNow").textContent = nowText;
  $("hkOverlayNextWrap").hidden = !ending;
  $("hkOverlayNextLabel").textContent = nextLabel;
  $("hkOverlayNext").textContent = nextText;
}
function seekTo(t) { window.KTV_MAIN?.seek?.(Math.max(0, t)); }

/* 播放一律使用主播放器 window.KTV_MAIN，不另建 YouTube 播放器 */
function loadSong(song, { autoplay = true } = {}) {
  S.nowPlaying = song; S.origId = song.videoId || null; S.backId = song.backingId || null;
  S.version = song.version === "back" && S.backId ? "back" : song.version === "orig" ? "orig" : (S.backId ? "back" : "orig");
  $("hkVerOrig")?.classList.toggle("active", S.version==="orig"); $("hkVerBack")?.classList.toggle("active", S.version==="back");
  if (window.KTV_MAIN) window.KTV_MAIN.playExternal({ ...song, version: S.version });
  else toast("主播放器尚未就緒，請稍候再點歌。");
  broadcast({ type: "now-playing", song: publicSong(song) });
  autoFetchLyrics(song);
  renderQueue();
}
function publicSong(s) { return s ? { id: s.id, title: s.title, artist: s.artist, category: s.category, videoId: s.videoId, backingId: s.backingId, playlistId: s.playlistId, note: s.note || "", version: s.version || (s.backingId ? "back" : "orig"), versions: s.versions || { mv: s.videoId||s.playlistId||null, karaoke: s.backingId||null } } : null; }
function onSongEnded() {
  if (S.scoring) stopScoring(true);
  const next = S.queue.shift();
  saveQueue();
  if (next) loadSong(next);
  else { S.nowPlaying = null; renderQueue(); }
}
function switchVersion(v) {
  S.version = v;
  $("hkVerOrig")?.classList.toggle("active", v === "orig");
  $("hkVerBack")?.classList.toggle("active", v === "back");
  window.KTV_MAIN?.switchVersion?.(v); // 主播放器自動對齊進度切換主唱/伴唱
}

/* ================= 曲庫 ================= */
async function buildLibrary() {
  const mine = store.get("mySongs", []);
  const seen = new Set();
  S.library = [...KTV_SONGS, ...mine].filter((s) => {
    const key = s.title + "|" + s.artist;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  $("hkLibInfo").textContent = `共 ${S.library.length} 首/清單（統一曲庫 ${KTV_SONGS.length} 首，已去重；國語／台語／粵語／英語分類；只收官方版，素人自彈自唱已移除；我的新增 ${mine.length}）`;
  renderCats(); renderSongs();
}
function categories() {
  const present = [...new Set(S.library.map((s) => s.category).filter(Boolean))];
  const langs = LANGUAGES.filter((l) => S.library.some((s) => langOf(s) === l));
  return ["全部", ...langs, ...categoryOrder.filter((c) => c !== "全部" && !LANGUAGES.includes(c) && present.includes(c))]
    .concat(present.filter((c) => !categoryOrder.includes(c)));
}
function artistTags() {
  const counts = {};
  S.library.forEach((s) => { if (s.artist) counts[s.artist] = (counts[s.artist] || 0) + 1; });
  return Object.keys(counts).sort((a, b) => a.localeCompare(b, "zh-TW")).map((n) => [n, counts[n]]);
}
function renderCats() {
  const toggle = `<span class="hk-catmode" role="group" aria-label="分類方式"><button type="button" class="hk-chip hk-mode ${S.catMode === "lang" ? "active" : ""}" data-catmode="lang" title="以國語／台語／粵語／英語標籤分類">語言分類</button><button type="button" class="hk-chip hk-mode ${S.catMode === "artist" ? "active" : ""}" data-catmode="artist" title="以歌手姓名標籤分類">歌手分類</button></span>`;
  $("hkCats").innerHTML = toggle + (S.catMode === "artist"
    ? `<button type="button" class="hk-chip ${S.catArtist === "全部歌手" ? "active" : ""}" data-artist="全部歌手">全部歌手</button>` +
      artistTags().map(([n, c]) => `<button type="button" class="hk-chip ${n === S.catArtist ? "active" : ""}" data-artist="${esc(n)}" title="${esc(n)}（${c} 首）">${esc(n)}</button>`).join("")
    : categories().map((c) =>
        `<button type="button" class="hk-chip ${c === S.category ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join(""));
  $("hkCats").querySelectorAll("[data-catmode]").forEach((b) => b.onclick = () => { S.catMode = b.dataset.catmode; renderCats(); renderSongs(); });
  $("hkCats").querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { S.category = b.dataset.cat; renderCats(); renderSongs(); });
  $("hkCats").querySelectorAll("[data-artist]").forEach((b) => b.onclick = () => { S.catArtist = b.dataset.artist; renderCats(); renderSongs(); });
  const vc=$("hkVerCats"); if(vc){vc.innerHTML=[["all","全部版本"],["dual","🎬🎤 雙版本"],["mv","🎬 官方MV版"],["karaoke","🎤 官方伴唱版"]].map(([v,n])=>`<button type="button" class="hk-chip ${v===S.verFilter?"active":""}" data-ver="${v}">${n}</button>`).join("");vc.querySelectorAll("[data-ver]").forEach(b=>b.onclick=()=>{S.verFilter=b.dataset.ver;renderCats();renderSongs();});}
}
function filteredSongs() {
  const q = $("hkSearch").value.trim().toLowerCase();
  return S.library.filter((s) =>
    (S.verFilter==="all" || (S.verFilter==="dual" ? s.videoId&&s.backingId : S.verFilter==="mv" ? s.videoId||s.playlistId : s.backingId)) &&
    (S.catMode === "artist" ? (S.catArtist === "全部歌手" || s.artist === S.catArtist)
      : (S.category === "全部" || (LANGUAGES.includes(S.category) ? langOf(s) === S.category : s.category === S.category))) &&
    (!q || s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q) || (s.category || "").includes(q) || langOf(s).includes(q)));
}
function renderSongs() {
  const list = filteredSongs().slice(0, 200);
  $("hkSongs").innerHTML = list.length ? list.map((s) => `
    <div class="hk-song"><div class="t"><b>${esc(s.title)}</b><small>${esc(s.artist)}・${esc(langOf(s))}・${esc(s.category)}・${hkVerBadge(s)}${s.note ? "・" + esc(s.note) : ""}</small></div>
    ${s.videoId?`<button type="button" class="hk-btn" data-queue="${esc(s.id)}" data-ver="orig">＋點歌MV版</button>`:""}${s.backingId?`<button type="button" class="hk-btn" data-queue="${esc(s.id)}" data-ver="back">＋點歌伴唱版</button>`:""}
    <button type="button" class="hk-btn primary" data-play="${esc(s.id)}">▶ 播放</button></div>`).join("")
    : `<p class="hk-note">找不到符合的歌曲，換個關鍵字，或在下方新增歌曲。</p>`;
  const byId = (id) => S.library.find((s) => s.id === id);
  $("hkSongs").querySelectorAll("[data-play]").forEach((b) => b.onclick = () => requestPlay(byId(b.dataset.play)));
  $("hkSongs").querySelectorAll("[data-queue]").forEach((b) => b.onclick = () => requestQueue({...byId(b.dataset.queue), version:b.dataset.ver}));
}

function renderPortraitQueue() {
  const list = $("ktvQueueBelowList"); if (!list) return;
  const q = window.KTV_MAIN?.queue?.() || S.queue || [];
  const cur = window.KTV_MAIN?.current?.() || S.nowPlaying;
  const info = $("ktvQueueBelowInfo");
  if (info) info.textContent = cur?.title ? `· 演唱中：${cur.title}` : "";
  const sig = JSON.stringify([cur?.title, q.map((x) => x.title + x.version)]);
  if (list.dataset.sig === sig) return; list.dataset.sig = sig;
  list.innerHTML = q.length ? q.map((x, i) => `<div class="hk-song"><div class="t"><b>${i + 1}. ${esc(x.title)}</b><small>${esc(x.artist || "")}・${hkVerLabel(x.version || (x.backingId ? "back" : "orig"), x)}</small></div><button type="button" class="hk-btn" data-pq-del="${i}" aria-label="移除待唱">✕</button></div>`).join("")
    : `<p class="ktv-queue-empty">尚無待唱歌曲。去曲庫點幾首歌，這裡會依序顯示待唱清單，唱完自動接下一首。</p>`;
  list.querySelectorAll("[data-pq-del]").forEach((b) => b.onclick = () => { window.KTV_MAIN?.removeQueue?.(+b.dataset.pqDel); setTimeout(renderQueue, 50); });
}
function saveQueue() { store.set("queue", S.queue); renderQueue(); broadcast({ type: "queue", queue: S.queue.map(publicSong), now: publicSong(S.nowPlaying) }); }
function renderQueue() {
  if (window.KTV_MAIN) S.queue = window.KTV_MAIN.queue();
  updateSongOverlay();
  const el = $("hkQueue"); if (!el) return;
  const badge = $("hkQueueBadge"); if (badge) { badge.textContent = S.queue.length ? String(S.queue.length) : ""; badge.hidden = !S.queue.length; badge.title = S.queue.length ? `待唱 ${S.queue.length} 首` : ""; }
  renderPortraitQueue();
  $("hkQueueInfo").textContent = S.nowPlaying ? `播放中：${S.nowPlaying.title}（${S.nowPlaying.artist}）` : "";
  el.innerHTML = S.queue.length ? S.queue.map((s, i) => `
    <div class="hk-song"><div class="t"><b>${i + 1}. ${esc(s.title)}</b><small>${esc(s.artist)}・${esc(s.category || "")}・${hkVerLabel(s.version || (s.backingId?"back":"orig"),s)}</small></div>
    <button type="button" class="hk-btn" data-up="${i}">↑</button>
    <button type="button" class="hk-btn" data-del="${i}">✕</button></div>`).join("")
    : `<p class="hk-note">佇列是空的，從曲庫點歌加入。</p>`;
  el.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { window.KTV_MAIN?.removeQueue?.(+b.dataset.del); renderQueue(); });
  el.querySelectorAll("[data-up]").forEach((b) => b.onclick = () => {
    const i = +b.dataset.up; if (i > 0) { [S.queue[i - 1], S.queue[i]] = [S.queue[i], S.queue[i - 1]]; saveQueue(); }
  });
}
// 手機（phone 角色）點歌：送給主機；主機直接執行
function requestQueue(song) {
  if (!song) return;
  if (S.role === "phone" && S.roomCode) { broadcast({ type: "request-queue", song: publicSong(song) }); toast(`已點歌：${song.title}（送往包廂主機）`); supabaseInsert(song); }
  else if (window.KTV_MAIN) { window.KTV_MAIN.enqueueExternal(song); renderQueue(); } else { S.queue.push(publicSong(song)); saveQueue(); }
}
function requestPlay(song) {
  if (!song) return;
  if (S.role === "phone" && S.roomCode) { broadcast({ type: "request-play", song: publicSong(song) }); toast(`已送出播放：${song.title}`); }
  else { loadSong(song); showHkView("main"); }
}


/* 歌詞自動匯入（多來源）：切歌時自動搜尋公開歌詞 API 並套用，不用手動貼。
   同步歌詞來源（免金鑰公開 API）：LRCLIB、AMLL TTML DB（api.amll.dev，CORS 全開放）、
   Lastwave Lyrics（clashgram.org，依其要求標示來源）。
   找不到同步歌詞時，改用純文字歌詞（LRCLIB/AMLL plainLyrics、Lyrics.ovh 公開 API）
   依歌曲長度估算時間軸套用，可用 ± 微調對齊。
   不爬取歌詞網站頁面、不繞過條款；YouTube 留言需 API key 不能放公開網頁，留言解析保留為備援。 */
export function plainToEstimatedLrc(plain, durationSec, title = "", artist = "") {
  const rawLines = String(plain || "").split(/\r?\n/).map((s) => s.trim())
    .filter((s) => !/^\[.*\]$/.test(s));
  const lines = [], breaksBefore = [];
  let pendingBreak = false;
  for (const s of rawLines) {
    if (!s) { pendingBreak = true; continue; }
    lines.push(s); breaksBefore.push(pendingBreak && lines.length > 1); pendingBreak = false;
  }
  if (lines.length < 4) return "";
  const dur = durationSec > 60 ? durationSec : 240;
  const start = Math.min(15, Math.max(6, dur * 0.05)), end = Math.max(start + 30, dur - 10);
  // 段落空行＝間奏，額外加權重讓時間軸在段落間停頓，不再全曲均速攤平
  const weights = lines.map((s, i) => Math.max(6, Math.min(20, s.length)) + (breaksBefore[i + 1] ? 14 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  const fmt = (sec) => `[${String(Math.floor(sec / 60)).padStart(2, "0")}:${(sec % 60).toFixed(2).padStart(5, "0")}]`;
  const out = [`[ti:${title}]`, `[ar:${artist}]`, "[by:純文字歌詞估算時間軸，可用微調對齊]"];
  lines.forEach((line, i) => { out.push(fmt(t) + line); t += ((end - start) * weights[i]) / total; });
  return out.join("\n");
}

/* ===== 歌詞 Google 翻譯繁體中文＋調整秒數存資料庫（2027-01-03）=====
   所有引用進來的歌詞（自動匯入／貼上／.lrc 檔／留言解析）都先送 Google 翻譯
   (translate.googleapis.com，免金鑰) 翻成繁體中文 (zh-TW)，時間戳原位保留，
   再套用導唱；翻譯失敗時保留原文並提示，不中斷唱歌。
   使用者調整秒數後，歌詞連同調整後時間軸自動存入 Supabase 資料庫
   (ktv_songs.lrc，append-only 新版本)；下次切到這首歌優先讀資料庫最新版，
   偏移歸零不重複套用。 */
async function googleTranslateBatch(texts) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-TW&dt=t", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams({ q: texts.join("\n") }),
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const joined = (data?.[0] || []).map((seg) => seg?.[0] || "").join("");
    const parts = joined.split("\n");
    if (parts.length === texts.length) return parts;
    // 行數對不起來時逐行翻，確保不錯位
    const out = [];
    for (const t of texts) out.push((await googleTranslateBatch([t]))[0] ?? t);
    return out;
  } finally { clearTimeout(timer); }
}
export async function translateTextsToZhTw(texts) {
  const uniq = [...new Set((texts || []).map((t) => String(t || "").trim()).filter((t) => t && /[\p{L}]/u.test(t)))];
  const map = new Map();
  let failed = false;
  let chunk = [], chars = 0;
  const flush = async () => {
    if (!chunk.length) return;
    try {
      const out = await googleTranslateBatch(chunk);
      chunk.forEach((t, i) => map.set(t, (out[i] || t).trim() || t));
    } catch { failed = true; chunk.forEach((t) => map.set(t, t)); }
    chunk = []; chars = 0;
  };
  for (const t of uniq) {
    if (chunk.length >= 12 || chars + t.length > 1200) await flush();
    chunk.push(t); chars += t.length + 1;
  }
  await flush();
  return { map, failed };
}
export async function translateLrcToZhTw(text) {
  const rows = splitLrcLines(text);
  const { map, failed } = await translateTextsToZhTw(rows.filter((r) => r.kind === "lyric").map((r) => r.text));
  return { lrc: joinLrcLines(rows, map), failed };
}
async function applyTranslatedLrc(text, source = "") {
  const info = $("hkAutoLrcInfo");
  if (info) info.textContent = "🌐 Google 翻譯繁體中文中…";
  const { lrc, failed } = await translateLrcToZhTw(text);
  S.currentLrc = lrc; S.currentLrcSource = source; S._lyricsSavedSig = "";
  const ta = $("hkLrcText"); if (ta) ta.value = lrc;
  applyLrc(lrc);
  if (info) info.textContent = failed
    ? "⚠️ Google 翻譯暫時失敗，先以原文引用歌詞；網路恢復後按「自動找歌詞匯入」重試。"
    : `✅ 歌詞已用 Google 翻譯成繁體中文並引用${source ? "（" + source + "）" : ""}；調整秒數後會自動存入資料庫。`;
  return { lrc, failed };
}
function lyricsDbSong(song) {
  const cur = song || window.KTV_MAIN?.current?.() || S.nowPlaying || {};
  return {
    title: cur.title || "", artist: cur.artist || "",
    language: cur.lang || cur.language || null,
    youtube_id: cur.videoId || cur.backingId || cur.youtube_id || null,
    _ids: [cur.videoId, cur.backingId].filter(Boolean),
  };
}
export async function saveLyricsToDb({ title, artist, language, youtube_id, lrc }) {
  if (!title || !lrc || !window.KtvDb?.saveLyrics) return false;
  await window.KtvDb.saveLyrics({ title, artist: artist || null, language: language || null, youtube_id: youtube_id || null, lrc });
  return true;
}
async function loadLyricsFromDb(song) {
  if (!window.KtvDb?.getLatestLyrics) return null;
  const info = lyricsDbSong(song);
  try {
    for (const id of info._ids) {
      const row = await window.KtvDb.getLatestLyrics({ youtube_id: id });
      if (row?.lrc && parseLRC(row.lrc).lines.length >= 4) return row;
    }
    if (info.title) {
      const row = await window.KtvDb.getLatestLyrics({ title: info.title, artist: info.artist });
      if (row?.lrc && parseLRC(row.lrc).lines.length >= 4) return row;
    }
  } catch (e) { console.warn("[karaoke] 資料庫歌詞讀取失敗", e); }
  return null;
}
function scheduleSaveAdjustedLyrics() {
  clearTimeout(S._lyricsSaveTimer);
  S._lyricsSaveTimer = setTimeout(saveAdjustedLyrics, 900); // 連按微調只存最後一次
}
async function saveAdjustedLyrics() {
  const song = window.KTV_MAIN?.current?.() || S.nowPlaying;
  const lrc = S.currentLrc || $("hkLrcText")?.value || "";
  if (!song?.title || !parseLRC(lrc).lines.length) return;
  const off = Math.round(S.offset * 10) / 10;
  const baked = shiftLrcOffset(lrc, off);
  const sig = (song.videoId || song.backingId || song.title) + "|" + off + "|" + baked.length;
  if (sig === S._lyricsSavedSig) return;
  const info = $("hkAutoLrcInfo");
  try {
    const ok = await saveLyricsToDb({ ...lyricsDbSong(song), lrc: baked });
    if (!ok) { if (info) info.textContent = "⚠️ 資料庫未連線，調整後歌詞先存本機，連線後再微調一次即可存入資料庫。"; return; }
    S._lyricsSavedSig = sig;
    // 本機快取同步為資料庫版、偏移歸零，下次讀回不重複套用調整秒數
    const key = "autoLrc4-" + (song.videoId || song.backingId || song.title + "|" + (song.artist || ""));
    store.set(key, { lrc: baked, source: "資料庫（已調整秒數）", kind: "db-adjusted" });
    store.set(offsetKeyOf(song), 0);
    if (info) info.textContent = `☁️ 調整後歌詞已存入資料庫：《${song.title}》偏移 ${off >= 0 ? "+" : ""}${off.toFixed(1)} 秒，下次自動引用。`;
    toast("☁️ 調整後歌詞已存入資料庫");
  } catch (e) {
    console.warn("[karaoke] 調整後歌詞存入資料庫失敗", e);
    if (info) info.textContent = "⚠️ 調整後歌詞存入資料庫失敗（網路），先存本機，稍後再微調一次重存。";
  }
}

let autoLrcToken = 0;
async function autoFetchLyrics(song, force = false) {
  const info = $("hkAutoLrcInfo");
  if (!song?.title) return;
  const key = "autoLrc4-" + (song.videoId || song.backingId || song.title + "|" + (song.artist || ""));
  const token = ++autoLrcToken;
  // v43 緩衝修復：切歌瞬間影片正緩衝，歌詞搜尋＋翻譯會搶手機頻寬
  // 讓影片更卡（v42 換歌詞快取版號後每首都要重搜，更明顯）。快取
  // 歌詞立刻套用；需連網搜尋時延後 15 秒等影片播順，且三來源改
  // 依序查詢、找到可用同步歌詞就停，不再三路並行搶頻寬
  // （手動按自動找歌詞 force 時不延後）。
  if (!force) {
    const cached0 = store.get(key, null);
    if (cached0?.lrc) {
      S.currentLrc = cached0.lrc; S.currentLrcSource = cached0.source || "";
      applyLrc(cached0.lrc);
      const ta0 = $("hkLrcText"); if (ta0) ta0.value = cached0.lrc;
      if (info) info.textContent = `✅ 已自動匯入歌詞（快取・繁體中文・${cached0.source || "公開歌詞來源"}）：${song.title}`;
      return;
    }
    await new Promise((r) => setTimeout(r, 15000));
    if (token !== autoLrcToken) return;
  }
  // 優先引用資料庫中已調整秒數的歌詞（存入時已是 Google 翻譯繁體中文）
  const dbRow = await loadLyricsFromDb(song);
  if (token !== autoLrcToken) return;
  if (dbRow?.lrc) {
    S.offset = 0; const ov = $("hkOffsetVal"); if (ov) ov.textContent = "0.0";
    store.set(offsetKeyOf(song), 0);
    S.currentLrc = dbRow.lrc; S.currentLrcSource = "資料庫（已調整秒數）"; S._lyricsSavedSig = "";
    const ta = $("hkLrcText"); if (ta) ta.value = dbRow.lrc;
    applyLrc(dbRow.lrc);
    if (info) info.textContent = `☁️ 已引用資料庫歌詞（繁體中文・秒數已調整）：${song.title}`;
    return;
  }
  if (!force) {
    const cached = store.get(key, null);
    if (cached?.lrc) { S.currentLrc = cached.lrc; S.currentLrcSource = cached.source || ""; applyLrc(cached.lrc); const ta = $("hkLrcText"); if (ta) ta.value = cached.lrc; if (info) info.textContent = `✅ 已自動匯入歌詞（快取・繁體中文・${cached.source || "公開歌詞來源"}）：${song.title}`; return; }
  }
  if (info) info.textContent = `🤖 自動搜尋歌詞中（LRCLIB／AMLL／Lastwave／Lyrics.ovh）：${song.artist || ""} ${song.title}…`;
  const clean = (s) => String(s || "").replace(/\(.*?\)|（.*?）|\[.*?\]/g, "").replace(/\b(feat\.?|ft\.?)\b.*$/i, "").trim();
  // 繁簡對照（僅供比對評分，避免繁體歌名對不到簡體資料庫）
  const T2S = { "髮":"发","愛":"爱","國":"国","語":"语","臺":"台","灣":"湾","們":"们","這":"这","裡":"里","麼":"么","為":"为","來":"来","時":"时","會":"会","過":"过","還":"还","麼":"么","點":"点","開":"开","關":"关","聽":"听","說":"说","話":"话","夢":"梦","淚":"泪","傷":"伤","離":"离","別":"别","遠":"远","邊":"边","風":"风","雲":"云","月":"月","長":"长","門":"门","問":"问","間":"间","陽":"阳","陰":"阴","誰":"谁","讓":"让","給":"给","對":"对","應":"应","當":"当","從":"从","後":"后","裡":"里","無":"无","萬":"万","與":"与","東":"东","車":"车","馬":"马","龍":"龙","鳳":"凤","書":"书","畫":"画","樂":"乐","歡":"欢","慶":"庆","歲":"岁","廣":"广","場":"场","裡":"里","寶":"宝","貝":"贝","實":"实","現":"现","發":"发","達":"达","進":"进","選":"选","邊":"边","還":"还","這":"这","進":"进","遠":"远","運":"运","過":"过","道":"道","達":"达","邊":"边" };
  const norm = (s) => clean(s).toLowerCase().split("").map((c) => T2S[c] || c).join("").replace(/[\s\-_·・,，。!！?？'"&＆、/]/g, "");
  const title = clean(song.title), artist = clean((song.artist || "").split(/[、,&＆/]/)[0]);
  const dur = getDuration();
  const scoreOf = (x) => {
    let sc = 0;
    const xt = norm(x.trackName || x.name || ""), st = norm(title);
    if (xt && xt === st) sc += 50; else if (xt && st && (xt.includes(st) || st.includes(xt))) sc += 25;
    const xa = norm(x.artistName || ""), sa = norm(artist);
    if (sa && xa && (xa.includes(sa) || sa.includes(xa))) sc += 30;
    if (dur > 30 && x.duration) sc -= Math.min(70, Math.abs(x.duration - dur) * 2); // 版本長度差越多扣越重，避免抓到不同前奏的版本
    return sc;
  };
  const fetchJson = async (url, headers = {}) => {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 9000);
    try {
      const res = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: ctl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  };
  const q1 = new URLSearchParams({ track_name: title, artist_name: artist });
  const sources = [
    { name: "LRCLIB 同步歌詞", url: "https://lrclib.net/api/search?" + q1 },
    { name: "AMLL TTML DB 同步歌詞", url: "https://api.amll.dev/v1/lrclib/search?" + new URLSearchParams({ track_name: title, artist_name: artist, pageSize: "20" }) },
    { name: "Lastwave Lyrics 同步歌詞（clashgram.org）", url: "https://clashgram.org/api/search?" + q1, headers: { "X-Client-ID": "haochang-ktv" } },
  ];
  try {
    const candidates = [];
    for (const s of sources) {
      try {
        const value = await fetchJson(s.url, s.headers);
        if (token !== autoLrcToken) return;
        if (Array.isArray(value)) for (const x of value) candidates.push({ x, source: s.name, sc: scoreOf(x) });
      } catch { /* 單一來源失敗就查下一個 */ }
      // 已有高分同步歌詞就不必再查其他來源，省頻寬給影片
      if (candidates.some((c) => c.x.syncedLyrics && c.sc >= 60)) break;
    }
    if (token !== autoLrcToken) return;
    const synced = candidates.filter((c) => c.x.syncedLyrics && parseLRC(c.x.syncedLyrics).lines.length >= 4)
      .filter((c) => !(dur > 30 && c.x.duration && Math.abs(c.x.duration - dur) > 25))
      .sort((a, b) => b.sc - a.sc);
    if (synced.length && synced[0].sc >= 40) {
      const best = synced[0];
      const { lrc } = await applyTranslatedLrc(best.x.syncedLyrics, best.source);
      if (token !== autoLrcToken) return;
      store.set(key, { lrc, source: best.source, kind: "synced" });
      if (info) info.textContent = `✅ 已自動匯入歌詞並翻成繁體中文：${best.x.artistName || artist}《${best.x.trackName || title}》（${best.source}）`;
      return;
    }
    // 純文字歌詞備援：先用已查到的 plainLyrics（需歌名+歌手高分比對），再查 Lyrics.ovh
    let plain = "", plainSource = "";
    const plains = candidates.filter((c) => c.x.plainLyrics && c.sc >= 50).sort((a, b) => b.sc - a.sc);
    if (plains.length) { plain = plains[0].x.plainLyrics; plainSource = plains[0].source.replace("同步歌詞", "純文字歌詞"); }
    if (!plain && artist) {
      try {
        const ovh = await fetchJson(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`);
        if (token !== autoLrcToken) return;
        if (ovh?.lyrics) { plain = ovh.lyrics; plainSource = "Lyrics.ovh 純文字歌詞"; }
      } catch { /* 來源失敗就往下走備援提示 */ }
    }
    if (plain) {
      const est = plainToEstimatedLrc(plain, dur, title, artist);
      if (est) {
        const { lrc } = await applyTranslatedLrc(est, plainSource + "（估算時間軸）");
        if (token !== autoLrcToken) return;
        store.set(key, { lrc, source: plainSource + "（估算時間軸）", kind: "plain-estimated" });
        if (info) info.textContent = `✅ 已自動匯入歌詞並翻成繁體中文：${artist}《${title}》（${plainSource}，時間軸為估算，可用下方 ± 微調，調整後自動存入資料庫）`;
        return;
      }
    }
    if (info) info.textContent = `⚠️ 多來源都找不到《${title}》歌詞，可用下方留言解析備援，或按「自動找歌詞匯入」重試。`;
  } catch (e) {
    if (info) info.textContent = "⚠️ 歌詞自動搜尋失敗（網路或來源限制），可用下方留言解析備援。";
  }
}

/* ================= LRC 字幕導唱 ================= */
function applyLrc(text) {
  const aligned = alignLrcToDuration(parseLRC(text), getDuration());
  S.lrc = aligned.parsed; S._lrcScaled = aligned.scaled; S._lrcAlignChecked = getDuration() > 60;
  S.curLine = -1;
  toast(S.lrc.lines.length ? `歌詞已載入：${S.lrc.lines.length} 行${S.lrc.meta.ti ? "（" + S.lrc.meta.ti + "）" : ""}` : "⚠️ 解析不到 LRC 時間軸，請確認格式如 [00:12.00]歌詞");
  renderLyrics(getTime(), true);
}
function renderLyrics(t, force = false) {
  const lines = S.lrc.lines;
  const lineEl = $("hkLine"), nextEl = $("hkNext");
  if (nextEl) { nextEl.textContent = ""; nextEl.style.display = "none"; } /* 只顯示一行，不再上下兩行同一句 */
  if (!lines.length) { if (force) lineEl.textContent = "尚未載入歌詞（右側貼上 LRC）"; return; }
  const tt = t - S.offset;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) { if (tt >= lines[i].start) idx = i; else break; }
  const idxEff = Math.max(0, idx);
  if (idx !== S.curLine || force) {
    S.curLine = idx;
    const cur = lines[idxEff];
    const stageW = $("hkLyricsOverlay")?.clientWidth || window.innerWidth || 390;
    const tv = document.body.classList.contains("hk-tv");
    const landscape = (window.innerWidth > window.innerHeight && window.innerHeight <= 520) || document.querySelector("#theater.landscapeFake");
    let size = Math.min(S.font, Math.max(17, stageW * (tv ? 0.045 : 0.052)));
    if (landscape && !tv) size = Math.min(size, 19);
    const longest = Math.max(cur.text.length, 1);
    if (longest > 13) size = Math.max(15, size * 13 / longest);
    lineEl.style.fontSize = Math.round(size) + "px";
    lineEl.classList.remove("hk-next");
    /* 單行白字歌詞＋小圓點：圓點直接貼在原本文字上，唱到哪個字就移到哪個字，不做藍色覆蓋、不另成一行 */
    lineEl.style.color = S.unsung || "#ffffff";
    lineEl.innerHTML = `<span class="hk-guide-dot" id="hkGuideDot" aria-hidden="true"></span>` +
      (cur.words.map((w, i) => `<span class="w" data-w="${i}">${esc(w.text)}</span>`).join("") || `<span class="w" data-w="0">${esc(cur.text)}</span>`);
    const dot0 = lineEl.querySelector(".hk-guide-dot");
    if (dot0) dot0.style.background = S.sung || "#00d4ff";
  }
  const cur = lines[idxEff];
  if (!cur) return;
  const spans = lineEl.querySelectorAll(".w");
  const dot = lineEl.querySelector(".hk-guide-dot");
  if (dot && spans.length) {
    /* 找目前唱到的字：圓點圓心落在該字字頂、隨字內進度在字上滑動，與白字貼合不分開 */
    let wi = 0;
    for (let i = 0; i < cur.words.length; i++) { if (tt >= cur.words[i].start) wi = i; else break; }
    const w = cur.words[Math.min(wi, cur.words.length - 1)] || cur;
    const el = spans[Math.min(wi, spans.length - 1)];
    if (el) {
      const p = Math.max(0, Math.min(1, (tt - w.start) / Math.max(0.05, (w.end ?? cur.end) - w.start)));
      dot.style.background = S.sung || "#00d4ff";
      dot.style.left = (el.offsetLeft + el.offsetWidth * p) + "px";
      dot.style.top = el.offsetTop + "px"; /* translate(-50%,-50%) 使圓心正落在白字字頂上 */
      dot.style.opacity = tt < cur.start ? "0.35" : "1";
    }
  }
  const lp = Math.max(0, Math.min(1, (tt - cur.start) / Math.max(0.1, cur.end - cur.start))) * 100;
  const bar = $("hkLineBar"); if (bar) bar.style.width = lp + "%";
}

/* ================= 本機音檔去人聲（Web Audio 聲道相消） ================= */
function ensureAudioCtx() {
  if (!S.audioCtx) S.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (S.audioCtx.state === "suspended") S.audioCtx.resume();
  return S.audioCtx;
}
function setupLocalGraph() {
  const ctx = ensureAudioCtx();
  if (S.mediaSrc) return;
  const audio = $("hkAudio"); if (!audio) return;
  S.mediaSrc = ctx.createMediaElementSource(audio);
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const g = {};
  for (const k of ["LtoL", "RtoL", "LtoR", "RtoR"]) { g[k] = ctx.createGain(); g[k].connect(merger, 0, k.endsWith("toL") ? 0 : 1); }
  S.mediaSrc.connect(splitter);
  splitter.connect(g.LtoL, 0); splitter.connect(g.LtoR, 0);
  splitter.connect(g.RtoL, 1); splitter.connect(g.RtoR, 1);
  merger.connect(ctx.destination);
  S.gains = g;
  setVocalMode(S.vocalMode);
}
function setVocalMode(mode) {
  S.vocalMode = mode;
  document.querySelectorAll("[data-hk-mode]").forEach((b) => b.classList.toggle("active", b.dataset.hkMode === mode));
  if (!S.gains) return;
  const v = { original: [1, 0, 0, 1], cut: [0.7, -0.7, 0.7, -0.7], center: [0.5, 0.5, 0.5, 0.5] }[mode];
  const t = S.audioCtx.currentTime;
  ["LtoL", "RtoL", "LtoR", "RtoR"].forEach((k, i) => S.gains[k].gain.setTargetAtTime(v[i], t, 0.03));
  if (mode === "cut") toast("去人聲 L−R 已開啟：中央人聲相消（殘響與合聲可能仍在，立體聲伴奏會變單聲道）。");
}

/* ================= 麥克風音高偵測 ================= */
async function toggleMic() {
  if (S.micStream) { stopMic(); return; }
  try {
    const ctx = ensureAudioCtx();
    S.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const src = ctx.createMediaStreamSource(S.micStream);
    S.micAnalyser = ctx.createAnalyser();
    S.micAnalyser.fftSize = 4096;
    S.pitchBuf = new Float32Array(S.micAnalyser.fftSize);
    S.micGain = ctx.createGain();
    S.micGain.gain.value = Number($("hkMicVol").value) / 100 * 0.8;
    src.connect(S.micAnalyser);
    S.micAnalyser.connect(S.micGain).connect(ctx.destination);
    $("hkMicBtn").textContent = "🔇 關閉麥克風";
    $("hkMicInfo").textContent = "麥克風開啟：對著麥克風唱，音高曲線與評分即時更新。";
  } catch (e) {
    toast("⚠️ 無法開啟麥克風：" + (e?.message || e) + "（請允許瀏覽器麥克風權限，需 HTTPS 或 localhost）");
  }
}
function stopMic() {
  S.micStream?.getTracks().forEach((t) => t.stop());
  S.micStream = null; S.micAnalyser = null; S.smoothMidi = null;
  $("hkMicBtn").textContent = "🎤 開啟麥克風";
  $("hkNoteNow").textContent = "—";
}
function samplePitch(now) {
  if (!S.micAnalyser) return null;
  S.micAnalyser.getFloatTimeDomainData(S.pitchBuf);
  const { freq, clarity } = detectPitch(S.pitchBuf, S.audioCtx.sampleRate);
  if (!freq || clarity < 0.55) { S.lastVoiced = false; return null; }
  let midi = freqToMidi(freq);
  // 中值平滑抑制跳音
  S.smoothMidi = S.smoothMidi == null ? midi : S.smoothMidi * 0.55 + midi * 0.45;
  if (Math.abs(midi - S.smoothMidi) > 6) S.smoothMidi = midi; // 真的大跳音直接跟上
  midi = S.smoothMidi;
  S.pitchHistory.push({ t: now, midi });
  while (S.pitchHistory.length && S.pitchHistory[0].t < now - 9) S.pitchHistory.shift();
  return { freq, midi };
}
function targetMidiAt(t) {
  const mode = $("hkTargetMode").value;
  if (mode === "reference") return nameToMidi($("hkRefNote").value);
  if (mode === "melody") {
    const start = parseFloat($("hkMelodyStart").value) || 0;
    const beat = (t - start) * S.bpm / 60;
    const n = S.melody.notes.find((x) => beat >= x.startBeat && beat < x.startBeat + x.beats);
    return n ? n.midi : null;
  }
  return null;
}

/* ================= 音高橫線圖 ================= */
function drawPitch(now, cur) {
  const cv = $("hkPitch"); if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const win = 8; // 顯示最近 8 秒
  const t0 = now - win + 1.5;
  const target = targetMidiAt(now);
  const center = Math.round(target ?? cur?.midi ?? 60);
  const lo = center - 12, hi = center + 12;
  const x = (t) => ((t - t0) / win) * W;
  const y = (m) => H - ((m - lo) / (hi - lo)) * H;
  // 半音格線 + C 音標籤
  c.font = "10px system-ui";
  // 只顯示必要線條：目標音高線、演唱曲線、現在時間線
  // 目標音高橫線（旋律段落或參考音）＋ ±50 cents 容許帶
  const mode = $("hkTargetMode").value;
  c.lineCap = "round";
  if (mode === "melody") {
    const start = parseFloat($("hkMelodyStart").value) || 0;
    for (const n of S.melody.notes) {
      const a = start + n.startBeat * 60 / S.bpm, b = start + (n.startBeat + n.beats) * 60 / S.bpm;
      if (b < t0 || a > t0 + win) continue;
      c.strokeStyle = "#ffb340"; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x(Math.max(a, t0)), y(n.midi)); c.lineTo(x(Math.min(b, t0 + win)), y(n.midi)); c.stroke();
    }
  } else if (mode === "reference" && target != null) {
    c.strokeStyle = "#ffb340"; c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, y(target)); c.lineTo(W, y(target)); c.stroke();
  }
  // 現在時間線
  c.strokeStyle = "#ff5d8f"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x(now), 0); c.lineTo(x(now), H); c.stroke();
  // 演唱音高曲線
  c.strokeStyle = "#4dd0e1"; c.lineWidth = 3; c.beginPath();
  let started = false, prevT = 0;
  for (const p of S.pitchHistory) {
    if (p.t - prevT > 0.35) started = false;
    if (!started) { c.moveTo(x(p.t), y(p.midi)); started = true; }
    else c.lineTo(x(p.t), y(p.midi));
    prevT = p.t;
  }
  c.stroke();
  if (cur) { c.fillStyle = "#4dd0e1"; c.beginPath(); c.arc(x(now), y(cur.midi), 6, 0, 7); c.fill(); }
}

/* ================= 節拍 ================= */
function renderBeatDots() {
  $("hkBeats").innerHTML = `<span class="hk-note">節拍 ${S.bpm} BPM</span>` +
    [0, 1, 2, 3].map((i) => `<span class="hk-dot ${i === 0 ? "bar" : ""}" data-beat="${i}"></span>`).join("");
}
function updateBeat(t) {
  const phase = (t - S.beatOffset) * S.bpm / 60;
  const idx = Math.floor(phase);
  const frac = phase - idx;
  $("hkBeatBar").style.width = (frac * 100) + "%";
  if (idx !== S.lastBeat) {
    S.lastBeat = idx;
    const active = ((idx % 4) + 4) % 4;
    document.querySelectorAll("[data-beat]").forEach((d) => d.classList.toggle("on", +d.dataset.beat === active));
  }
}

/* ================= 評分 ================= */
function startScoring() {
  if (!S.micStream) { toast("請先開啟麥克風再開始評分。"); toggleMic(); }
  S.scoring = {
    startedAt: getTime(), pitchSum: 0, pitchN: 0, centsAbsSum: 0,
    centsSeries: [], onsets: [], rhythmSum: 0,
    targetTime: 0, voicedTargetTime: 0, lastSampleAt: performance.now(), bestStreak: 0, streak: 0,
  };
  $("hkScoreStart").disabled = true; $("hkScoreStop").disabled = false;
  $("hkScoreCard").hidden = true;
  toast("評分開始：跟著橫線唱，節拍點閃爍時對拍。");
}
function sampleScoring(t, cur) {
  const sc = S.scoring; if (!sc) return;
  const nowMs = performance.now();
  const dt = Math.min(0.2, (nowMs - sc.lastSampleAt) / 1000);
  sc.lastSampleAt = nowMs;
  const target = targetMidiAt(t);
  if (target != null) { sc.targetTime += dt; if (cur) sc.voicedTargetTime += dt; }
  // 起音偵測（節拍評分）：無聲→有聲
  if (cur && !S.lastVoiced && nowMs - S.lastOnsetAt > 280) {
    S.lastOnsetAt = nowMs;
    const beatDur = 60 / S.bpm;
    const pos = ((t - S.beatOffset) % beatDur + beatDur) % beatDur;
    const errMs = Math.min(pos, beatDur - pos) * 1000;
    sc.onsets.push(errMs);
    sc.rhythmSum += Math.max(0, 100 - errMs / 3);
  }
  S.lastVoiced = !!cur;
  if (!cur) { sc.streak = 0; return; }
  const ref = target ?? Math.round(cur.midi);
  const cents = (cur.midi - ref) * 100;
  sc.pitchSum += scoreFromCents(cents); sc.pitchN++;
  sc.centsAbsSum += Math.abs(cents);
  sc.centsSeries.push(cents);
  if (Math.abs(cents) <= 50) { sc.streak++; sc.bestStreak = Math.max(sc.bestStreak, sc.streak); }
  else sc.streak = 0;
  const live = computeScore(sc);
  if (live) $("hkLiveScore").textContent = Math.round(live.total);
}
function computeScore(sc) {
  if (!sc || sc.pitchN < 10) return null;
  const pitch = sc.pitchSum / sc.pitchN;
  let jitter = 0;
  for (let i = 1; i < sc.centsSeries.length; i++) jitter += Math.abs(sc.centsSeries[i] - sc.centsSeries[i - 1]);
  jitter = sc.centsSeries.length > 1 ? jitter / (sc.centsSeries.length - 1) : 0;
  const stability = Math.max(0, Math.min(100, 100 - jitter * 1.6));
  const rhythm = sc.onsets.length >= 3 ? sc.rhythmSum / sc.onsets.length : null;
  const coverage = sc.targetTime > 3 ? Math.min(100, sc.voicedTargetTime / sc.targetTime * 100) : null;
  const parts = [[pitch, .45], [rhythm, .25], [stability, .20], [coverage, .10]].filter(([v]) => v != null);
  const total = parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0);
  return { total, pitch, rhythm, stability, coverage, jitter,
    avgCents: sc.centsAbsSum / sc.pitchN, onsets: sc.onsets.length, bestStreak: sc.bestStreak };
}
function stopScoring(auto = false) {
  const sc = S.scoring; S.scoring = null;
  $("hkScoreStart").disabled = false; $("hkScoreStop").disabled = true;
  const r = computeScore(sc);
  const card = $("hkScoreCard");
  card.hidden = false;
  if (!r) { $("hkScoreBody").innerHTML = `<p class="hk-note">資料不足：請開啟麥克風並至少唱約 5 秒再結算。</p>`; return; }
  const grade = gradeForScore(r.total);
  const cell = (label, v, extra = "") => `<div class="cell"><div class="hk-note">${label}</div>
    <div class="hk-big">${v == null ? "—" : Math.round(v)}</div>
    ${v == null ? `<div class="hk-note">${extra}</div>` : `<div class="hk-bar"><i style="width:${Math.round(v)}%"></i></div>`}</div>`;
  $("hkScoreBody").innerHTML = `
    <div style="text-align:center"><div class="hk-grade">${grade}</div>
    <div class="hk-big">${Math.round(r.total)} 分</div>
    <p class="hk-note">${auto ? "歌曲結束自動結算" : "手動結算"}・平均音準偏差 ${Math.round(r.avgCents)} cents・起音 ${r.onsets} 次・最佳連續準音 ${r.bestStreak} 取樣</p></div>
    <div class="hk-score">
      ${cell("🎯 音準", r.pitch)}${cell("🥁 節拍", r.rhythm, "起音太少未計")}
      ${cell("〰️ 穩定度", r.stability)}${cell("🎤 覆蓋率", r.coverage, "無目標旋律未計")}
    </div>
    <p class="hk-note">${grade === "S" ? "歌手級表現！" : grade === "A" ? "非常穩，接近原唱。" : grade === "B" ? "不錯，看橫線微調音準與對拍會更好。" : "多跟著節拍點與橫線練習，先求唱準再求大聲。"}</p>`;
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/* ================= 包廂（電視投影／手機點歌） ================= */
// 同裝置/同瀏覽器：BroadcastChannel + localStorage 即時同步。
// 跨裝置：需後端（見 KARAOKE.md 的 Supabase 方案）；若頁面設定
// window.HAOCHANG_SUPABASE = { url, anonKey }，手機點歌會另外寫入 Supabase。
function roomUrl(role) {
  const u = new URL(location.href);
  u.searchParams.set("karaoke-room", S.roomCode);
  u.searchParams.set("karaoke-role", role);
  return u.toString();
}
function broadcast(msg) {
  if (!S.roomCode) return;
  msg.room = S.roomCode; msg.from = S.role; msg.at = Date.now();
  try { S.channel?.postMessage(msg); } catch {}
  try { localStorage.setItem("hk-room-" + S.roomCode, JSON.stringify(msg)); } catch {}
}
function joinRoom(code, role) {
  closeRoomPeer();
  S.roomCode = code; S.role = role;
  try { S.channel?.close(); } catch {}
  if ("BroadcastChannel" in window) {
    S.channel = new BroadcastChannel("haochang-karaoke-" + code);
    S.channel.onmessage = (e) => onRoomMessage(e.data);
  }
  connectRoomPeer();
  renderRoom();
}
function onRoomMessage(msg) {
  if (!msg || msg.room !== S.roomCode || msg.from === S.role) return;
  if (msg.type === "reaction") { showRoomReaction(msg.kind, msg.name || "來賓", msg.id); return; }
  if (S.role !== "phone") { // 主機/電視接收手機請求
    if (msg.type === "request-queue" && msg.song) { S.queue.push(msg.song); saveQueue(); toast(`📱 手機點歌：${msg.song.title}`); }
    if (msg.type === "request-play" && msg.song) loadSong(msg.song);
    if (msg.type === "control" && msg.action === "skip") onSongEnded();
  } else { // 手機接收主機狀態
    if (msg.type === "queue") { S.queue = msg.queue || []; S.nowPlaying = msg.now || S.nowPlaying; renderQueue(); }
    if (msg.type === "now-playing") { S.nowPlaying = msg.song; renderQueue(); }
  }
}
if (typeof window !== "undefined") window.addEventListener("storage", (e) => {
  if (!S.roomCode || e.key !== "hk-room-" + S.roomCode || !e.newValue) return;
  try { onRoomMessage(JSON.parse(e.newValue)); } catch {}
});
async function supabaseInsert(song) {
  const cfg = window.HAOCHANG_SUPABASE;
  if (!cfg?.url || !cfg?.anonKey || !S.roomCode) return;
  try {
    await fetch(cfg.url.replace(/\/$/, "") + "/rest/v1/queue_items", {
      method: "POST",
      headers: { apikey: cfg.anonKey, Authorization: "Bearer " + cfg.anonKey, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ room_code: S.roomCode, title: song.title, artist: song.artist, video_id: song.videoId || null, playlist_id: song.playlistId || null }),
    });
  } catch (e) { console.warn("[karaoke] Supabase 寫入失敗", e); }
}
/* 包廂小動畫＋來賓麥克風合唱：PeerJS 跨裝置即時傳送；同瀏覽器另用 BroadcastChannel 備援 */
const ROOM_REACTIONS = ["like", "fireworks", "confetti", "clap"];
function showRoomReaction(kind, name = "來賓", id = "") {
  if (!ROOM_REACTIONS.includes(kind)) return;
  if (id) {
    if (S._reactionIds.has(id)) return;
    S._reactionIds.add(id);
    if (S._reactionIds.size > 80) S._reactionIds = new Set([...S._reactionIds].slice(-40));
  }
  if (window.KTV_REACTION) window.KTV_REACTION(kind, name);
  else toast({ like: "👍", fireworks: "🎆", confetti: "🎉", clap: "👏" }[kind] + " " + name);
}
function updateRoomSocialUI() {
  const bar = $("ktvRoomSocial"), mic = $("ktvGuestMicBtn"), status = $("ktvRoomSocialStatus");
  if (bar) bar.hidden = !S.roomCode;
  if (mic) {
    mic.hidden = S.role !== "phone";
    mic.textContent = S.guestMicOn ? "🔇 關閉麥克風" : "🎤 開麥合唱";
    mic.classList.toggle("on", S.guestMicOn);
    mic.setAttribute("aria-pressed", S.guestMicOn ? "true" : "false");
  }
  if (status) status.textContent = S.role === "phone"
    ? (S.guestMicOn ? "🎤 合唱中：你的歌聲會在主機／電視裝置播放，建議戴耳機避免回授。" : "送小動畫到主畫面，或開自己的麥克風合唱（建議戴耳機）。" + (S.roomPeerStatus ? " " + S.roomPeerStatus : ""))
    : (S.remoteMicAudios.size ? `🎤 ${S.remoteMicAudios.size} 位來賓合唱中；小動畫會小小顯示在主畫面，不遮歌詞。` : "來賓可送點讚／煙火／彩帶／拍手小動畫，也可開自己的麥克風合唱。" + (S.roomPeerStatus ? " " + S.roomPeerStatus : ""));
}
function loadPeerScript() {
  if (window.Peer) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "assets/peer.js"; el.onload = resolve; el.onerror = reject;
    document.head.append(el);
  });
}
function stopGuestRoomMic(notify = true) {
  const was = S.guestMicOn;
  S.guestMicOn = false;
  try { S.guestMicCall?.close(); } catch {}
  S.guestMicCall = null;
  S.guestMicStream?.getTracks().forEach((t) => t.stop());
  S.guestMicStream = null;
  if (was && notify) updateRoomSocialUI();
}
function closeRoomPeer() {
  stopGuestRoomMic(false);
  for (const x of S.remoteMicAudios.values()) { try { x.call?.close(); } catch {} x.audio?.pause(); x.audio?.remove(); }
  S.remoteMicAudios.clear();
  try { S.roomConn?.close(); } catch {}
  for (const c of S.roomConns.keys()) { try { c.close(); } catch {} }
  S.roomConns.clear(); S.roomConn = null;
  try { S.roomPeer?.destroy(); } catch {}
  S.roomPeer = null; S.roomPeerStatus = "";
}
async function connectRoomPeer() {
  if (!S.roomCode || S.roomPeer || !window.RTCPeerConnection) return;
  const code = S.roomCode, role = S.role;
  try { await loadPeerScript(); } catch { S.roomPeerStatus = "即時連線元件載入失敗。"; updateRoomSocialUI(); return; }
  if (S.roomCode !== code || S.role !== role || S.roomPeer) return;
  const hostId = "hcktv-karaoke-" + code;
  const myId = role === "phone" ? "hcguest-karaoke-" + Math.random().toString(36).slice(2, 12) : hostId;
  const peer = new window.Peer(myId, { debug: 0 });
  S.roomPeer = peer;
  peer.on("error", (e) => {
    if (S.roomPeer !== peer) return;
    if (e?.type === "unavailable-id") S.roomPeerStatus = "主機／電視已在接收來賓動畫與麥克風。";
    else if (e?.type === "peer-unavailable") S.roomPeerStatus = "尚未連到主機，請確認主機包廂已開啟。";
    else S.roomPeerStatus = "即時連線暫時失敗，點歌仍可使用。";
    updateRoomSocialUI();
  });
  peer.on("connection", (conn) => {
    if (role === "phone") { conn.close(); return; }
    let guestName = "來賓";
    conn.on("open", () => { S.roomConns.set(conn, guestName); updateRoomSocialUI(); });
    conn.on("data", (m) => {
      if (m?.type === "hello") { guestName = String(m.name || "來賓").slice(0, 16); S.roomConns.set(conn, guestName); return; }
      if (m?.type !== "reaction" || !ROOM_REACTIONS.includes(m.kind)) return;
      showRoomReaction(m.kind, guestName, m.id);
      for (const other of S.roomConns.keys()) if (other !== conn && other.open) { try { other.send({ type: "reaction", kind: m.kind, name: guestName, id: m.id }); } catch {} }
    });
    const done = () => { S.roomConns.delete(conn); updateRoomSocialUI(); };
    conn.on("close", done); conn.on("error", done);
  });
  peer.on("call", (call) => {
    if (role === "phone" || !String(call.peer || "").startsWith("hcguest-karaoke-")) { try { call.close(); } catch {} return; }
    const guestName = String(call.metadata?.name || "來賓").slice(0, 16);
    call.answer();
    call.on("stream", (stream) => {
      if (S.roomPeer !== peer) return;
      S.remoteMicAudios.get(call.peer)?.audio?.remove();
      const audio = document.createElement("audio");
      audio.autoplay = true; audio.playsInline = true; audio.volume = 0.92; audio.srcObject = stream; audio.style.display = "none";
      document.body.append(audio);
      audio.play().catch(() => toast("來賓麥克風已連線，請點一下主畫面啟用聲音"));
      S.remoteMicAudios.set(call.peer, { call, audio, name: guestName });
      toast("🎤 " + guestName + " 已開麥合唱");
      updateRoomSocialUI();
    });
    const done = () => {
      if (S.remoteMicAudios.get(call.peer)?.call === call) {
        S.remoteMicAudios.get(call.peer).audio?.remove();
        S.remoteMicAudios.delete(call.peer);
        updateRoomSocialUI();
      }
    };
    call.on("close", done); call.on("error", done);
  });
  peer.on("open", () => {
    if (S.roomPeer !== peer) return;
    S.roomPeerStatus = role === "phone" ? "正在連接主機…" : "";
    if (role === "phone") {
      const conn = peer.connect(hostId, { reliable: true, serialization: "json" });
      S.roomConn = conn;
      conn.on("open", () => { S.roomPeerStatus = "已連到主機。"; try { conn.send({ type: "hello", name: "包廂來賓" }); } catch {} updateRoomSocialUI(); });
      conn.on("data", (m) => { if (m?.type === "reaction") showRoomReaction(m.kind, m.name || "來賓", m.id); });
      conn.on("close", () => { if (S.roomConn === conn) { S.roomPeerStatus = "與主機的即時連線已結束。"; updateRoomSocialUI(); } });
      conn.on("error", () => { S.roomPeerStatus = "即時連線失敗，請重新整理後再試。"; updateRoomSocialUI(); });
    }
    updateRoomSocialUI();
  });
}
function sendRoomReaction(kind) {
  if (!S.roomCode || !ROOM_REACTIONS.includes(kind)) return;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const name = S.role === "phone" ? "你" : S.role === "tv" ? "電視" : "主機";
  showRoomReaction(kind, name, id);
  broadcast({ type: "reaction", kind, name: S.role === "phone" ? "來賓" : name, id });
  const msg = { type: "reaction", kind, name: S.role === "phone" ? "來賓" : name, id };
  try { if (S.roomConn?.open) S.roomConn.send(msg); } catch {}
  for (const conn of S.roomConns.keys()) { try { if (conn.open) conn.send(msg); } catch {} }
}
async function toggleGuestRoomMic() {
  if (S.role !== "phone" || !S.roomCode) return;
  if (S.guestMicOn) { stopGuestRoomMic(); toast("麥克風已關閉"); return; }
  if (!navigator.mediaDevices?.getUserMedia) { toast("此瀏覽器不支援麥克風，請用 HTTPS 開啟"); return; }
  try {
    await connectRoomPeer();
    S.guestMicStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false,
    });
    if (!S.roomPeer) throw new Error("peer unavailable");
    S.guestMicCall = S.roomPeer.call("hcktv-karaoke-" + S.roomCode, S.guestMicStream, { metadata: { name: "包廂來賓" } });
    if (!S.guestMicCall) throw new Error("call failed");
    S.guestMicOn = true;
    S.guestMicCall.on("close", () => { if (S.guestMicOn) { stopGuestRoomMic(); toast("麥克風連線已結束"); } });
    S.guestMicCall.on("error", () => { stopGuestRoomMic(); toast("麥克風連線失敗，請重試"); });
    toast("🎤 已開麥合唱，建議戴耳機避免回授");
    updateRoomSocialUI();
  } catch {
    stopGuestRoomMic(false);
    toast("無法開啟麥克風，請允許瀏覽器麥克風權限後重試");
    updateRoomSocialUI();
  }
}
const ROOM_ROLE_LABEL = { host: "主機", tv: "電視投影", phone: "手機點歌" };
async function copyRoomText(text, label) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); toast(`✅ 已複製${label}`); return; }
    throw new Error("clipboard unavailable");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    toast(ok ? `✅ 已複製${label}` : `⚠️ 無法自動複製，請長按下方${label}手動複製`);
  }
}
function roomPanelHTML(prefix) {
  if (!S.roomCode) {
    return `
      <p class="hk-note">尚未開包廂。按「開新包廂」會立刻產生包廂碼、QR Code 與手機點歌連結；電視開投影畫面、朋友用手機掃 QR Code 進來搜尋歌手/歌名點歌。</p>
      <div class="hk-row"><button class="hk-btn primary" id="${prefix}CreateRoom" type="button">🚪 開新包廂・顯示 QR Code</button></div>
      <label>或輸入包廂碼加入</label>
      <div class="hk-row"><input type="text" id="${prefix}JoinCode" placeholder="6 碼包廂碼" style="flex:1;text-transform:uppercase" autocomplete="off">
      <button class="hk-btn" id="${prefix}JoinRoom" type="button">以手機加入</button></div>`;
  }
  const phoneUrl = roomUrl("phone"), tvUrl = roomUrl("tv");
  const qr = "https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(phoneUrl);
  return `
    <div class="ktv-room-grid">
      <div class="ktv-room-qr">
        <div class="hk-note">✅ 已開包廂・包廂碼</div><div class="hk-roomcode">${esc(S.roomCode)}</div>
        <img class="hk-qr" src="${qr}" alt="手機點歌 QR Code（包廂 ${esc(S.roomCode)}）" onerror="this.style.display='none'">
        <p class="hk-note">手機掃 QR Code 點歌（搜尋歌手姓名/歌曲名稱）<br>QR 圖由 api.qrserver.com 產生，內容只有手機點歌連結；無法載入時請複製連結。</p>
      </div>
      <div class="ktv-room-links">
        <label for="${prefix}PhoneUrl">手機點歌連結</label>
        <input type="text" id="${prefix}PhoneUrl" readonly value="${esc(phoneUrl)}" onclick="this.select()">
        <label for="${prefix}TvUrl">電視投影連結（在電視瀏覽器開啟）</label>
        <input type="text" id="${prefix}TvUrl" readonly value="${esc(tvUrl)}" onclick="this.select()">
        <div class="hk-row" style="margin-top:10px">
          <button class="hk-btn primary" id="${prefix}CopyPhone" type="button">📋 複製手機點歌連結</button>
          <button class="hk-btn" id="${prefix}CopyTv" type="button">📋 複製電視連結</button>
          <button class="hk-btn" id="${prefix}ShareRoom" type="button">分享連結</button>
          <button class="hk-btn" id="${prefix}GoTv" type="button">本機切電視模式</button>
          <button class="hk-btn" id="${prefix}LeaveRoom" type="button">離開包廂</button>
        </div>
        <p class="hk-note">目前角色：${ROOM_ROLE_LABEL[S.role] || S.role}。朋友掃 QR Code 或開手機點歌連結即可點歌，不必輸入包廂碼。</p>
      </div>
    </div>`;
}
function bindRoomPanel(prefix) {
  const create = $(prefix + "CreateRoom"), join = $(prefix + "JoinRoom");
  if (create) create.onclick = () => { S.roomPanelOpen = true; joinRoom(makeRoomCode(), "host"); toast("✅ 包廂已開，請掃 QR Code 或複製手機點歌連結"); };
  if (join) join.onclick = () => { const c = $(prefix + "JoinCode").value.trim().toUpperCase(); if (c) { S.roomPanelOpen = true; setRole("phone", c); } };
  if (!S.roomCode) return;
  const phoneUrl = roomUrl("phone"), tvUrl = roomUrl("tv");
  const cp = $(prefix + "CopyPhone"), ct = $(prefix + "CopyTv"), sh = $(prefix + "ShareRoom");
  if (cp) cp.onclick = () => copyRoomText(phoneUrl, "手機點歌連結");
  if (ct) ct.onclick = () => copyRoomText(tvUrl, "電視投影連結");
  if (sh) sh.onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: `好唱 KTV 包廂 ${S.roomCode}`, text: `包廂碼 ${S.roomCode}，點連結手機點歌`, url: phoneUrl }); } catch {} }
    else copyRoomText(phoneUrl, "手機點歌連結");
  };
  const goTv = $(prefix + "GoTv"), leave = $(prefix + "LeaveRoom");
  if (goTv) goTv.onclick = () => setRole("tv", S.roomCode);
  if (leave) leave.onclick = () => { closeRoomPeer(); S.roomCode = null; S.role = "host"; S.roomPanelOpen = false; document.body.classList.remove("hk-tv", "hk-phone"); renderRoom(); };
}
function renderRoom() {
  // 包廂區只在獨立「包廂」分頁顯示，歌唱/曲庫不再嵌入（避免擠壓卡頓與點歌棘手）
  const roleLabel = ROOM_ROLE_LABEL[S.role] || S.role;
  const roleEl = $("hkRole");
  if (roleEl) roleEl.textContent = S.roomCode ? `・✅ 已開包廂 ${S.roomCode}（${roleLabel}）` : "・尚未開包廂";
  const libBtn = $("hkRoomBtn");
  if (libBtn) libBtn.textContent = S.roomCode ? `✅ 包廂 ${S.roomCode}・查看 QR Code／連結` : "🚪 開包廂・QR Code／連結";
  // 包廂分頁入口：未開顯示開包廂，已開顯示包廂碼與查看/複製/去點歌按鈕
  const info = $("ktvRoomEntryInfo"), openBtn = $("ktvRoomOpenBtn"), viewBtn = $("ktvRoomViewBtn"), copyBtn = $("ktvRoomCopyBtn"), entryBody = $("ktvRoomEntryBody");
  if (info) info.textContent = S.roomCode ? `✅ 已開包廂 ${S.roomCode}（${roleLabel}）・按「查看 QR Code／連結」掃碼或複製連結給朋友` : "尚未開包廂・按「開包廂」立刻顯示 QR Code 與手機點歌連結";
  if (openBtn) openBtn.hidden = !!S.roomCode;
  if (viewBtn) { viewBtn.hidden = !S.roomCode; viewBtn.textContent = S.roomPanelOpen ? "收起 QR Code／連結" : "查看 QR Code／連結"; viewBtn.setAttribute("aria-expanded", S.roomPanelOpen ? "true" : "false"); }
  if (copyBtn) copyBtn.hidden = !S.roomCode;
  const goLibBtn = $("ktvRoomGoLibrary"); if (goLibBtn) goLibBtn.hidden = !S.roomCode;
  const roomBadge = $("hkRoomBadge"); if (roomBadge) { roomBadge.hidden = !S.roomCode; roomBadge.textContent = S.roomCode ? "●" : ""; roomBadge.title = S.roomCode ? `已開包廂 ${S.roomCode}` : ""; }
  if (entryBody) { entryBody.hidden = !S.roomPanelOpen; entryBody.innerHTML = roomPanelHTML("ktvEntry"); bindRoomPanel("ktvEntry"); }
  updateRoomSocialUI();
}
function setRole(role, code) {
  joinRoom(code, role);
  document.body.classList.toggle("hk-tv", role === "tv");
  document.body.classList.toggle("hk-phone", role === "phone");
  if (role === "tv") { showHkView("main"); document.documentElement.requestFullscreen?.().catch(() => {}); }
  if (role === "phone") { showHkView("library"); toast("手機點歌模式：在曲庫分頁搜尋歌手/歌名，點「＋點歌」送到包廂。"); }
}

/* ================= 主迴圈 ================= */
let lastPitchAt = 0, lastLoopAt = 0;
function loop(ts) {
  if (!S.open) return;
  if (ts - lastLoopAt < 50) { requestAnimationFrame(loop); return; } // 約 20fps，減少主執行緒負載避免影片卡頓
  lastLoopAt = ts;
  const curMain = window.KTV_MAIN?.current?.();
  if (curMain && curMain.started && (S._mainId !== curMain.id || S._mainVer !== curMain.version)) {
    const changedSong = S._mainId !== curMain.id;
    S._mainId = curMain.id; S._mainVer = curMain.version;
    S.nowPlaying = curMain; S.origId = curMain.videoId; S.backId = curMain.backingId; S.version = curMain.version;
    $("hkVerOrig")?.classList.toggle("active", S.version==="orig"); $("hkVerBack")?.classList.toggle("active", S.version==="back");
    if (changedSong) { loadOffsetFor(curMain); autoFetchLyrics(curMain); renderQueue(); }
    else loadOffsetFor(curMain); // 切換 MV/伴唱版也要換該版本的偏移
  }
  const t = getTime();
  if (!S._lrcAlignChecked && S.currentLrc && getDuration() > 60) applyLrc(S.currentLrc);
  updateSongOverlay();
  renderLyrics(t);
  updateBeat(isPlaying() || S.source === "local" ? t : t);
  let cur = null;
  if (ts - lastPitchAt > 45) { // 音高偵測約 22 次/秒
    lastPitchAt = ts;
    cur = samplePitch(t);
    if (cur) {
      const target = targetMidiAt(t);
      const ref = target ?? Math.round(cur.midi);
      const cents = Math.round((cur.midi - ref) * 100);
      $("hkNoteNow").textContent = midiToName(cur.midi);
      $("hkNoteNow").style.color = Math.abs(cents) <= 50 ? "#7be495" : "#ff8fa3";
      $("hkCents").textContent = `${cents > 0 ? "偏高 +" : cents < 0 ? "偏低 " : "準確 "}${cents} cents（目標 ${midiToName(ref)}）`;
    } else if (S.micStream) { $("hkNoteNow").textContent = "—"; }
    if (S.scoring) sampleScoring(t, cur);
    S._cur = cur;
  }
  if (S.micStream || S.scoring || !$("hkPitchOverlay")?.hidden) drawPitch(t, S._cur);
  requestAnimationFrame(loop);
}

/* ================= 初始化 ================= */
function buildOverlay() {
  if ($("hkOverlay")) return;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const div = document.createElement("section");
  div.className = "hk-inline"; div.id = "hkOverlay"; div.hidden = false;
  div.setAttribute("aria-label","字幕伴唱、音高評分與包廂點歌");
  div.innerHTML = HTML;
  (document.querySelector("main") || document.body).appendChild(div);
  const nav = div.querySelector(".ktv-tabs"), mainEl = document.querySelector("main");
  const leftEl = mainEl?.querySelector(".left");
  if (nav && mainEl) { if (leftEl) leftEl.after(nav); else mainEl.insertBefore(nav, mainEl.firstChild); }
  if (nav && !$("ktvRoomEntry")) {
    const re = document.createElement("section");
    re.id = "ktvRoomEntry"; re.setAttribute("aria-label", "開包廂與已開包廂資訊");
    re.innerHTML = `<div class="ktv-room-head"><div class="ktv-room-meta"><strong>🚪 包廂</strong><div class="hk-note" id="ktvRoomEntryInfo">尚未開包廂</div></div><div class="ktv-room-actions"><button type="button" class="hk-btn primary" id="ktvRoomOpenBtn">🚪 開包廂・顯示 QR Code</button><button type="button" class="hk-btn primary" id="ktvRoomViewBtn" aria-expanded="false" hidden>查看 QR Code／連結</button><button type="button" class="hk-btn" id="ktvRoomCopyBtn" hidden>📋 複製手機點歌連結</button><button type="button" class="hk-btn primary" id="ktvRoomGoLibrary" hidden>🎵 去曲庫點歌</button></div></div><div class="ktv-room-social" id="ktvRoomSocial" hidden aria-label="包廂小動畫與來賓合唱"><button type="button" class="hk-btn" data-room-reaction="like">👍 點讚</button><button type="button" class="hk-btn" data-room-reaction="fireworks">🎆 煙火</button><button type="button" class="hk-btn" data-room-reaction="confetti">🎉 彩帶</button><button type="button" class="hk-btn" data-room-reaction="clap">👏 拍手</button><button type="button" class="hk-btn ktv-guest-mic" id="ktvGuestMicBtn" aria-pressed="false" hidden>🎤 開麥合唱</button><div class="ktv-room-social-status" id="ktvRoomSocialStatus" role="status"></div></div><div id="ktvRoomEntryBody" hidden></div>`;
    nav.after(re);
  }
  if (nav && !$("ktvQueueBelow")) {
    const qp = document.createElement("section");
    qp.id = "ktvQueueBelow"; qp.setAttribute("aria-label", "待唱已點歌曲");
    qp.innerHTML = `<h3>📋 待唱已點 <span class="hk-note" id="ktvQueueBelowInfo"></span></h3><div class="hk-list" id="ktvQueueBelowList"></div><div class="hk-row" style="margin-top:10px"><button type="button" class="hk-btn primary" id="ktvQueueGoLibrary">🎵 去曲庫點歌</button><button type="button" class="hk-btn" id="ktvQueueNext">⏭ 下一首</button></div>`;
    ($("ktvRoomEntry") || nav).after(qp);
    qp.querySelector("#ktvQueueGoLibrary").onclick = () => showHkView("library");
    qp.querySelector("#ktvQueueNext").onclick = () => window.KTV_MAIN?.next?.();
  }
  // 面板歸位：練唱評分 vs 設定工具
  const panelOf = (id, tab) => { const p = $(id)?.closest(".hk-panel"); if (p) p.dataset.panel = tab; };
  ["hkNoteNow","hkScoreCard","hkMicBtn","hkBpm","hkScoreStart"].forEach((id) => panelOf(id, "practice"));
  ["hkYtStatus","hkAutoLrc"].forEach((id) => panelOf(id, "settings"));
  // 既有按鈕歸位（移動節點，事件委派不變），消除首頁/頁首重複入口
  const move = (sel, target) => { const el = document.querySelector(sel), t = $(target); if (el && t) t.appendChild(el); };
  // 加歌/包廂按鈕留在頁首，不搬進曲庫（避免與歌曲列表重疊）
  move('header [data-go="tv"]', "ktvSettingsTools");
  move('header [data-go="premium"]', "ktvSettingsTools");
  move('header [data-go="settings"]', "ktvSettingsTools");
  move('.rack [data-go="practice"]', "ktvPracticeTools");
  move('.rack [data-go="versions"]', "ktvSettingsTools");
  move('.rack [data-go="caption"]', "ktvSettingsTools");
  move('#singBar [data-go="sources"]', "ktvSettingsTools");
  const stage = document.getElementById("stage"), overlays = $("hkOverlays");
  const overlayTools = overlays?.querySelector(".hk-overlay-tools");
  if (stage && overlays) { [...overlays.children].forEach((el) => { if (el !== overlayTools) stage.appendChild(el); }); overlays.remove(); }
  // 字幕遮罩/音高覆蓋開關移到播放器下方控制列，不遮擋影片
  const controls = document.querySelector(".console .controls");
  if (overlayTools && controls) controls.after(overlayTools);
  else if (overlayTools && stage) stage.after(overlayTools);
  bind();
}
function openKaraoke() {
  buildOverlay();
  $("hkOverlay").hidden = false;
  S.open = true;
  if (!S.library.length) buildLibrary();
  renderQueue(); renderBeatDots();
  if (!S._pqTimer) S._pqTimer = setInterval(renderPortraitQueue, 2000);
  requestAnimationFrame(loop);
}
function closeKaraoke() { /* 已整合進原頁面，不再關閉/離開模式 */ }
function renderYtStatus() {
  const el = $("hkYtStatus"); if (!el) return;
  const conf = store.get("ytConfirmed", null);
  if (conf) {
    el.innerHTML = `<div class="hk-row"><span style="color:#7be495;font-weight:800">✅ 已登錄 YouTube 帳號（使用者確認）</span>
      <span class="hk-chip active">Premium 無廣告</span></div>
      <p class="hk-note">確認時間：${esc(conf.at)}。嵌入播放器繼承同一瀏覽器的 YouTube 登入狀態；若仍看到廣告，請確認瀏覽器未封鎖第三方 Cookie、且登入的是 Premium 帳號。</p>
      <div class="hk-row"><button class="hk-btn" id="hkYtRecheck" type="button">重新確認登入狀態</button>
      <button class="hk-btn" id="hkYtClear" type="button">清除確認</button></div>`;
  } else {
    el.innerHTML = `<div class="hk-row"><span style="color:#ffb340;font-weight:800">⚪ 尚未確認 YouTube 登入狀態</span></div>
      <p class="hk-note">本頁因跨域（CORS）與隱私限制，無法程式讀取你的 YouTube 帳號或 Premium 狀態，也不會假裝偵測。請先到 YouTube 官方頁面登入 Premium 帳號（確認右上角頭像與 Premium 標誌），再回來按「我已登入 Premium」；嵌入播放器會繼承同一瀏覽器的登入狀態播放無廣告。</p>
      <div class="hk-row"><button class="hk-btn primary" id="hkYtLogin" type="button">前往 YouTube 官方登入</button>
      <button class="hk-btn" id="hkYtConfirm" type="button">我已登入 Premium</button></div>`;
  }
  const login = $("hkYtLogin"), confirm = $("hkYtConfirm"), recheck = $("hkYtRecheck"), clear = $("hkYtClear");
  if (login) login.onclick = () => window.open("https://www.youtube.com", "_blank", "noopener");
  if (confirm) confirm.onclick = () => { store.set("ytConfirmed", { at: new Date().toLocaleString("zh-TW") }); renderYtStatus(); toast("已標示：YouTube 已登錄・Premium 無廣告（使用者確認）。"); };
  if (recheck) recheck.onclick = () => window.open("https://www.youtube.com", "_blank", "noopener");
  if (clear) clear.onclick = () => { store.set("ytConfirmed", null); renderYtStatus(); };
}
const KTV_TABS = ["sing", "library", "room", "practice", "record", "settings"];
function showHkView(name) {
  if (name === "main") name = "sing";
  if (!KTV_TABS.includes(name)) name = "sing";
  const main = $("hkViewMain"), lib = $("hkViewLibrary");
  if (!main || !lib) return;
  document.body.dataset.ktvTab = name;
  main.hidden = name === "sing" || name === "library" || name === "room";
  lib.hidden = name !== "library";
  document.querySelectorAll("[data-ktv-view]").forEach((b) => {
    const on = b.dataset.ktvView === name;
    b.classList.toggle("active", on); b.setAttribute("aria-selected", on ? "true" : "false");
  });
  try { history.replaceState(null, "", "#ktv-" + name); } catch {}
  if (name === "library" && !S.library.length) buildLibrary();
  if (name === "room") renderRoom();
}
function bind() {
  renderYtStatus();
  document.querySelectorAll("[data-ktv-view]").forEach((b) => b.onclick = () => showHkView(b.dataset.ktvView));
  const hkToggle=(btnId,elId)=>{const b=$(btnId),e=$(elId);if(b&&e)b.onclick=()=>{e.hidden=!e.hidden;b.classList.toggle("active",!e.hidden);};};
  hkToggle("hkToggleLyrics","hkLyricsOverlay"); hkToggle("hkTogglePitch","hkPitchOverlay");
  const land=$("hkLandscape"); if(land) land.onclick=()=>window.KTV_MAIN?.landscape?.();
  window.addEventListener("resize",()=>renderLyrics(getTime(),true)); window.addEventListener("orientationchange",()=>setTimeout(()=>renderLyrics(getTime(),true),80));
  const autoBtn=$("hkAutoLrc"); if(autoBtn) autoBtn.onclick=()=>autoFetchLyrics(window.KTV_MAIN?.current?.()||S.nowPlaying, true);
  $("hkTvBtn").onclick = () => {
    const on = document.body.classList.toggle("hk-tv");
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const openRoomEntry = () => { S.roomPanelOpen = true; if (!S.roomCode) joinRoom(makeRoomCode(), "host"); else renderRoom(); $("ktvRoomEntry")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  $("ktvRoomOpenBtn").onclick = () => { openRoomEntry(); toast("✅ 包廂已開，請掃 QR Code 或複製手機點歌連結"); };
  $("ktvRoomViewBtn").onclick = () => { S.roomPanelOpen = !S.roomPanelOpen; renderRoom(); if (S.roomPanelOpen) $("ktvRoomEntry")?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  $("ktvRoomCopyBtn").onclick = () => { if (S.roomCode) copyRoomText(roomUrl("phone"), "手機點歌連結"); };
  const goLibEl=$("ktvRoomGoLibrary"); if(goLibEl) goLibEl.onclick = () => showHkView("library");
  const hkRoomBtnEl=$("hkRoomBtn"); if(hkRoomBtnEl) hkRoomBtnEl.onclick = () => { showHkView("room"); openRoomEntry(); };
  document.querySelectorAll("[data-room-reaction]").forEach((b) => b.onclick = () => sendRoomReaction(b.dataset.roomReaction));
  const guestMicBtn = $("ktvGuestMicBtn"); if (guestMicBtn) guestMicBtn.onclick = toggleGuestRoomMic;
  renderRoom();
  // 曲庫
  $("hkSearch").oninput = renderSongs;
  $("hkAddSong").onclick = () => {
    const title = $("hkNewTitle").value.trim(), artist = $("hkNewArtist").value.trim();
    const videoId = extractYouTubeId($("hkNewUrl").value);
    const playlistId = extractPlaylistId($("hkNewUrl").value);
    if (!title || (!videoId && !playlistId)) { toast("⚠️ 請填歌名與有效的 YouTube 連結。"); return; }
    const mine = store.get("mySongs", []);
    mine.push({ id: "m" + Date.now(), title, artist: artist || "未知歌手", category: $("hkNewCat").value.trim() || "我的新增", videoId, playlistId });
    store.set("mySongs", mine);
    buildLibrary().then(() => toast(`已加入曲庫：${title}`));
  };
  $("hkExport").onclick = () => {
    const blob = new Blob([JSON.stringify(store.get("mySongs", []), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "haochang-my-songs.json"; a.click();
    URL.revokeObjectURL(a.href);
  };
  $("hkImport").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const arr = JSON.parse(await f.text());
      if (!Array.isArray(arr)) throw new Error("格式需為 JSON 陣列");
      const mine = store.get("mySongs", []);
      for (const s of arr) if (s.title && (s.videoId || s.playlistId))
        mine.push({ id: "m" + Date.now() + Math.random().toString(36).slice(2, 6), title: s.title, artist: s.artist || "未知歌手", category: s.category || "我的新增", videoId: s.videoId || null, backingId: s.backingId || null, playlistId: s.playlistId || null });
      store.set("mySongs", mine);
      buildLibrary().then(() => toast("曲庫匯入完成。"));
    } catch (err) { toast("⚠️ 匯入失敗：" + err.message); }
  };
  // 佇列
  $("hkSkip").onclick = () => { if (S.role === "phone" && S.roomCode) broadcast({ type: "control", action: "skip" }); else window.KTV_MAIN?.next?.(); };
  $("hkClearQueue").onclick = () => { window.KTV_MAIN?.clearQueue?.(); S.queue = []; renderQueue(); };
  $("hkShuffle").onclick = () => { window.KTV_MAIN?.shuffleQueue?.(); renderQueue(); };
  // MV 載入與版本切換
  $("hkLoadYt").onclick = () => {
    const id = extractYouTubeId($("hkYtUrl").value);
    const pl = extractPlaylistId($("hkYtUrl").value);
    if (pl && !id) { loadSong({ id: "pl", title: "YouTube 播放清單", artist: "", category: "精選歌單", playlistId: pl }); return; }
    if (!id) { toast("⚠️ 無法辨識 YouTube 連結，請貼上 watch?v=… 或 youtu.be/… 連結。"); return; }
    S.backId = extractYouTubeId($("hkBackUrl").value);
    loadSong({ id: "yt" + id, title: "YouTube MV", artist: "", category: "", videoId: id, backingId: S.backId });
  };
  $("hkBackUrl").onchange = () => { S.backId = extractYouTubeId($("hkBackUrl").value); };
  $("hkVerOrig").onclick = () => switchVersion("orig");
  $("hkVerBack").onclick = () => switchVersion("back");
  $("hkOpenYt").onclick = () => {
    const id = S.version === "back" ? S.backId : S.origId;
    if (id) window.open("https://www.youtube.com/watch?v=" + id, "_blank", "noopener");
    else toast("尚未載入影片。");
  };
  $("hkPlayPause").onclick = () => window.KTV_MAIN?.playPause?.();
  $("hkBack10").onclick = () => seekTo(getTime() - 10);
  $("hkFwd10").onclick = () => seekTo(getTime() + 10);
  // 本機音檔改用主播放器「音源」，同一播放器播放
  document.querySelectorAll("[data-hk-mode]").forEach((b) => b.onclick = () => {
    toast("本機音檔請用上方播放器「音源」載入；YouTube MV 請切換伴唱版。");
    setVocalMode(b.dataset.hkMode);
  });
  // 麥克風
  $("hkMicBtn").onclick = toggleMic;
  $("hkMicVol").oninput = (e) => {
    $("hkMicVolVal").textContent = e.target.value;
    if (S.micGain) S.micGain.gain.value = Number(e.target.value) / 100 * 0.8;
  };
  // LRC
  $("hkApplyLrc").onclick = () => applyTranslatedLrc($("hkLrcText").value, "手動貼上");
  $("hkLrcFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const text = await f.text();
    $("hkLrcText").value = text;
    applyTranslatedLrc(text, "匯入 .lrc 檔");
  };
  $("hkSampleLrc").onclick = () => {
    const t0 = Math.max(0, Math.floor(getTime()));
    const fmt = (s) => `[${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}.00]`;
    $("hkLrcText").value = `[ti:範例]\n${fmt(t0)}這是第一句範例歌詞\n${fmt(t0 + 4)}逐字變色像伴唱帶一樣\n${fmt(t0 + 8)}把你的 LRC 貼上來試試`;
    applyTranslatedLrc($("hkLrcText").value, "範例");
  };
  $("hkOpenComments").onclick = () => {
    const id = S.origId || S.nowPlaying?.videoId;
    if (!id) { toast("⚠️ 先載入一首 MV，再開啟留言區。"); return; }
    window.open(`https://www.youtube.com/watch?v=${id}`, "_blank", "noopener");
  };
  $("hkParseComment").onclick = () => {
    const r = parseCommentLyrics($("hkCommentText").value);
    if (r.lines.length < 3) { $("hkCommentInfo").textContent = `⚠️ 只解析到 ${r.lines.length} 行，請改貼含秒數的留言（如 0:12 歌詞）。`; return; }
    $("hkLrcText").value = r.lrc;
    $("hkCommentInfo").textContent = `✅ 已解析 ${r.lines.length} 行，Google 翻譯繁體中文後自動套用導唱，可用同步偏移微調（調整後存入資料庫）。`;
    applyTranslatedLrc(r.lrc, "YouTube 留言解析");
  };
  $("hkExportLrc").onclick = () => {
    const text = $("hkLrcText").value.trim();
    if (!text) { toast("⚠️ 目前沒有 LRC 可匯出。"); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.download = `${S.nowPlaying?.title || "lyrics"}.lrc`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const setOffset = (v, saveToDb = false) => { S.offset = Math.round(v * 10) / 10; store.set("offset", S.offset); const cur = window.KTV_MAIN?.current?.() || S.nowPlaying; if (cur) store.set(offsetKeyOf(cur), S.offset); $("hkOffsetVal").textContent = S.offset.toFixed(1); renderLyrics(getTime(), true); if (saveToDb) scheduleSaveAdjustedLyrics(); };
  $("hkOffMinus1").onclick = () => setOffset(S.offset - 1, true);
  $("hkOffMinus").onclick = () => setOffset(S.offset - 0.1, true);
  $("hkOffPlus").onclick = () => setOffset(S.offset + 0.1, true);
  $("hkOffPlus1").onclick = () => setOffset(S.offset + 1, true);
  $("hkOffReset").onclick = () => setOffset(0, true);
  setOffset(S.offset);
  $("hkFont").value = S.font; $("hkFontVal").textContent = S.font;
  $("hkFont").oninput = (e) => { S.font = +e.target.value; store.set("font", S.font); $("hkFontVal").textContent = S.font; renderLyrics(getTime(), true); };
  $("hkSungColor").value = S.sung; $("hkUnsungColor").value = S.unsung;
  $("hkSungColor").oninput = (e) => { S.sung = e.target.value; store.set("sung", S.sung); renderLyrics(getTime(), true); };
  $("hkUnsungColor").oninput = (e) => { S.unsung = e.target.value; store.set("unsung", S.unsung); renderLyrics(getTime(), true); };
  // 節拍與目標
  $("hkBpm").value = S.bpm;
  $("hkBpm").onchange = (e) => { S.bpm = Math.max(40, Math.min(240, +e.target.value || 90)); store.set("bpm", S.bpm); renderBeatDots(); };
  $("hkTap").onclick = () => {
    const now = performance.now();
    S.taps = S.taps.filter((t) => now - t < 3000); S.taps.push(now);
    if (S.taps.length >= 3) {
      const iv = (S.taps[S.taps.length - 1] - S.taps[0]) / (S.taps.length - 1);
      S.bpm = Math.round(60000 / iv);
      $("hkBpm").value = S.bpm; store.set("bpm", S.bpm); renderBeatDots();
      S.beatOffset = getTime();
    }
    toast(`Tap ${S.taps.length} 次${S.taps.length >= 3 ? "，BPM=" + S.bpm : "，再點幾下測速"}`);
  };
  $("hkBeatAlign").onclick = () => { S.beatOffset = getTime(); S.lastBeat = -1; toast("已把現在設為第一拍。"); };
  const refSel = $("hkRefNote");
  refSel.innerHTML = Array.from({ length: 25 }, (_, i) => 48 + i)
    .map((m) => `<option value="${midiToName(m)}" ${m === 60 ? "selected" : ""}>${midiToName(m)}</option>`).join("");
  $("hkMelody").onchange = (e) => { S.melody = parseMelody(e.target.value); toast(`旋律譜已更新：${S.melody.notes.length} 個音`); };
  $("hkScale").onclick = () => {
    $("hkMelody").value = "C4:1 D4:1 E4:1 F4:1 G4:1 A4:1 B4:1 C5:2 B4:1 A4:1 G4:1 F4:1 E4:1 D4:1 C4:2";
    S.melody = parseMelody($("hkMelody").value);
    $("hkMelodyStart").value = Math.floor(getTime());
  };
  // 評分
  $("hkScoreStart").onclick = startScoring;
  $("hkScoreStop").onclick = () => stopScoring(false);
}

// 已整合進原 KTV 頁面：載入即嵌入左欄顯示，不開新分頁/新模式
function init() {
  openKaraoke();
  const params = new URLSearchParams(location.search);
  const code = params.get("karaoke-room"), role = params.get("karaoke-role");
  const hashTab = location.hash.replace("#ktv-", ""); showHkView(hashTab === "main" ? "sing" : hashTab);
  if (code) setRole(role === "tv" || role === "phone" ? role : "host", code.toUpperCase());
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
if (typeof window !== "undefined") window.addEventListener("ktv-song-ended", () => { if (S.scoring) stopScoring(true); });
if (typeof window !== "undefined") window.HaochangKaraoke = { open: openKaraoke, close: closeKaraoke, parseLRC, parseCommentLyrics, plainToEstimatedLrc, extractYouTubeId, detectPitch, parseMelody, gradeForScore, translateTextsToZhTw, translateLrcToZhTw, shiftLrcOffset, saveLyricsToDb };
