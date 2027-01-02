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
const AMATEUR=/吉他|鋼琴|簡譜|MIDI|導音|自彈|翻唱|cover/i;
for(const s of baseSongs){const amateur=AMATEUR.test(s.note||"");const back=amateur?null:((s.v||[])[1]||null);const raw={...s,v:[(s.v||[])[0]||"",back||"","",""],note:amateur?"待補官方伴唱版（已移除素人伴奏）":s.note};push(KTV_SONGS,{id:"d"+s.id,title:s.title,artist:s.artist,category:s.category,videoId:(s.v||[])[0]||null,backingId:back,note:raw.note,source:"原曲庫",versions:{mv:(s.v||[])[0]||null,karaoke:back},raw});}
// app.js 相容格式（v 陣列）
export const songs=KTV_SONGS.filter(s=>s.videoId).map(s=>s.raw?{...s.raw,labels:["官方MV版","官方伴唱版",s.raw.labels?.[2]||"MV備選",s.raw.labels?.[3]||"伴唱備選"],versions:s.versions}:{id:s.id,title:s.title,artist:s.artist,category:s.category,note:s.note||"",art:0,v:[s.videoId,s.backingId||"","",""],labels:["官方MV版","官方伴唱版","",""],versions:s.versions,zy:""});
export const KTV_SONG_COUNT=KTV_SONGS.length;
