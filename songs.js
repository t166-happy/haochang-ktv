// 好唱 KTV 統一曲庫（單一來源）：只收官方MV版與官方伴唱版（別人上傳的官方版可收錄）；素人自彈自唱/翻唱/吉他鋼琴簡譜MIDI伴奏一律排除，待補官方伴唱版。
// 主畫面(app.js)、曲庫點歌分頁與包廂(karaoke.js)共用此來源，不再各自維護清單。
import { songs as baseSongs, presets } from "./data.js";
import { extraSongs, collections, categoryOrder } from "./library.js";
export { presets, categoryOrder };
const seen=new Set(), seenVid=new Set();
function push(list,s){const k=(s.title+"|"+(s.artist||"")).toLowerCase();const vid=s.videoId||s.playlistId||"";if(seen.has(k)||(vid&&seenVid.has(vid)))return;seen.add(k);if(vid)seenVid.add(vid);list.push(s);}
export const KTV_SONGS=[];
for(const s of extraSongs)push(KTV_SONGS,{...s,source:"官方MV",versions:{mv:s.videoId||null,karaoke:s.backingId||null}});
// 精選歌單為混合來源無法逐首確認官方，已移除不收錄
const OFFICIAL_KARAOKE={"318": "bCH2axGc9fk", "409": "a_U25LrBomI", "226": "8qy97fKwcBo", "229": "AirQKgTTYnw", "230": "CCh5ZxSRJZg", "324": "HWrtU1ir7Fk", "421": "NA3QcWx1JCw", "427": "Eiw_g9l61X0", "447": "c9P_lSnPSP8", "246": "0cqJN9WydjE", "484": "yTUAN-Xvei4", "256": "P-bbizhaJG4", "504": "lbOesvCOpCQ", "266": "3eMiE2ZRKWc", "267": "RkBhlbMwQoI", "550": "Skcm78Yu4as", "578": "XoKFf-HOii0", "319": "cX5qHk2YmJI", "406": "I6XtVEeJpMw", "227": "YeHx38_ULI4", "414": "T73LGWeAcoA", "418": "fCSwo2fHoUQ", "420": "uikCs0lGLSY", "232": "heeicV1m2kM", "236": "YiPpfet04BY", "437": "nkJz_OLjA8Q", "238": "HFgOatwNms0", "239": "g2UP64FCfzU", "330": "GNRBDPjW_i8", "445": "ef1isxSCtgs", "450": "lRjmU6KsXpo", "242": "n7-0odQ2rMA", "455": "Bv16DDdvdfw", "244": "WG20wg-Yu6Q", "248": "ovXkes4vvBg", "477": "F1lNvSPi4Fc", "480": "ce-_W-GkvdE", "339": "irEABxpo3lg", "255": "c5H8Wce4zv0", "488": "99GPazfZQvY", "258": "FepVFb2kTOI", "505": "ONlLG-MQowk", "263": "W-UtO8TidAw", "265": "zb-KaAGDIn4", "547": "yDyxKmWzBgo", "552": "rgDAuH8h6dk", "567": "RHsUSJfw19M", "570": "H-V1O0RAsg8"}; // 查證補上官方/KTV伴唱版48首（前17首+YouTube API查證31首），原諒我改用替代版（見下）
const SUBSTITUTE_KARAOKE={"454": "Mik0sOukXX4"}; // 找不到官方伴唱版時先用其他版本替代：原諒我（蕭敬騰）Wild West KTV 版，標記替代伴唱版（非官方）
const AMATEUR=/吉他|鋼琴|簡譜|MIDI|導音|自彈|翻唱|cover/i;
for(const s of baseSongs){const amateur=AMATEUR.test(s.note||"");const back=amateur?(OFFICIAL_KARAOKE[s.id]||SUBSTITUTE_KARAOKE[s.id]||null):((s.v||[])[1]||null);const raw={...s,v:[(s.v||[])[0]||"",back||"","",""],note:amateur?(back?(SUBSTITUTE_KARAOKE[s.id]?"替代伴唱版（Wild West KTV，非官方）":"官方伴唱版（查證補上）"):"待補官方伴唱版（已移除素人伴奏）"):s.note};push(KTV_SONGS,{id:"d"+s.id,title:s.title,artist:s.artist,category:s.category,videoId:(s.v||[])[0]||null,backingId:back,note:raw.note,source:"原曲庫",versions:{mv:(s.v||[])[0]||null,karaoke:back},raw});}
// app.js 相容格式（v 陣列）
export const songs=KTV_SONGS.filter(s=>s.videoId).map(s=>s.raw?{...s.raw,labels:["官方MV版",(s.note||"").includes("替代伴唱版")?"替代伴唱版":"官方伴唱版",s.raw.labels?.[2]||"MV備選",s.raw.labels?.[3]||"伴唱備選"],versions:s.versions}:{id:s.id,title:s.title,artist:s.artist,category:s.category,note:s.note||"",art:0,v:[s.videoId,s.backingId||"","",""],labels:["官方MV版","官方伴唱版","",""],versions:s.versions,zy:""});
export const KTV_SONG_COUNT=KTV_SONGS.length;
