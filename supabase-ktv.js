// 好唱 KTV Supabase 串接（包廂跨裝置點歌同步/曲庫/佇列/評分/調整秒數後歌詞）
// 使用 publishable/anon key（公開可用，RLS 保護），不使用 service role。
window.HAOCHANG_SUPABASE = window.HAOCHANG_SUPABASE || {
  url: "https://axgkiqfosksffqgqosur.supabase.co",
  anonKey: "sb_publishable_iDaZyBFWDa4abT_4hV0LVA_qdsxjdrZ" // 填入 publishable key 後啟用；空白時網站維持本機模式
};
(function(){
  const cfg = window.HAOCHANG_SUPABASE;
  const enabled = () => !!(cfg.url && cfg.anonKey);
  async function req(path, opts={}){
    if(!enabled()) return null;
    const r = await fetch(cfg.url + "/rest/v1/" + path, {
      ...opts,
      headers:{ apikey:cfg.anonKey, Authorization:"Bearer "+cfg.anonKey,
        "Content-Type":"application/json", Prefer:"return=representation", ...(opts.headers||{}) }
    });
    if(!r.ok) throw new Error("Supabase "+r.status);
    return r.status===204 ? null : r.json();
  }
  window.KtvDb = {
    enabled,
    createRoom: code => req("ktv_rooms",{method:"POST",body:JSON.stringify({code}),headers:{Prefer:"resolution=merge-duplicates,return=representation"}}),
    addToQueue: (room_code,song,requested_by) => req("ktv_queue",{method:"POST",body:JSON.stringify({room_code,title:song.title,artist:song.artist||null,youtube_id:song.youtube_id||song.id||null,requested_by:requested_by||null})}),
    listQueue: room_code => req("ktv_queue?room_code=eq."+encodeURIComponent(room_code)+"&status=eq.waiting&order=sort_order.asc,created_at.asc"),
    setQueueStatus: (id,status) => req("ktv_queue?id=eq."+id,{method:"PATCH",body:JSON.stringify({status})}),
    listSongs: () => req("ktv_songs?order=created_at.desc&limit=500"),
    addSong: song => req("ktv_songs",{method:"POST",body:JSON.stringify(song)}),
    // 調整秒數後歌詞存入資料庫：ktv_songs.lrc 存繁體中文歌詞＋調整後時間軸，
    // anon 只有 insert/select（append-only 版本），讀取時取最新一筆。
    saveLyrics: ({title,artist,language,youtube_id,lrc}) => req("ktv_songs",{method:"POST",
      body:JSON.stringify({title,artist:artist||null,language:language||null,youtube_id:youtube_id||null,lrc})}),
    getLatestLyrics: async ({youtube_id,title,artist}={}) => {
      let q = "ktv_songs?select=id,title,artist,language,youtube_id,lrc,created_at&lrc=not.is.null&order=created_at.desc&limit=1";
      if (youtube_id) q += "&youtube_id=eq." + encodeURIComponent(youtube_id);
      else if (title) { q += "&title=eq." + encodeURIComponent(title); if (artist) q += "&artist=eq." + encodeURIComponent(artist); }
      else return null;
      const rows = await req(q);
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },
    addScore: s => req("ktv_scores",{method:"POST",body:JSON.stringify(s)}),
    listScores: room_code => req("ktv_scores?room_code=eq."+encodeURIComponent(room_code)+"&order=created_at.desc&limit=50"),
    // 輪詢同步（免費方案免 Realtime 設定，3 秒一次）
    pollQueue(room_code, cb){ const tick=async()=>{ try{cb(await this.listQueue(room_code))}catch(e){} };
      tick(); const t=setInterval(tick,3000); return ()=>clearInterval(t); }
  };
})();
