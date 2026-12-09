(function(){
'use strict';
var CDN='https://cdn.emulatorjs.org/stable/data/';
var GAMES=window.POCKET_LIB||{};
var BASE=window.POCKET_BASE||'';
var firstId=Object.keys(GAMES)[0]||'';
function gameHref(id){return BASE+'g/'+id+'/'}
function asset(p){return BASE+p}
var SLOTS=[{id:'auto',name:'Auto-save'},{id:'s1',name:'Slot 1'},{id:'s2',name:'Slot 2'},{id:'s3',name:'Slot 3'}];
var prefs={size:100,alpha:90,hand:'right',showPad:true,haptics:true,volume:60};
var meta={};
var q=new URLSearchParams(location.search);
var gameId=window.POCKET_GAME||'', localMode=window.POCKET_LOCAL===true, fresh=q.get('fresh')==='1';
var em=null, started=false, playMs=0, tick=null, resumeSlot=null, romUrl='', title='', subtitle='';

function $(s){return document.querySelector(s)}
function fitCanvas(){try{var st=$('#stage'),cv=document.querySelector('#game canvas');if(!st||!cv)return;
  var sr=st.getBoundingClientRect(),cr=cv.getBoundingClientRect();
  var prev=parseFloat(cv.dataset.off||'0');
  var base=cr.top-sr.top-prev;
  var off=Math.round((sr.height-cr.height)/2-base);
  cv.dataset.off=off;
  cv.style.setProperty('transform','translateY('+off+'px)','important');}catch(e){}}
window.addEventListener('resize',function(){setTimeout(fitCanvas,120)});
window.addEventListener('orientationchange',function(){setTimeout(fitCanvas,250)});
function toast(m){var t=$('#toast');t.textContent=m;
  var bottom=26, sheet=document.querySelector('.sheet.open');
  if(sheet){bottom=Math.round(window.innerHeight-sheet.getBoundingClientRect().top)+12}
  else if(document.body.classList.contains('playing')){var pd=$('#pad');if(pd&&!pd.classList.contains('hidden')){bottom=Math.round(window.innerHeight-pd.getBoundingClientRect().top)+12}}
  if(bottom>window.innerHeight-96)bottom=window.innerHeight-96;
  t.style.bottom=bottom+'px';t.style.top='auto';
  t.classList.add('on');clearTimeout(t._x);t._x=setTimeout(function(){t.classList.remove('on')},2200)}

/* ---------- storage ---------- */
function lsGet(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
var _db=null;
function db(){if(_db)return _db;_db=new Promise(function(res,rej){var r=indexedDB.open('pocket',1);
  r.onupgradeneeded=function(){try{r.result.createObjectStore('kv')}catch(e){}};
  r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}});return _db}
function idbGet(k){return db().then(function(d){return new Promise(function(res,rej){var t=d.transaction('kv','readonly'),g=t.objectStore('kv').get(k);g.onsuccess=function(){res(g.result)};g.onerror=function(){rej(g.error)}})})}
function idbSet(k,v){return db().then(function(d){return new Promise(function(res,rej){var t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=function(){res(true)};t.onerror=function(){rej(t.error)}})})}
function idbDel(k){return db().then(function(d){return new Promise(function(res,rej){var t=d.transaction('kv','readwrite');t.objectStore('kv').delete(k);t.oncomplete=function(){res(true)};t.onerror=function(){rej(t.error)}})})}

/* ---------- format ---------- */
function ago(ts){if(!ts)return 'never';var s=(Date.now()-ts)/1000;if(s<60)return 'just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';var d=Math.floor(s/86400);return d===1?'yesterday':d+'d ago'}
setInterval(function(){try{if(!document.body.classList.contains('playing'))return;var els=document.querySelectorAll('#game *');for(var i=0;i<els.length;i++){var e=els[i];if(e.tagName==='CANVAS')continue;var rr=e.getBoundingClientRect();if(rr.width>0&&rr.height>0&&rr.width<320&&rr.height<70){e.style.setProperty('display','none','important');}}}catch(err){}},300);
function dur(ms){var m=Math.floor((ms||0)/60000);if(m<1)return Math.max(1,Math.round((ms||0)/1000))+'s';if(m<60)return m+'m';return Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m'}
function stamp(ts){var d=new Date(ts);return d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+', '+d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}
function kb(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB'}

/* ---------- prefs ---------- */
function loadPrefs(){prefs=Object.assign(prefs,lsGet('pocket.prefs',{}));meta=lsGet('pocket.meta',{})}
function savePrefs(){lsSet('pocket.prefs',prefs);lsSet('pocket.meta',meta)}
function applyPrefs(){
  var r=document.documentElement.style;
  r.setProperty('--pad-scale',(prefs.size/100).toFixed(3));
  r.setProperty('--pad-alpha',(prefs.alpha/100).toFixed(2));
  document.body.classList.toggle('hand-left',prefs.hand==='left');
  var pad=$('#pad'); if(pad) pad.classList.toggle('hidden',!prefs.showPad);
  ['#rSize','#rAlpha','#rVol'].forEach(function(s){var el=$(s);if(!el)return;var p=(el.value-el.min)/(el.max-el.min)*100;el.style.setProperty('--pct',p+'%')});
  var sw=$('#swPad'),sh=$('#swHaptic');
  if(sw) sw.classList.toggle('on',prefs.showPad);
  if(sh) sh.classList.toggle('on',prefs.haptics);
  document.querySelectorAll('#segHand button').forEach(function(b){b.classList.toggle('on',b.dataset.v===prefs.hand)});
}

/* ---------- library ---------- */
function lastPlayedId(){
  var best=null,bt=0;
  Object.keys(GAMES).forEach(function(id){var m=meta[id];if(m&&m.lastPlayed>bt){bt=m.lastPlayed;best=id}});
  return best;
}
function renderLibrary(){
  var last=lastPlayedId(), hid=last||firstId, g=GAMES[hid]||{}, m=meta[hid]||{};
  $('#heroCover').style.backgroundImage='url('+asset(g.cover||'')+')';
  $('#heroTitle').textContent=g.title;
  $('#heroKicker').textContent=m.lastPlayed?'Continue playing':'Start here';
  $('#heroMeta').textContent=g.sub+' · '+(m.lastPlayed?('last played '+ago(m.lastPlayed)+' · '+dur(m.playMs)+' played'):'not played yet');
  $('#heroPlayLabel').textContent=m.lastPlayed?'Resume':'Play';
  $('#heroPlay').onclick=function(){location.href=gameHref(hid)};
  $('#heroFresh').onclick=function(){location.href=gameHref(hid)+'?fresh=1'};

  var grid=$('#grid'); grid.innerHTML='';
  Object.keys(GAMES).forEach(function(id){
    var gm=GAMES[id], mm=meta[id]||{};
    var a=document.createElement('a');
    a.className='card'; a.href=gameHref(id);
    a.innerHTML='<div class="thumb" style="background-image:url('+asset(gm.cover)+')"></div>'+
      '<div class="play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg></div>'+
      '<div class="info"><p class="title">'+gm.title+'</p>'+
      '<p class="sub">'+(mm.lastPlayed?('<b>'+ago(mm.lastPlayed)+'</b><span class="dot"></span>'+dur(mm.playMs)):'<b>New</b><span class="dot"></span>'+gm.sub.split(' · ')[0])+'</p></div>';
    grid.appendChild(a);
  });
  var add=document.createElement('button');
  add.className='card new'; add.type='button';
  add.innerHTML='<div class="thumb"><div class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></div></div>'+
    '<div class="info"><p class="title">Open a ROM</p><p class="sub"><b>.gba</b><span class="dot"></span>stays on device</p></div>';
  add.onclick=function(){$('#fileRom').click()};
  grid.appendChild(add);
  $('#libCount').textContent=Object.keys(GAMES).length+' titles · '+dur(totalPlayed())+' played';
}
function totalPlayed(){var t=0;Object.keys(meta).forEach(function(k){t+=(meta[k].playMs||0)});return t}

/* ---------- player ---------- */
function setPlaying(id,cover,sub){
  document.body.classList.add('playing');
  $('#pTitle').textContent=title; $('#pSub').textContent=sub||subtitle;
  document.title=title+' — Pocket';
}
function bootEmulator(){
  if(/\.b64($|\?)/.test(romUrl)){
    fetch(romUrl).then(function(r){return r.text()}).then(function(t){
      var bin=atob(t.replace(/\s+/g,'')); var u=new Uint8Array(bin.length);
      for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      romUrl=URL.createObjectURL(new Blob([u],{type:'application/octet-stream'}));
      startCore();
    }).catch(function(){var b=$('#boot'); if(b) b.innerHTML='<p>Could not load the game file.<br>Check the connection and reload.</p>'});
    return;
  }
  startCore();
}
function startCore(){
  window.EJS_player='#game'; window.EJS_core='gba'; window.EJS_gameUrl=romUrl;
  window.EJS_gameName='pocket-'+gameId;
  window.EJS_pathtodata=CDN; window.EJS_startOnLoaded=true;
  window.EJS_backgroundColor='#000000'; window.EJS_language='en-US';
  window.EJS_volume=prefs.volume/100;
  window.EJS_Buttons={cheat:false,cacheManager:false,exitEmulation:false,saveSavFiles:false,loadSavFiles:false,
    saveState:false,loadState:false,quickSave:false,quickLoad:false,screenRecord:false,gamepad:false,
    settings:false,restart:false,contextMenu:false,screenshot:false,fullscreen:false,playPause:false,volume:false};
  window.EJS_VirtualGamepadSettings=[];
  window.EJS_onGameStart=function(){
    started=true; em=window.EJS_emulator;
    $('#boot').classList.add('hide');
    [200,600,1200,2000].forEach(function(d){setTimeout(fitCanvas,d)});
    try{ em.setVolume(prefs.muted?0:prefs.volume/100); }catch(e){}
    if(resumeSlot) setTimeout(function(){doLoad(resumeSlot,true)},350);
    startClock();
  };
  var poll=setInterval(function(){ if(window.EJS_emulator){em=window.EJS_emulator;clearInterval(poll);} },150);
  var s=document.createElement('script'); s.src=CDN+'loader.js';
  s.onerror=function(){$('#boot').innerHTML='<p>Could not load the emulator core.<br>Check the connection and reload.</p>'};
  document.body.appendChild(s);
  setTimeout(function(){$('#boot').classList.add('hide')},16000);
}
function startClock(){
  clearInterval(tick);
  tick=setInterval(function(){
    if(document.visibilityState!=='visible'||!started)return;
    playMs+=1000;
    var m=meta[gameId]||(meta[gameId]={}); m.playMs=playMs; m.lastPlayed=Date.now();
    if(playMs%15000===0){savePrefs();autosave()}
    $('#pSub').textContent=(subtitle||'')+' · '+dur(playMs)+' played';
  },1000);
}

/* ---------- saves ---------- */
function stateKey(slot){return 'state:'+gameId+':'+slot}
function getState(){return new Promise(function(res,rej){
  if(!em||!em.gameManager)return rej(new Error('not ready'));
  try{Promise.resolve(em.gameManager.getState()).then(res,rej)}catch(e){rej(e)}
})}
function autosave(){
  if(!started)return Promise.resolve();
  return getState().then(function(st){return idbSet(stateKey('auto'),{ts:Date.now(),state:st,playMs:playMs,name:'Auto-save'})}).catch(function(){});
}
function doSave(slot){
  return getState().then(function(st){
    return idbSet(stateKey(slot),{ts:Date.now(),state:st,playMs:playMs,name:(SLOTS.find(function(s){return s.id===slot})||{}).name});
  }).then(function(){toast('Saved to '+((SLOTS.find(function(s){return s.id===slot})||{}).name||slot));renderSlots()})
   .catch(function(){toast('Could not save yet')});
}
function doLoad(slot,quiet){
  return idbGet(stateKey(slot)).then(function(rec){
    if(!rec||!rec.state){if(!quiet)toast('That slot is empty');return}
    return Promise.resolve(em.gameManager.loadState(new Uint8Array(rec.state))).then(function(){
      if(rec.playMs)playMs=rec.playMs;
      if(!quiet)toast('Loaded '+((SLOTS.find(function(s){return s.id===slot})||{}).name||slot));
      renderSlots();
    });
  }).catch(function(){if(!quiet)toast('Could not load that slot')});
}
function renderSlots(){
  var box=$('#slotList'); if(!box)return; box.innerHTML='';
  SLOTS.forEach(function(sl){
    idbGet(stateKey(sl.id)).then(function(rec){
      var row=document.createElement('div');
      row.className='slot'+(sl.id==='auto'?' auto':'');
      var badge=sl.id==='auto'?'A':sl.id.replace('s','');
      row.innerHTML='<div class="n">'+badge+'</div><div class="m"><b data-rename="'+sl.id+'">'+(rec&&rec.name?rec.name:sl.name)+'</b><span>'+
        (rec?stamp(rec.ts)+' · '+kb(rec.state.byteLength||rec.state.length||0):'Empty')+'</span></div>'+
        '<div class="acts"><button class="mini fill" data-save="'+sl.id+'">Save</button>'+
        '<button class="mini" data-load="'+sl.id+'"'+(rec?'':' disabled')+'>Load</button></div>';
      box.appendChild(row);
    });
  });
}
function exportSave(){
  getState().then(function(st){
    var payload={v:1,game:gameId,title:title,ts:Date.now(),playMs:playMs,state:btoa(String.fromCharCode.apply(null,new Uint8Array(st)))};
    var blob=new Blob([JSON.stringify(payload)],{type:'application/json'});
    var a=document.createElement('a'); a.href=URL.createObjectURL(blob);
    a.download=(title||gameId).replace(/[^\w\-]+/g,'-')+'-save.json'; a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href)},4000);
    toast('Save file exported');
  }).catch(function(){toast('Nothing to export yet')});
}
function importSave(file){
  var fr=new FileReader();
  fr.onload=function(){
    try{
      var d=JSON.parse(fr.result);
      var raw=atob(d.state), arr=new Uint8Array(raw.length);
      for(var i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i);
      idbSet(stateKey('s1'),{ts:Date.now(),state:arr,playMs:d.playMs||0,name:'Slot 1'}).then(function(){
        toast('Imported into Slot 1'); renderSlots();
      });
    }catch(e){toast('That file is not a Pocket save')}
  };
  fr.readAsText(file);
}

/* ---------- sheets ---------- */
function openSheet(id){$('#scrim').classList.add('open');$(id).classList.add('open');document.body.classList.add('sheet-open')}
function closeSheets(){$('#scrim').classList.remove('open');document.querySelectorAll('.sheet').forEach(function(s){s.classList.remove('open')});document.body.classList.remove('sheet-open')}
$('#scrim').onclick=closeSheets;
document.querySelectorAll('[data-close]').forEach(function(b){b.onclick=closeSheets});
$('#slotList').addEventListener('click',function(e){
  var b=e.target.closest('button');
  if(b){
    if(b.dataset.save)doSave(b.dataset.save);
    if(b.dataset.load)doLoad(b.dataset.load);
    return;
  }
  var n=e.target.closest('[data-rename]');
  if(n){
    var slot=n.dataset.rename, old=n.textContent;
    var inp=document.createElement('input');
    inp.value=old; inp.maxLength=22;
    inp.style.cssText='width:100%;background:#0b0d12;border:1px solid #3a3358;border-radius:8px;color:#f4f6fa;font:inherit;font-size:12.5px;padding:3px 7px;outline:none';
    n.replaceWith(inp); inp.focus(); inp.select();
    var commit=function(){
      var v=(inp.value||old).trim()||old;
      idbGet(stateKey(slot)).then(function(rec){
        var base=rec||{ts:0,state:new Uint8Array(0),playMs:0};
        base.name=v; return idbSet(stateKey(slot),base);
      }).then(renderSlots,renderSlots);
    };
    inp.addEventListener('blur',commit,{once:true});
    inp.addEventListener('keydown',function(ev){ if(ev.key==='Enter'){ev.preventDefault();inp.blur()} if(ev.key==='Escape'){inp.value=old;inp.blur()} });
  }
});

/* ---------- speed / audio / fullscreen ---------- */
var speeds=[1,2,3], ff=0, ffBadge=$('#ffBadge'), badge=$('#stageBadge');
function applySpeed(){
  var s=speeds[ff];
  if(em&&em.gameManager){
    try{
      if(s===1){em.gameManager.toggleFastForward(0)}
      else{em.gameManager.setFastForwardRatio(s);em.gameManager.toggleFastForward(1)}
    }catch(e){}
  }
  $('#tFF').classList.toggle('on',s>1);
  $('#tFF').querySelector('span').textContent=s>1?s+'× speed':'Speed';
  ffBadge.textContent=s+'× speed'; badge.classList.toggle('show',s>1);
}
($('#tFF')||{onclick:null}).onclick=function(){ff=(ff+1)%speeds.length;applySpeed();toast(speeds[ff]===1?'Normal speed':speeds[ff]+'× fast-forward')};
($('#tAudio')||{onclick:null}).onclick=function(){
  prefs.muted=!prefs.muted;
  if(em)try{em.setVolume(prefs.muted?0:prefs.volume/100)}catch(e){}
  $('#tAudio').classList.toggle('on',!prefs.muted);
  savePrefs();toast(prefs.muted?'Muted':'Sound on');
};
function goFull(){
  var el=$('#stage');
  if(document.fullscreenElement){document.exitFullscreen();return}
  if(em&&em.toggleFullscreen){try{em.toggleFullscreen(true);return}catch(e){}}
  (el.requestFullscreen||el.webkitRequestFullscreen||function(){}).call(el);
}
($('#tFull')||{onclick:null}).onclick=goFull; ($('#btnFull2')||{onclick:null}).onclick=goFull;
($('#tRotate')||{onclick:null}).onclick=function(){
  var done=function(){toast('Rotate your phone to play wide')};
  try{
    var p=goFull();
    if(screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').then(function(){},done);
    else done();
  }catch(e){done()}
};

/* ---------- pad ---------- */
var pad=$('#pad'), held=null;
function send(v,on){
  var e=window.EJS_emulator||em; if(!e||!e.gameManager)return;
  try{e.gameManager.simulateInput(0,v,on?1:0)}catch(x){}
}
if(pad)pad.addEventListener('pointerdown',function(e){
  var b=e.target.closest('[data-btn]'); if(!b)return;
  e.preventDefault();
  if(held&&held!==b)held.classList.remove('active');
  held=b; b.classList.add('active'); send(+b.dataset.btn,true);
  if(prefs.haptics&&navigator.vibrate)try{navigator.vibrate(8)}catch(x){}
},{passive:false});
if(pad)pad.addEventListener('pointermove',function(e){
  if(!held||e.pointerType==='mouse'&&e.buttons===0)return;
  var el=document.elementFromPoint(e.clientX,e.clientY);
  var b=el&&el.closest?el.closest('[data-btn]'):null;
  if(b&&b!==held){release();held=b;b.classList.add('active');send(+b.dataset.btn,true);}
});
function release(){
  if(!held)return; send(+held.dataset.btn,false);
  held.classList.remove('active'); held=null;
}
if(pad)['pointerup','pointercancel','pointerleave'].forEach(function(t){pad.addEventListener(t,release)});
if(pad)window.addEventListener('blur',release);

/* ---------- control settings ---------- */
$('#rSize').oninput=function(){prefs.size=+this.value;applyPrefs();savePrefs()};
$('#rAlpha').oninput=function(){prefs.alpha=+this.value;applyPrefs();savePrefs()};
$('#segHand').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;prefs.hand=b.dataset.v;applyPrefs();savePrefs()});
$('#swPad').onclick=function(){prefs.showPad=!prefs.showPad;applyPrefs();savePrefs()};
$('#swHaptic').onclick=function(){prefs.haptics=!prefs.haptics;applyPrefs();savePrefs()};

