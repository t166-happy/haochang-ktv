# 字幕伴唱模式（karaoke.js）使用說明

字幕伴唱直接整合在初始頁面左欄，分兩個分頁：

- **🎤 歡唱主畫面**（預設）：MV 播放、字幕導唱逐字變色、音高橫線/節拍/評分，
  以及 MV 載入、去人聲與麥克風、LRC、節拍目標、評分控制。
- **🎵 曲庫點歌**：曲庫呈現與點歌運用——歌手姓名/歌曲名稱搜尋、分類、點歌佇列、
  包廂模式（電視投影/手機掃碼點歌）。按「▶ 播放」自動切回歡唱主畫面；
  手機包廂角色進入時預設開曲庫分頁，電視角色只顯示主畫面。
  亦可用網址 `#ktv-library` 直接開曲庫分頁。

## 功能總覽

| 功能 | 說明 |
|---|---|
| MV 單影片 | 貼上 YouTube 連結，以官方 IFrame Player API 嵌入播放；原唱/伴唱版切換保留進度 |
| YouTube 登入狀態 | 引導至 youtube.com 官方登入，頁面標示「已登錄・Premium 無廣告」（使用者確認，見下方限制） |
| 曲庫點歌分頁 | 合併既有 327 首（`data.js`）＋擴充曲目＋精選歌單；依分類、歌手姓名、歌曲名稱搜尋；點歌佇列自動接唱 |
| 歌名遮罩 | 演唱中 MV 右上角遮罩顯示目前曲名/歌手；剩 15 秒時同位置下方出現下一首曲名與倒數（主畫面與字幕伴唱皆適用） |
| 字幕導唱 | LRC 逐行＋逐字（Enhanced LRC）時間軸，逐字變色掃描；貼上/匯入 `.lrc`、偏移 ±0.1s、字體/顏色 |
| 去人聲 | 本機音檔 Web Audio 聲道相消（L−R）；麥克風混音監聽 |
| 音高/節拍 | 麥克風即時音高偵測（YIN 自相關），目標音高橫線 vs 演唱曲線；BPM 拍點閃爍＋進度條、Tap 測速 |
| 評分 | 音準/節拍/穩定度/覆蓋率綜合分數與 S/A/B/C 等級，唱完顯示成績單 |
| 包廂模式 | 電視投影大畫面、手機掃 QR code／包廂碼點歌、佇列同步 |

## 曲庫（台語・華語・粵語為主）

- 既有曲庫 `data.js`：國語經典 218、台語金曲 67、男女對唱 42，共 327 首，自動合併。
- 擴充曲目 `library.js` 的 `extraSongs`：華語流行、台語金曲、粵語金曲、經典老歌、
  影視主題曲、好樂迪歡唱榜等歌手官方 MV（2027-01-02 逐一查證連結）。
- 精選歌單 `collections`：KKBOX 十年精選（約 100 首）、110 首經典台語歌、台語歌單、
  110 首經典粵語流行歌、4K 官方修復 MV、華語抒情、臺語金曲清單——一鍵整份連續播放。
- 選曲參考來源：華語流行/經典熱門 MV、YouTube Music 熱門、好樂迪 KTV 歡唱排行榜
  （好樂迪/錢櫃官網點播排行 2026/12/08–12/14：國語榜李佳薇〈甲乙丙丁〉、
  周杰倫〈擱淺〉、李榮浩×張惠妹〈對等關係〉；台語榜黃奇斌〈若無你我欲去佗位〉、
  曾瑋中〈必巡〉、黃乙玲〈人生的歌〉。榜單每週更新。）
- 自行擴充三種方式：
  1. 介面「新增歌曲」填歌名/歌手/YouTube 連結（存瀏覽器 localStorage），可匯出/匯入 JSON。
  2. 編輯 `library.js` 的 `extraSongs` 加一筆（格式見檔頭註解），分類會自動出現。
  3. 精選歌單加一筆 YouTube playlist ID。

## YouTube Premium 登入與無廣告

1. 按「前往 YouTube 官方登入」，在 youtube.com 登入 Premium 帳號，
   確認右上角頭像與 Premium 標誌。
2. 回到本頁按「我已登入 Premium」，狀態區標示「✅ 已登錄・Premium 無廣告」。
3. 嵌入播放器繼承同一瀏覽器的登入狀態（Cookie），Premium 權益依 YouTube 規則適用。

**限制（誠實說明）**：網頁因跨域（CORS）與隱私設計，無法程式讀取你的 YouTube
帳號名稱或 Premium 狀態，因此狀態標示是「使用者確認」而非自動偵測。
若仍出現廣告：確認瀏覽器未封鎖第三方 Cookie、登入的是 Premium 帳號、
且不是在無痕視窗開啟。本模式不下載影片、不繞過 DRM；上傳者禁止嵌入的影片
（錯誤碼 101/150）請改用「在 YouTube 開啟」或換一支 MV。

## 去人聲：原理與限制

- **本機音檔**：Web Audio `ChannelSplitter/Merger` 做 L−R 相消，中央聲道（通常是主唱）
  被消去；「人聲加強 L+R」則相反。限制：人聲殘響、合聲、偏左右的人聲消不乾淨，
  立體聲伴奏會變單聲道且音量下降——這是聲道相消的先天限制。
