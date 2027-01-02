// 好唱 KTV 擴充曲庫（字幕伴唱模式使用）
// ---------------------------------------------------------------------------
// 擴充方式：在 extraSongs 陣列加一筆即可，格式：
//   { id:"x001", title:"歌名", artist:"歌手", category:"分類",
//     videoId:"YouTube 影片 ID（11 碼）", backingId:"伴唱版影片 ID（可省略）",
//     note:"備註（可省略）" }
// 分類可自由新增，介面會自動產生分類按鈕。請使用歌手/唱片公司官方 MV 連結；
// 影片是否允許嵌入由上傳者決定，無法嵌入時介面會提示改在 YouTube 開啟。
// 既有 327 首曲庫在 data.js，karaoke.js 會自動合併，不需在此重複登記。
// 曲庫主軸：台語、華語、粵語。選曲參考來源（2027-01-02 查證）：
//   華語流行/經典熱門 MV、YouTube Music 熱門、好樂迪 KTV 歡唱排行榜
//   （好樂迪/錢櫃官網點播排行 2026/12/08–12/14：國語榜李佳薇〈甲乙丙丁〉、
//    周杰倫〈擱淺〉、李榮浩×張惠妹〈對等關係〉；台語榜黃奇斌〈若無你我欲去佗位〉、
//    曾瑋中〈必巡〉、黃乙玲〈人生的歌〉。榜單每週更新，已收錄者不重複登記。）
// 使用者也可在介面「新增歌曲」或匯入 JSON 自行擴充（存在瀏覽器 localStorage）。
// ---------------------------------------------------------------------------

export const extraSongs = [
  // 華語流行（官方 MV，2027-01-02 查證）
  { id: "x001", title: "年少有為", artist: "李榮浩", category: "華語流行", videoId: "Dnj5Tcpev0Q", note: "華納官方 MV" },
  { id: "x002", title: "想見你想見你想見你", artist: "八三夭", category: "影視主題曲", videoId: "4iRupuNet3Q", note: "電視劇《想見你》片尾曲・滾石官方 MV" },
  { id: "x003", title: "太陽", artist: "邱振哲", category: "華語流行", videoId: "7vlVjfMl_Nk", note: "官方 MV" },
  { id: "x004", title: "失戀一萬次", artist: "韋禮安", category: "華語流行", videoId: "K1l9srNAeJw", note: "官方 MV" },
  // 台語金曲（官方 MV，2027-01-02 查證）
  { id: "x101", title: "練舞功", artist: "謝金燕", category: "台語金曲", videoId: "l7LtTlFbf8w", note: "官方 MV" },
  { id: "x102", title: "含淚跳恰恰", artist: "謝金燕", category: "台語金曲", videoId: "APr9yCQa66Q", note: "官方完整版 MV" },
  { id: "x103", title: "甲你跳舞", artist: "謝金燕", category: "台語金曲", videoId: "ED7dUPdjBEk", note: "官方 MV" },
  // 經典老歌（唱片公司官方頻道，2027-01-02 查證）
  { id: "x201", title: "單身逃亡", artist: "鄭智化", category: "經典老歌", videoId: "hP6FIj8_jJY", note: "金曲年代官方 MV" },
  { id: "x202", title: "心情", artist: "鄭怡", category: "經典老歌", videoId: "bLtAWdW8DbM", note: "金曲年代官方 MV（經典廣告版）" },
  { id: "x203", title: "祝你幸福", artist: "鳳飛飛", category: "經典老歌", videoId: "AIcWy2GMhtA", note: "金曲年代官方 Audio MV" },
  // 粵語金曲（官方 MV，2027-01-02 查證）
  { id: "x301", title: "海闊天空", artist: "Beyond", category: "粵語金曲", videoId: "V4GUy2EHMMs", note: "Official MV" },
  { id: "x302", title: "光輝歲月", artist: "Beyond", category: "粵語金曲", videoId: "PrGsAMbgUh4", note: "Official Music Video" },
  // 好樂迪 KTV 歡唱排行榜（台語榜冠軍，2026/12/08–12/14 統計）
  { id: "x401", title: "若無你我欲去佗位", artist: "黃奇斌", category: "好樂迪歡唱榜", videoId: "785sf7xodmY", note: "好樂迪台語榜第1名・電影《96分鐘》主題曲官方 MV" },
];

// 精選歌單（YouTube 播放清單，官方嵌入播放；清單內容由原作者維護，可能變動）
// 一鍵載入整份清單連續播放，等於一次擴充數十至上百首歌手 MV。
export const collections = [
  {
    id: "c001", title: "KKBOX 風雲榜十年精選", category: "精選歌單",
    playlistId: "PLA9x9-eADvOq0BC1xUWADX4JmQ2c3dcFm",
    note: "2011–2020 熱門華語歌曲約 100 首（小幸運、告白氣球、光年之外、年少有為…）",
  },
  {
    id: "c002", title: "110 首經典台語歌", category: "精選歌單",
    playlistId: "PLLTOHyyKy53oZwztl0k4Mu2xrDPmvQsid",
    note: "江蕙、陳雷、謝金燕、蔡小虎等台語經典 MV",
  },
  {
    id: "c003", title: "台語歌單精選", category: "精選歌單",
    playlistId: "PLLBfCx5J4Un5IuXTkfP_HCJmJIn4tBvQR",
    note: "江蕙、王識賢、蔡小虎、謝宜君等台語 MV",
  },
  {
    id: "c004", title: "4K Ultra HD 官方修復版 MV", category: "精選歌單",
    playlistId: "PLB3G-KmFeyzM1Da7A_jlEI8Ro9WBFyWJu",
    note: "蕭亞軒、孫燕姿、王傑、林憶蓮、張雨生等經典修復 MV",
  },
  {
    id: "c006", title: "110 首經典粵語流行歌", category: "精選歌單",
    playlistId: "PLLTOHyyKy53rIpvtU5yqTkkM6GrC6onin",
    note: "Beyond、張國榮、梅艷芳等香港歌手經典粵語 MV",
  },
  {
    id: "c007", title: "臺語金曲清單", category: "精選歌單",
    playlistId: "PLMG2ssqOVRgxGNrgurlepOK15Z0E0f59I",
    note: "玖壹壹、黃奇斌、曾瑋中等台語熱門 MV（含好樂迪台語榜歌曲）",
  },
  {
    id: "c005", title: "華語抒情精選", category: "精選歌單",
    playlistId: "PLOpdeOWADr6mDUEQI6zV7Fi_5q52S6l7d",
    note: "薛之謙、周興哲、鄧紫棋、李榮浩等抒情 MV",
  },
];

// 分類顯示順序（未列出的分類排在後面，依出現順序）
export const categoryOrder = [
  "全部", "好樂迪歡唱榜", "華語流行", "國語經典", "台語金曲", "粵語金曲", "男女對唱",
  "影視主題曲", "經典老歌", "精選歌單", "我的新增",
];