/* ---------- wiring ---------- */
($('#btnBack')||{}).onclick=function(){autosave().then(function(){location.href=BASE+'index.html'})};
($('#tSlots')||{}).onclick=function(){renderSlots();openSheet('#sheetSlots')};
($('#tPad')||{}).onclick=function(){openSheet('#sheetPad')};
($('#btnExport')||{}).onclick=exportSave;
($('#btnImport')||{}).onclick=function(){$('#fileImport').click()};
($('#fileImport')||{}).onchange=function(){if(this.files[0])importSave(this.files[0])};
($('#fileRom')||{}).onchange=function(){
  var f=this.files&&this.files[0]; if(!f)return;
  idbSet('localRom',f).then(function(){location.href=BASE+'play.html?local=1'}).catch(function(){toast('Could not read that file')});
};
($('#btnAbout')||{}).onclick=function(){location.href=BASE+'about.html'};
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden'){savePrefs();autosave()}});
window.addEventListener('pagehide',function(){savePrefs();autosave()});

/* ---------- go ---------- */
loadPrefs();
// volume row inside controls sheet
var volRow=document.createElement('div');
volRow.className='row';
volRow.innerHTML='<div class="lbl"><b>Volume</b><span>Applies to the emulator</span></div><input type="range" id="rVol" min="0" max="100" step="5" value="'+prefs.volume+'">';
$('#swHaptic').closest('.row').insertAdjacentHTML('beforebegin',volRow.outerHTML);
($('#rVol')||{oninput:null}).oninput=function(){prefs.volume=+this.value;prefs.muted=prefs.volume===0;if(em)try{em.setVolume(prefs.volume/100)}catch(e){}applyPrefs();savePrefs()};
applyPrefs();

if(gameId||localMode){
  document.body.classList.add('playing');
  if(localMode){
    gameId='local';
    idbGet('localRom').then(function(f){
      if(!f){location.href=BASE+'index.html';return}
      title=f.name.replace(/\.gba$/i,''); subtitle='Your ROM · stays on device';
      romUrl=URL.createObjectURL(f); startPlayer();
    }).catch(function(){location.href=BASE+'index.html'});
  }else{
    var gm=GAMES[gameId]||GAMES[firstId]||{}; if(!GAMES[gameId]) gameId=firstId;
    title=gm.title||'Pocket'; subtitle=gm.sub||''; romUrl=asset(gm.rom||'');
    if($('#heroCover')) $('#heroCover').style.backgroundImage='url('+asset(gm.cover||'')+')';
    startPlayer();
  }
}else{
  if($('#grid')) renderLibrary();
}
function startPlayer(){
  setPlaying();
  var m=meta[gameId]||(meta[gameId]={}); playMs=m.playMs||0;
  m.lastPlayed=Date.now(); savePrefs();
  if(!fresh) resumeSlot='auto';
  bootEmulator();
  if(resumeSlot) idbGet(stateKey('auto')).then(function(r){ if(!r) resumeSlot=null; });
}
})();
