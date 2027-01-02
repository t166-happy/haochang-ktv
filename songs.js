// 好唱 KTV 統一曲庫（單一來源）：原327首(data.js)+官方MV13首+精選歌單7份(library.js)合併去重
// 主畫面(app.js)、曲庫點歌分頁與包廂(karaoke.js)共用此來源，不再各自維護清單。
import { songs as baseSongs, presets } from "./data.js";
import { extraSongs, collections, categoryOrder } from "./library.js";
export { presets, categoryOrder };
const seen=new Set(), seenVid=new Set();
function push(list,s){const k=(s.title+"|"+(s.artist||"")).toLowerCase();const vid=s.videoId||s.playlistId||"";if(seen.has(k)||(vid&&seenVid.has(vid)))return;seen.add(k);if(vid)seenVid.add(vid);list.push(s);}
export const KTV_SONGS=[];
for(const s of extraSongs)push(KTV_SONGS,{...s,source:"官方MV",versions:{mv:s.videoId||null,karaoke:s.backingId||null}});
for(const s of collections)push(KTV_SONGS,{...s,artist:s.artist||"精選歌單",source:"精選歌單",versions:{mv:s.playlistId||null,karaoke:null}});
for(const s of baseSongs)push(KTV_SONGS,{id:"d"+s.id,title:s.title,artist:s.artist,category:s.category,videoId:(s.v||[])[0]||null,backingId:(s.v||[])[1]||null,note:s.note||"",source:"原曲庫",versions:{mv:(s.v||[])[0]||null,karaoke:(s.v||[])[1]||null},raw:s});
// app.js 相容格式（v 陣列）
export const songs=KTV_SONGS.filter(s=>s.videoId).map(s=>s.raw?{...s.raw,labels:["官方MV版","官方伴唱版",s.raw.labels?.[2]||"MV備選",s.raw.labels?.[3]||"伴唱備選"],versions:s.versions}:{id:s.id,title:s.title,artist:s.artist,category:s.category,note:s.note||"",art:0,v:[s.videoId,s.backingId||"","",""],labels:["官方MV版","官方伴唱版","",""],versions:s.versions,zy:""});
export const KTV_SONG_COUNT=KTV_SONGS.length;