- **YouTube MV**：嵌入音訊跨域，瀏覽器不允許即時讀取處理，無法直接去人聲。替代方案：
  1. 切換伴唱/KTV 版影片（曲庫多數歌曲已附伴唱版，右側也可貼伴唱連結）。
  2. AI 分離自有音檔後載入本機播放（見下）。

### AI 分離（Demucs / UVR）處理自有音檔

只處理你合法擁有的音檔。Demucs（Meta 開源）範例：

```bash
pip install demucs
demucs --two-stems=vocals your-song.mp3
# 輸出 separated/htdemucs/your-song/no_vocals.wav（伴奏）與 vocals.wav（人聲）
```

UVR（Ultimate Vocal Remover）則有圖形介面，選 MDX-Net 模型分離後，
把 `no_vocals` 伴奏檔從本模式「本機音檔」載入即可伴唱，音質遠優於 L−R 相消。

## 字幕導唱（LRC）

- 貼上 LRC 或匯入 `.lrc` 檔；支援 `[offset:毫秒]`、一行多時間戳、
  Enhanced LRC 逐字標籤 `<mm:ss.xx>字`。沒有逐字標籤時，依字數平均估算逐字時間。
- 逐字變色掃描（已唱/未唱顏色可調）、下一句預覽、行進度條。
- 同步偏移 ±0.1 秒微調（正值歌詞延後），字體大小 20–64px，設定存 localStorage。

範例：

```text
[ti:歌名]
[00:12.00]<00:12.00>第<00:12.40>一<00:12.80>句
[00:16.50]第二句（無逐字標籤自動估算）
```

## 音高、節拍與評分

- 麥克風音高偵測：YIN 自相關（4096 點 FFT 緩衝、65–1200 Hz、拋物線內插），
  全部在本機運算，聲音不上傳。建議戴耳機避免伴奏串入麥克風影響偵測。
- 音高圖：橘色橫線＝目標音高（含 ±50 cents 容許帶），青色曲線＝你唱的音高，
  紅線＝現在。目標來源三選一：目標旋律譜（音名:拍數，如 `C4:1 D4:1 E4:2`，R=休止）、
  單一參考音、或無目標（以最近半音計音準）。LRC 沒有音高資訊，
  要對照原曲旋律需自行貼上該曲旋律譜；內建音階練習譜。
- 節拍：BPM 輸入或 Tap 測速，4 拍圓點閃爍（第一拍粉紅）＋拍內進度條，
  「以現在為第一拍」對齊歌曲重拍。
- 評分：音準 45%（cents 偏差映射）＋節拍 25%（起音對拍誤差）＋穩定度 20%
  （音高抖動）＋覆蓋率 10%（目標音段有唱的比例），缺項自動重新配權。
  等級 S≥90、A≥80、B≥65、C<65。按「結束並看成績單」或唱完整首自動結算。

## 包廂模式（電視投影＋手機點歌）

1. 主機按「包廂」（自動切到曲庫點歌分頁）→「開新包廂」，產生 6 碼包廂碼與 QR code。
2. 電視：在電視瀏覽器開啟「電視投影連結」（`?karaoke-room=碼&karaoke-role=tv`），
   大字幕全螢幕播放；或本機按「📺 電視投影」。
3. 手機：掃 QR code（`?karaoke-role=phone`）進入點歌介面，
   以歌手姓名/歌曲名稱搜尋、按「＋點歌」加入佇列，主機自動接唱。

**同步範圍與限制**：目前以 `BroadcastChannel` + `localStorage` 同步，
適用**同裝置/同瀏覽器**（例如電視與手機同開一個瀏覽器分頁、或投影同一台電腦）。
**跨裝置**（電視一台、朋友手機各自連網）需要後端即時同步，建議 Supabase：

```sql
create table queue_items (
  id bigint generated always as identity primary key,
  room_code text not null,
  title text not null, artist text, video_id text, playlist_id text,
  created_at timestamptz default now()
);
alter table queue_items enable row level security;
create policy "anon read"  on queue_items for select using (true);
create policy "anon insert" on queue_items for insert with check (true);
```

在頁面設定 `window.HAOCHANG_SUPABASE = { url: "https://<專案>.supabase.co", anonKey: "<anon key>" }`
後，手機點歌會另外寫入 `queue_items`（已實作寫入端）；主機端訂閱
（Supabase Realtime 或輪詢 `GET /rest/v1/queue_items?room_code=eq.碼&order=created_at`）
尚未接上，屬下一步工作。QR code 圖由 api.qrserver.com 產生，內容只有點歌連結。

## 隱私與版權

- 麥克風聲音、LRC、本機音檔都只在本機瀏覽器處理，不上傳。
- 影片以 YouTube 官方嵌入播放，權利歸原上傳者；請勿用於未授權的公開營利場合。
- 歌詞請使用你合法取得的 LRC 檔。

- 字幕伴唱遮罩：字幕導唱逐字變色以半透明遮罩覆蓋在 MV 底部，音高橫線覆蓋在字幕上方，MV 右上角可開關。

## 從 YouTube 留言找字幕
MV 沒有 LRC 時，字幕面板「💬 從 YouTube 留言找字幕」可開啟留言區，複製附秒數的歌詞留言貼回解析（支援 `0:12 歌詞`、`【0:12】歌詞`、`0:12 - 歌詞` 等格式），自動轉 LRC 套用導唱，並可匯出 .lrc 保存。不爬取留言，符合 YouTube 條款。
