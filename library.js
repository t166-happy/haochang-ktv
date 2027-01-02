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
  { id: "x001", title: "年少有為", artist: "李榮浩", category: "華語流行", lang: "國語", videoId: "Dnj5Tcpev0Q", note: "華納官方 MV" },
  { id: "x002", title: "想見你想見你想見你", artist: "八三夭", category: "影視主題曲", lang: "國語", videoId: "4iRupuNet3Q", note: "電視劇《想見你》片尾曲・滾石官方 MV" },
  { id: "x003", title: "太陽", artist: "邱振哲", category: "華語流行", lang: "國語", videoId: "7vlVjfMl_Nk", note: "官方 MV" },
  { id: "x004", title: "失戀一萬次", artist: "韋禮安", category: "華語流行", lang: "國語", videoId: "K1l9srNAeJw", note: "官方 MV" },
  // 台語金曲（官方 MV，2027-01-02 查證）
  { id: "x101", title: "練舞功", artist: "謝金燕", category: "台語金曲", lang: "台語", videoId: "l7LtTlFbf8w", note: "官方 MV" },
  { id: "x102", title: "含淚跳恰恰", artist: "謝金燕", category: "台語金曲", lang: "台語", videoId: "APr9yCQa66Q", note: "官方完整版 MV" },
  { id: "x103", title: "甲你跳舞", artist: "謝金燕", category: "台語金曲", lang: "台語", videoId: "ED7dUPdjBEk", note: "官方 MV" },
  // 經典老歌（唱片公司官方頻道，2027-01-02 查證）
  { id: "x201", title: "單身逃亡", artist: "鄭智化", category: "經典老歌", lang: "國語", videoId: "hP6FIj8_jJY", note: "金曲年代官方 MV" },
  { id: "x202", title: "心情", artist: "鄭怡", category: "經典老歌", lang: "國語", videoId: "bLtAWdW8DbM", note: "金曲年代官方 MV（經典廣告版）" },
  { id: "x203", title: "祝你幸福", artist: "鳳飛飛", category: "經典老歌", lang: "國語", videoId: "AIcWy2GMhtA", note: "金曲年代官方 Audio MV" },
  // 粵語金曲（官方 MV，2027-01-02 查證）
  { id: "x301", title: "海闊天空", artist: "Beyond", category: "粵語金曲", lang: "粵語", videoId: "V4GUy2EHMMs", note: "Official MV" },
  { id: "x302", title: "光輝歲月", artist: "Beyond", category: "粵語金曲", lang: "粵語", videoId: "PrGsAMbgUh4", note: "Official Music Video" },
  // 好樂迪 KTV 歡唱排行榜（台語榜冠軍，2026/12/08–12/14 統計）
  { id: "x401", title: "若無你我欲去佗位", artist: "黃奇斌", category: "好樂迪歡唱榜", lang: "台語", videoId: "785sf7xodmY", note: "好樂迪台語榜第1名・電影《96分鐘》主題曲官方 MV" },
  // 好樂迪/錢櫃點播排行榜（2026/12/08–12/14 國語・台語前十）＋ YouTube Music 台灣熱門（2026/12）查證官方 MV
  { id: "x501", title: "甲乙丙丁", artist: "李佳薇", category: "好樂迪歡唱榜", lang: "國語", videoId: "YacpC7sUXMM", note: "好樂迪/錢櫃國語榜第1名・Sony Music 官方歌詞 MV" },
  { id: "x502", title: "對等關係", artist: "李榮浩、張惠妹", category: "好樂迪歡唱榜", lang: "國語", videoId: "mQUek1GYfvs", note: "好樂迪國語榜第4名・官方 MV" },
  { id: "x503", title: "不愛就不愛", artist: "艾薇", category: "好樂迪歡唱榜", lang: "國語", videoId: "mpNKrWUhcy8", note: "好樂迪國語榜第5名・官方 MV" },
  { id: "x504", title: "太陽與地球", artist: "盧廣仲", category: "好樂迪歡唱榜", lang: "國語", videoId: "i5YRIjxyJP8", note: "好樂迪國語榜第6名・添翼音樂官方 Video" },
  { id: "x505", title: "痴心絕對", artist: "李聖傑", category: "好樂迪歡唱榜", lang: "國語", videoId: "7NIsBeVRAgk", note: "好樂迪國語榜第7名・滾石官方 MV" },
  { id: "x506", title: "離開我的依賴", artist: "王艷薇", category: "好樂迪歡唱榜", lang: "國語", videoId: "p13tH7Etlzc", note: "好樂迪國語榜第9名・陶山音樂官方 MV" },
  { id: "x507", title: "愛錯", artist: "王力宏", category: "好樂迪歡唱榜", lang: "國語", videoId: "JdpNT5yRbwg", note: "好樂迪國語榜第16名・leehomwangVEVO 官方 MV", backingId: "dC1eawRQV8A" },
  { id: "x508", title: "慢冷", artist: "梁靜茹", category: "好樂迪歡唱榜", lang: "國語", videoId: "TpF0wNlopp8", note: "好樂迪國語榜第20名・官方 MV" },
  { id: "x509", title: "跳樓機", artist: "LBI利比", category: "好樂迪歡唱榜", lang: "國語", videoId: "HegSBovl24I", note: "錢櫃國語榜第10名・Sony Music 官方歌詞 MV" },
  { id: "x510", title: "愛情的大壞蛋", artist: "美秀集團", category: "好樂迪歡唱榜", lang: "國語", videoId: "mRma6NkHwWU", note: "好樂迪國語榜第18名・官方 MV" },
  { id: "x511", title: "必巡", artist: "曾瑋中", category: "好樂迪歡唱榜", lang: "台語", videoId: "X06y7ZuT7_Y", note: "好樂迪/錢櫃台語榜第2名・官方 MV" },
  { id: "x512", title: "運轉人生", artist: "邱軍", category: "好樂迪歡唱榜", lang: "台語", videoId: "x-OinY-8bxc", note: "好樂迪台語榜第5名・官方 MV" },
  { id: "x513", title: "愛到無命不知驚", artist: "王識賢", category: "好樂迪歡唱榜", lang: "台語", videoId: "_tYLXc7BKD8", note: "好樂迪台語榜第7名・華特音樂官方 MV" },
  { id: "x514", title: "做你的格", artist: "玖壹壹", category: "好樂迪歡唱榜", lang: "台語", videoId: "sA9GwtXFKYg", note: "好樂迪台語榜第9名・官方 MV" },
  { id: "x515", title: "你講的話", artist: "江蕙", category: "好樂迪歡唱榜", lang: "台語", videoId: "16PEvBa_LXw", note: "好樂迪台語榜第10名・官方 Topic 音源" },
  { id: "x516", title: "再見的時候", artist: "洪佩瑜", category: "YouTube Music 熱門", lang: "國語", videoId: "WkWkGrcyCzw", note: "YouTube 台灣2026年度熱門音樂影片第1名・何樂音樂官方 MV" },
  { id: "x517", title: "沒有人像我一樣", artist: "宇宙人", category: "YouTube Music 熱門", lang: "國語", videoId: "dRSZhZT6r-Y", note: "YouTube 台灣2026年度熱門音樂影片第9名・官方 MV" },
  { id: "x518", title: "書籤", artist: "美秀集團", category: "YouTube Music 熱門", lang: "國語", videoId: "lzgfYec1ldI", note: "YouTube Music 台灣熱門（2026/12/30 第2名）・官方 MV" },
  { id: "x519", title: "幸福在歌唱", artist: "A-Lin", category: "YouTube Music 熱門", lang: "國語", videoId: "jeRu6h4XbUU", note: "YouTube Music 熱門・A-Lin 官方頻道 MV" },
  // 粵語金曲擴充（官方 MV 查證）
  { id: "x601", title: "夕陽之歌", artist: "梅艷芳", category: "粵語金曲", lang: "粵語", videoId: "XnNIPXT9YvE", note: "華星唱片官方 MV" },
  { id: "x602", title: "K歌之王", artist: "陳奕迅", category: "粵語金曲", lang: "粵語", videoId: "Sm_DVsixxsk", note: "英皇娛樂官方 MV" },
  { id: "x603", title: "愛在深秋", artist: "譚詠麟", category: "粵語金曲", lang: "粵語", videoId: "YcSPYcouAlE", note: "環球音樂香港官方 MV" },
  { id: "x604", title: "終身美麗", artist: "鄭秀文", category: "粵語金曲", lang: "粵語", videoId: "KK9viFTvIIk", note: "天碟官方 MV" },
  { id: "x605", title: "玉蝴蝶", artist: "謝霆鋒", category: "粵語金曲", lang: "粵語", videoId: "9viavzAf20o", note: "英皇娛樂官方 MV" },
  { id: "x606", title: "容易受傷的女人", artist: "王菲", category: "粵語金曲", lang: "粵語", videoId: "tDw_ULjZWA8", note: "FayeWongVEVO 官方 MV（粵語版）" },
  { id: "x607", title: "獅子山下", artist: "羅文、容祖兒", category: "粵語金曲", lang: "粵語", videoId: "lhKXEvCFjtM", note: "英皇娛樂官方 MV" },
  // 英語熱門（官方 MV 查證）
  { id: "x701", title: "Perfect", artist: "Ed Sheeran", category: "英語熱門", lang: "英語", videoId: "2Vv-BfVoq4g", note: "Official Music Video" },
  { id: "x702", title: "Shape of You", artist: "Ed Sheeran", category: "英語熱門", lang: "英語", videoId: "JGwWNGJdvx8", note: "Official Music Video" },
  { id: "x703", title: "Hello", artist: "Adele", category: "英語熱門", lang: "英語", videoId: "YQHsXMglC9A", note: "Official Music Video" },
  { id: "x704", title: "Someone Like You", artist: "Adele", category: "英語熱門", lang: "英語", videoId: "hLQl3WQQoQ0", note: "Official Music Video" },
  { id: "x705", title: "All of Me", artist: "John Legend", category: "英語熱門", lang: "英語", videoId: "450p7goxZqg", note: "johnlegendVEVO Official Video" },
  { id: "x706", title: "Believer", artist: "Imagine Dragons", category: "英語熱門", lang: "英語", videoId: "7wtfhZwyrcc", note: "ImagineDragonsVEVO Official Music Video" },
  { id: "x707", title: "Faded", artist: "Alan Walker", category: "英語熱門", lang: "英語", videoId: "60ItHLz5WEA", note: "Alan Walker 官方頻道" },
  { id: "x708", title: "I Want It That Way", artist: "Backstreet Boys", category: "英語熱門", lang: "英語", videoId: "4fndeDfaWCg", note: "BackstreetBoysVEVO Official HD Video" },
  { id: "x709", title: "Dancing Queen", artist: "ABBA", category: "英語熱門", lang: "英語", videoId: "xFrGuyw1V8s", note: "AbbaVEVO Official Music Video" },
  { id: "x710", title: "Love Story", artist: "Taylor Swift", category: "英語熱門", lang: "英語", videoId: "8xg3vE8Ie_E", note: "Taylor Swift 官方頻道" },
  { id: "x711", title: "Memories", artist: "Maroon 5", category: "英語熱門", lang: "英語", videoId: "SlPhMPnQ58k", note: "Maroon5VEVO Official Video" },
  { id: "x712", title: "Counting Stars", artist: "OneRepublic", category: "英語熱門", lang: "英語", videoId: "hT_nvWreIhg", note: "OneRepublicVEVO 官方 MV" },
  { id: "x713", title: "See You Again", artist: "Wiz Khalifa、Charlie Puth", category: "英語熱門", lang: "英語", videoId: "RgKAFK5djSk", note: "Official Video" },
  { id: "x714", title: "My Heart Will Go On", artist: "Céline Dion", category: "英語熱門", lang: "英語", videoId: "CUmOFqQRkco", note: "Official Music Video" },

  // YouTube Music 個人歌單匯入（去重複；酒夢歌單6首只留1首原唱版）
  { id: "x801", title: "酒夢", artist: "郭惠芬", category: "台語金曲", lang: "台語", videoId: "Zfpyda3bU9Q", note: "YouTube Music 歌單「酒夢」匯入・原唱版（別人上傳）" },
  // YouTube Music 私人歌單 PDF 解析匯入（去重複，YouTube API 查證官方/Topic；搜尋配額耗盡，其餘待補不編造）
  { id: "x802", title: "少年吔，安啦！", artist: "伍佰 & China Blue", category: "國語經典", lang: "國語", videoId: "ytRG-4doKIM", note: "YouTube Music 歌單「伍佰」匯入・滾石 Topic 官方音源" },
  { id: "x803", title: "Wonderwall", artist: "Oasis", category: "英語熱門", lang: "英語", videoId: "6hzrDeceEKc", note: "YouTube Music 歌單「BritishRock」匯入・Oasis 官方頻道 Official Video" },
  // 周杰倫中國風（官方 MV 查證 2027-01-03；青花瓷/千里之外/髮如雪已在 data.js，不重複）
  { id: "x901", title: "菊花台", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "PdjbRvvJAzg", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
  { id: "x902", title: "東風破", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "qct0JLjaHDc", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
  { id: "x903", title: "蘭亭序", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "s5Xl5MXboas", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
  { id: "x904", title: "煙花易冷", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "COMHDRqAvYE", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
  { id: "x905", title: "紅塵客棧", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "L6joGUdc6y4", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
  { id: "x906", title: "天涯過客", artist: "周杰倫", category: "國語經典", lang: "國語", videoId: "-gJzlOJ0Zoo", note: "中國風・周杰倫官方 MV・待補官方伴唱版" },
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
  "全部", "國語", "台語", "粵語", "英語", "男女對唱", "好樂迪歡唱榜", "YouTube Music 熱門",
  "華語流行", "國語經典", "台語金曲", "粵語金曲", "英語熱門", "影視主題曲", "經典老歌", "精選歌單", "我的新增",
];
