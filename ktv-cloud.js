// 好唱 KTV 雲端同步：包廂佇列跨裝置同步 + 評分紀錄（Supabase 免費專案）
(function(){
  const $=id=>document.getElementById(id);
  const room=()=>{try{return JSON.parse(localStorage.getItem("hk-karaoke-room")||"null")}catch{return null}};
  const queue=()=>{try{return JSON.parse(localStorage.getItem("hk-queue")||"[]")}catch{return[]}};
  let badge=document.createElement("div");
  badge.style.cssText="position:fixed;right:10px;bottom:10px;z-index:9999;background:rgba(0,0,0,.65);color:#fff;padding:6px 10px;border-radius:999px;font-size:12px";
  badge.textContent="☁️ 雲端同步檢查中…"; document.body.appendChild(badge);
  let lastPush="", lastScore="";
  async function tick(){
    if(!window.KtvDb||!KtvDb.enabled()){badge.textContent="☁️ 本機模式";return}
    const r=room(); const code=r&&(r.code||r);
    if(!code){badge.textContent="☁️ 雲端已連線（開包廂後同步）";return}
    try{
      await KtvDb.createRoom(code);
      const q=queue(); const sig=JSON.stringify(q.map(s=>s.title||s.name));
      if(sig!==lastPush){ lastPush=sig;
        for(const s of q){ if(!s._cloud){ await KtvDb.addToQueue(code,{title:s.title||s.name,artist:s.artist,youtube_id:s.youtube_id||s.id||s.videoId},"手機點歌"); } }
      }
      const cloud=await KtvDb.listQueue(code)||[];
      badge.textContent=`☁️ 包廂 ${code} 同步中・待唱 ${cloud.length} 首`;
      const localTitles=new Set(q.map(s=>s.title||s.name));
      const extra=cloud.filter(c=>!localTitles.has(c.title)).map(c=>({title:c.title,artist:c.artist||"",id:c.youtube_id||"",_cloud:true}));
      if(extra.length){ localStorage.setItem("hk-queue",JSON.stringify(q.concat(extra))); }
    }catch(e){ badge.textContent="☁️ 雲端同步待建表（本機模式運作中）"; }
  }
  setInterval(tick,3000); tick();
  // 評分紀錄：成績單出現時寫入雲端
  const obs=new MutationObserver(async()=>{
    const el=$("hkScoreBody"); if(!el) return;
    const txt=el.textContent.trim(); if(!txt||txt===lastScore) return;
    const m=txt.match(/(\d+(?:\.\d+)?)\s*分/); if(!m) return;
    lastScore=txt; const r=room(); const code=r&&(r.code||r);
    try{ if(window.KtvDb&&KtvDb.enabled()) await KtvDb.addScore({room_code:code||"solo",score:parseFloat(m[1]),detail:txt.slice(0,500)}); }catch(e){}
  });
  obs.observe(document.body,{childList:true,subtree:true,characterData:true});
})();
