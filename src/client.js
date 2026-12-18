const $=id=>document.getElementById(id);
const cash=v=>'$'+Number(v).toLocaleString('en-US');
let G=null,T=null,session=null,busy=false,matching=false,swapSlot=null,polling=false,seenReveal=null,peek=null,shownResult=0;
let pollTimer=null,profile=null,profileBusy=false;let handPages={},activityPage=0,historyPage=0;const name=()=>$('nickname').value.trim()||'Player';
$('nickname').value=localStorage.getItem('cactusName')||'';
$('bettingEnabled').checked=localStorage.getItem('cactusBetting')!=='off';$('bettingEnabled').onchange=()=>localStorage.setItem('cactusBetting',$('bettingEnabled').checked?'on':'off');
$('nickname').oninput=()=>localStorage.setItem('cactusName',$('nickname').value);
const difficultyLabel=d=>d==='easy'?'Easy':d==='hard'?'Hard':'Medium';
const savedDifficulty=localStorage.getItem('cactusDifficulty');
$('difficulty').value=difficultyLabel(savedDifficulty).toLowerCase();
$('difficulty').onchange=()=>localStorage.setItem('cactusDifficulty',$('difficulty').value);
const music=$('rodeoMusic'),musicToggle=$('musicEnabled'),sfxToggle=$('sfxEnabled');
let musicEnabled=true,sfxEnabled=true,musicTrack=null,musicAttempt=0,soundUnlocked=false;
try{
 const legacyMuted=localStorage.getItem('cactusSoundMuted')==='1';
 const savedMusic=localStorage.getItem('cactusMusic'),savedSfx=localStorage.getItem('cactusSfx');
 musicEnabled=savedMusic===null?!legacyMuted:savedMusic!=='off';
 sfxEnabled=savedSfx===null?!legacyMuted:savedSfx!=='off';
}catch{}
musicToggle.checked=musicEnabled;sfxToggle.checked=sfxEnabled;
const settings=$('settingsDialog'),settingsButton=$('settingsBtn');
settingsButton.onclick=()=>{if(!settings.open)settings.showModal()};
$('closeSettings').onclick=()=>settings.close();
settings.addEventListener('close',()=>settingsButton.focus({preventScroll:true}));
let musicContext=null,musicRun=null,musicWanted=null,musicFallback=false;
const musicBuffers=new Map(),musicOffsets=new Map(),fadingMusic=new Set();
function loadMusic(track){
 if(!musicBuffers.has(track)){
  musicBuffers.set(track,fetch(music.dataset[track]).then(r=>{
   if(!r.ok)throw Error('Music could not load');
   return r.arrayBuffer();
  }).then(bytes=>musicContext.decodeAudioData(bytes)).catch(error=>{
   musicBuffers.delete(track);throw error;
  }));
 }
 return musicBuffers.get(track);
}
function stopMusicRun(seconds=0){
 if(!musicRun)return;
 const {source,gain,track,start,offset}=musicRun,now=musicContext.currentTime;
 musicRun=null;
 musicOffsets.set(track,(offset+Math.max(0,now-start))%source.buffer.duration);
 if(seconds){
  gain.gain.cancelScheduledValues(now);gain.gain.setValueAtTime(gain.gain.value,now);
  gain.gain.linearRampToValueAtTime(0,now+seconds);fadingMusic.add(source);
 }
 source.stop(now+seconds);
}
function playNativeMusic(track,attempt){
 if(musicTrack!==track){music.src=music.dataset[track];musicTrack=track}
 if(!music.paused)return;
 music.play().catch(()=>{
  if(attempt!==musicAttempt||document.hidden)return;
  musicWanted=null;soundUnlocked=false;
 });
}
function syncMusic(){
 if(!musicEnabled||document.hidden){
  musicAttempt++;musicWanted=null;stopMusicRun();
  for(const source of fadingMusic)source.stop();
  fadingMusic.clear();music.pause();
  if(document.hidden)stopEffects();
  return;
 }
 if(!soundUnlocked)return;
 const track=G&&['playing','finished'].includes(G.status)?'table':'lobby';
 if(musicWanted===track)return;
 musicWanted=track;
 const attempt=++musicAttempt;
 if(musicFallback){playNativeMusic(track,attempt);return}
 const active=()=>attempt===musicAttempt&&musicEnabled&&!document.hidden;
 try{
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!musicContext)musicContext=new Context();
  // Resume interrupted audio when the tab returns, before playing a track.
  const ready=musicContext.state==='running'?Promise.resolve():musicContext.resume();
  Promise.all([ready,loadMusic(track)]).then(([,buffer])=>{
   if(!active()||musicRun?.track===track)return;
   const audio=musicContext,now=audio.currentTime,fade=.16,offset=musicOffsets.get(track)||0;
   const source=audio.createBufferSource(),gain=audio.createGain();
   source.buffer=buffer;source.loop=true;
   gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(1,now+fade);
   source.connect(gain);gain.connect(audio.destination);
   source.onended=()=>{fadingMusic.delete(source);source.disconnect();gain.disconnect()};
   stopMusicRun(fade);
   source.start(now,offset);
   musicRun={source,gain,track,start:now,offset};
   loadMusic(track==='table'?'lobby':'table').catch(()=>{});
  }).catch(()=>{
   if(!active())return;
   stopMusicRun(.08);musicFallback=true;playNativeMusic(track,attempt);
  });
 }catch{
  musicFallback=true;playNativeMusic(track,attempt);
 }
}
const effectRuns=new Set(),effectBuffers=new Map();
function stopEffects(){for(const source of effectRuns)source.stop();effectRuns.clear()}
function unlockSound(gesture=false){
 if((!musicEnabled&&!sfxEnabled)||document.hidden)return;
 if(soundUnlocked){if(gesture&&musicContext&&musicContext.state!=='running')musicContext.resume().catch(()=>{});syncMusic();return}
 const Context=window.AudioContext||window.webkitAudioContext;
 const unlock=()=>{if(musicEnabled||sfxEnabled){soundUnlocked=true;syncMusic()}};
 if(musicFallback||!Context){if(gesture){musicFallback=true;unlock()}return}
 try{
  if(!musicContext)musicContext=new Context();
  if(musicContext.state==='running'){unlock();return}
  if(gesture||navigator.getAutoplayPolicy?.(musicContext)==='allowed')musicContext.resume().then(unlock,()=>{});
 }catch{musicFallback=true;if(gesture)unlock()}
}
function effectBuffer(kind){
 if(effectBuffers.has(kind))return effectBuffers.get(kind);
 const dur={flip:.12,deal:.23,coin:.24,round:.36}[kind];
 const rate=musicContext.sampleRate,buffer=musicContext.createBuffer(1,Math.ceil(dur*rate),rate);
 const samples=buffer.getChannelData(0);
 let seed=117,last=0;
 for(let i=0;i<samples.length;i++){
  const t=i/rate;
  seed=(Math.imul(seed,1664525)+1013904223)|0;
  const n=seed/2147483648,brush=n-.75*last;last=n;
  const tap=(at,f,d)=>{const x=t-at;return x<0?0:Math.sin(2*Math.PI*f*x)*Math.min(1,x/.003)*Math.exp(-d*x)};
  const paper=(at)=>{const x=t-at;return x<0?0:brush*Math.min(1,x/.006)*Math.exp(-x*46)*.44};
  samples[i]=kind==='flip'?paper(0)+.22*tap(0,164,48):
   kind==='deal'?.62*(paper(0)+paper(.065)+paper(.13)):
   kind==='coin'?.48*tap(0,1290,22)+.20*tap(.032,2011,28)+.32*tap(.078,980,20):
   .42*tap(0,392,12)+.28*tap(.08,523,13)+.26*tap(.15,659,14);
  samples[i]*=Math.min(1,(dur-t)/.014);
 }
 effectBuffers.set(kind,buffer);
 return buffer;
}
function playEffect(kind){
 if(!sfxEnabled||!soundUnlocked||document.hidden||musicContext?.state!=='running'||effectRuns.size>=4)return;
 const source=musicContext.createBufferSource(),gain=musicContext.createGain();
 source.buffer=effectBuffer(kind);gain.gain.value={flip:.16,deal:.14,coin:.12,round:.11}[kind];
 source.connect(gain);gain.connect(musicContext.destination);
 effectRuns.add(source);
 source.onended=()=>{effectRuns.delete(source);source.disconnect();gain.disconnect()};
 source.start();
}
function soundRoundOpening(g){if(g.status!=='playing')return;playEffect(g.bet?'coin':'deal')}
function soundGameUpdate(prev,g){
 if(!prev||prev.code!==g.code)return;
 if(prev.round!==g.round||prev.status==='waiting'&&g.status==='playing'){soundRoundOpening(g);return}
 const events=(g.motion||[]).filter(e=>e.id>(prev.motionSeq||0));
 if(events.some(e=>e.type==='bet'&&e.amount>0))playEffect('coin');
 if(events.some(e=>['draw','replace','discard','power','peek','spy','swap','match','miss'].includes(e.type)))playEffect('flip');
 if(g.status==='finished'&&prev.status!=='finished')playEffect('round');
}
musicToggle.onchange=()=>{
 musicEnabled=musicToggle.checked;
 try{localStorage.setItem('cactusMusic',musicEnabled?'on':'off')}catch{}
 if(musicEnabled)unlockSound(true);else syncMusic();
};
sfxToggle.onchange=()=>{
 sfxEnabled=sfxToggle.checked;
 try{localStorage.setItem('cactusSfx',sfxEnabled?'on':'off')}catch{}
 if(sfxEnabled)unlockSound(true);else stopEffects();
};
function soundInteraction(e){
 if(!e.isTrusted||[musicToggle,sfxToggle].some(control=>control.labels[0]?.contains(e.target))||e.type==='keydown'&&(e.repeat||e.ctrlKey||e.metaKey||e.altKey))return;
 unlockSound(true);
}
document.addEventListener('click',soundInteraction,true);
document.addEventListener('keydown',soundInteraction,true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)syncMusic();else unlockSound()});
unlockSound();
function roomCodeFrom(text,origin){
 const value=String(text??'').trim();
 if(/^[A-Z2-9]{7}$/i.test(value))return value.toUpperCase();
 try{
  const url=new URL(value);
  if(url.origin!==origin||url.pathname!=='/'||url.searchParams.getAll('room').length!==1)return '';
  const code=url.searchParams.get('room');
  return /^[A-Z2-9]{7}$/i.test(code)?code.toUpperCase():'';
 }catch{return '';}
}
const initialCode=roomCodeFrom(location.href,location.origin);if(initialCode)$('joinCode').value=initialCode;

function selectSection(kind,key){
 document.querySelectorAll('[data-'+kind+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[kind]===key)));
 document.querySelectorAll('[data-'+kind+'-page]').forEach(p=>p.hidden=p.dataset[kind+'Page']!==key);
 const current=document.querySelector('[data-'+kind+'-page="'+key+'"]');softAppear(current);
 scheduleFit();
}
for(const kind of ['rules','profile'])document.querySelectorAll('[data-'+kind+']').forEach(b=>b.onclick=()=>selectSection(kind,b.dataset[kind]));
function selectInfo(key){
 for(const b of document.querySelectorAll('[data-info]'))b.setAttribute('aria-pressed',String(b.dataset.info===key));
 $('guidePanel').hidden=key!=='guide';$('activityPanel').hidden=key!=='activity';softAppear(key==='guide'?$('guidePanel'):$('activityPanel'));
}
selectInfo('guide');
document.querySelectorAll('[data-info]').forEach(b=>b.onclick=()=>{selectInfo(b.dataset.info);scheduleFit()});
function closeInfo(){$('tableInfo').classList.remove('info-open');$('tableInfoBtn').setAttribute('aria-expanded','false')}
$('tableInfoBtn').onclick=()=>{const open=$('tableInfo').classList.toggle('info-open');$('tableInfoBtn').setAttribute('aria-expanded',String(open));scheduleFit()};
$('closeInfo').onclick=closeInfo;
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeInfo()});
function pageControls(el,page,count,onChange,label){
 el.replaceChildren();el.hidden=count<=1;if(count<=1)return;
 const prev=document.createElement('button'),next=document.createElement('button'),caption=document.createElement('span');
 prev.type=next.type='button';prev.textContent='‹';next.textContent='›';prev.setAttribute('aria-label','Previous '+label);next.setAttribute('aria-label','Next '+label);prev.disabled=page===0;next.disabled=page>=count-1;caption.textContent=(page+1)+' / '+count;
 prev.onclick=()=>onChange(page-1);next.onclick=()=>onChange(page+1);el.append(prev,caption,next);
}
function listPage(list,pager,page,size,onChange,label){
 const el=$(list),items=[...el.children],count=Math.max(1,Math.ceil(items.length/size));page=Math.max(0,Math.min(page,count-1));
 items.forEach((item,i)=>item.hidden=i<page*size||i>=(page+1)*size);
 pageControls($(pager),page,count,p=>{onChange(p);listPage(list,pager,p,size,onChange,label)},label);return page;
}
let fitQueued=false;
function fitContent(content,available){
 if(!content||!content.getClientRects().length)return;
 content.style.zoom='1';
 const needed=content.getBoundingClientRect().height;
 if(needed>available&&available>0){content.style.zoom=String(Math.max(.35,Math.min(1,available/needed*.985)))}
}
function fitViewport(){
 fitQueued=false;
 if(!$('lobby').hidden){document.querySelector('.intro-content').style.zoom='1'}
 const side=$('tableInfo');if(!$('game').hidden&&side.getClientRects().length){const head=side.querySelector('.info-head'),panel=[...side.querySelectorAll('.panel')].find(p=>!p.hidden),st=getComputedStyle(side);fitContent(panel,side.clientHeight-head.offsetHeight-parseFloat(st.paddingTop)-parseFloat(st.paddingBottom)-10)}
 for(const dlg of document.querySelectorAll('dialog[open]')){const content=dlg.querySelector('.dialog-content,.result-inner'),s=getComputedStyle(dlg);if(dlg.id==='rules'&&s.getPropertyValue('--mobile-rules-scroll').trim()==='1'){content.style.removeProperty('zoom');continue}fitContent(content,Math.min(document.documentElement.clientHeight,window.visualViewport?.height||Infinity)-24-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom)-4)}
}
function scheduleFit(){if(!fitQueued){fitQueued=true;requestAnimationFrame(fitViewport)}}
addEventListener('resize',scheduleFit);window.visualViewport?.addEventListener('resize',scheduleFit);document.fonts?.ready.then(scheduleFit);
new MutationObserver(scheduleFit).observe(document.querySelector('.shell'),{subtree:true,attributes:true,attributeFilter:['hidden'],childList:true});
for(const dlg of document.querySelectorAll('dialog'))new MutationObserver(scheduleFit).observe(dlg,{subtree:true,attributes:true,attributeFilter:['open','hidden'],childList:true,characterData:true});
scheduleFit();
function softAppear(el){if(!el||reducedMotion())return;el.animate([{opacity:.45,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.22,.68,.24,1)'})}
function enterView(el){if(!el||reducedMotion())return;el.animate(el.id==='game'?[{opacity:.5},{opacity:1}]:[{opacity:.25,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:340,easing:'cubic-bezier(.22,.68,.24,1)'})}
function error(msg){$(G?'gameError':'lobbyError').textContent=msg||''}
async function api(route,body){const r=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok){if(d.game)update(d.game);throw new Error(d.error||'Unable to connect to table.')}return d}
let authBusy=false;
function resetAuth(){ $('authError').textContent='';$('authOptions').hidden=false;$('newKeyPanel').hidden=true;$('newKey').value='';$('recoveryKey').value='';}
$('loginBtn').onclick=()=>{if(G){error('Return to the lobby before creating or restoring a profile.');return}resetAuth();$('authDialog').showModal()};
$('closeAuth').onclick=()=>{if(!$('newKeyPanel').hidden&&!confirm('Have you saved your recovery key?'))return;$('authDialog').close();resetAuth()};
$('authDialog').addEventListener('cancel',e=>{if(!$('newKeyPanel').hidden&&!confirm('Have you saved your recovery key?'))e.preventDefault();else resetAuth()});
async function authAction(route,payload){if(authBusy)return;authBusy=true;$('authError').textContent='';$('createProfile').disabled=true;try{const d=await api(route,payload);profile=d.profile;renderProfile();if(d.key){$('authOptions').hidden=true;$('newKeyPanel').hidden=false;$('newKey').value=d.key;}else{$('authDialog').close();resetAuth()}}catch(e){$('authError').textContent=e.message}finally{authBusy=false;$('createProfile').disabled=false}}
$('createProfile').onclick=()=>authAction('auth-create',{nickname:name()});
$('restoreProfile').onsubmit=e=>{e.preventDefault();authAction('auth-login',{key:$('recoveryKey').value.trim()})};
async function copyKey(input,button){try{await navigator.clipboard.writeText($(input).value);const b=$(button),text=b.textContent;b.textContent='Copied!';setTimeout(()=>b.textContent=text,1200)}catch{$(input).select()}}
$('copyNewKey').onclick=()=>copyKey('newKey','copyNewKey');
$('doneAuth').onclick=()=>{$('authDialog').close();resetAuth()};
$('showKeyBtn').onclick=async()=>{if(!$('savedKeyPanel').hidden){$('savedKeyPanel').hidden=true;$('savedKey').value='';return}try{const d=await api('auth-key',{});$('savedKey').value=d.key;$('savedKeyPanel').hidden=false;}catch(e){$('profileError').textContent=e.message}};
$('copySavedKey').onclick=()=>copyKey('savedKey','copySavedKey');
$('profileDialog').addEventListener('close',()=>{$('savedKeyPanel').hidden=true;$('savedKey').value=''});
$('signoutBtn').onclick=async()=>{if(G){$('profileError').textContent='Return to the lobby before signing out.';return}try{await api('auth-logout',{});profile=null;renderProfile();$('profileDialog').close();$('savedKey').value='';$('savedKeyPanel').hidden=true;}catch(e){$('profileError').textContent=e.message}};

function setCrest(el,n){el.hidden=n<2;if(n>=2){el.querySelector('b').textContent=n;el.title='Best win streak: '+n;el.setAttribute('aria-label',n+' consecutive wins, personal best')}}
function crest(n){const el=document.createElement('span');el.className='streak-crest mini-crest';el.innerHTML='<i></i><b></b>';setCrest(el,n||0);return el}
function renderProfile(){
 $('loginBtn').hidden=!!profile;$('profileBtn').hidden=!profile;
 if(!profile)return;
 $('profileNavName').textContent=profile.nickname;setCrest($('navStreak'),profile.best_streak);
 $('profileName').textContent=profile.nickname;setCrest($('profileStreak'),profile.best_streak);
 $('profileBalance').textContent=cash(profile.balance);$('profileWins').textContent=profile.wins;$('profileLosses').textContent=profile.losses;$('profileTies').textContent=profile.ties;
 let total=profile.wins+profile.losses+profile.ties;
 $('profileRounds').textContent=total;$('profileRate').textContent=(total?Math.round(profile.wins*100/total):0)+'%';$('profileCurrent').textContent=profile.streak;$('profileBest').textContent=profile.best_streak;
 $('profilePayout').textContent=cash(profile.biggest_pot);$('profilePeak').textContent=cash(profile.highest_balance);$('profileWagered').textContent='Total wagered: '+cash(profile.total_wagered);
 $('profileNickname').value=profile.nickname;$('nickname').value=profile.nickname;
 $('profileActive').hidden=!profile.active_room;$('profileActiveText').textContent=profile.active_room?(profile.active_status==='finished'?'Completed round · rematch available':profile.active_status==='waiting'?'Waiting in the friend lobby':profile.active_status==='queued'?'Waiting for the next round':'Round in progress')+' · '+profile.active_room:'';
 const hist=$('profileHistory');hist.replaceChildren();
 if(!profile.history.length){const p=document.createElement('p');p.textContent='No completed rounds yet.';hist.append(p);}
 for(const round of profile.history){const row=document.createElement('div');row.className='history-row';const result=document.createElement('b');result.className='history-'+round.result;result.textContent={win:'Won',loss:'Lost',tie:'Tied'}[round.result];const mode=document.createElement('span');mode.textContent=(round.mode==='bot'?'1v1':round.mode==='party'?'Party':'Friend')+' · '+round.score+' pts';const net=document.createElement('strong');net.className=round.net>0?'money-up':round.net<0?'money-down':'';net.textContent=round.net>0?'+'+cash(round.net):round.net<0?'-'+cash(-round.net):'$0';row.append(result,mode,net);hist.append(row)}
 historyPage=listPage('profileHistory','historyPager',historyPage,4,p=>historyPage=p,'rounds');
}
async function refreshProfile(){try{const d=await api('profile',{nickname:name()});profile=d.profile;renderProfile()}catch(e){if($('profileDialog').open)$('profileError').textContent=e.message}}
async function resumeProfile(){if(profileBusy)return;profileBusy=true;$('profileError').textContent='';try{if(G?.code===profile?.active_room){$('profileDialog').close();return}if(G)throw new Error('Leave your current table first.');const d=await api('resume',{});$('profileDialog').close();persist(d)}catch(e){$('profileError').textContent=e.message}finally{profileBusy=false}}
$('profileBtn').onclick=async()=>{$('profileError').textContent='';historyPage=0;selectSection('profile','overview');$('profileDialog').showModal();await refreshProfile()};
$('closeProfile').onclick=()=>$('profileDialog').close();$('resumeGame').onclick=resumeProfile;
$('abandonGame').onclick=async()=>{if(profileBusy||!profile?.active_room)return;if(profile.active_status==='playing'&&!confirm('Leave your table? This forfeits the round and any money you already wagered.'))return;profileBusy=true;try{if(G&&G.code===profile.active_room){$('profileDialog').close();await leave()}else{const d=await api('resume',{});await api('leave',{code:d.game.code,token:d.token});await refreshProfile();}}catch(e){$('profileError').textContent=e.message}finally{profileBusy=false}};
$('profileNameForm').onsubmit=async e=>{e.preventDefault();if(profileBusy)return;profileBusy=true;$('profileError').textContent='';try{const d=await api('profile-name',{nickname:$('profileNickname').value});profile=d.profile;renderProfile()}catch(e){$('profileError').textContent=e.message}finally{profileBusy=false}};
let clockUntil=0;
function paintClock(){
 const el=$('turnClock');
 const remaining=G?.turnDeadline?Math.max(0,Math.ceil((clockUntil-performance.now())/1000)):null;
 el.hidden=remaining===null;
 const solo=$('soloClock');
 solo.hidden=remaining===null||!(G?.mode==='bot'||G?.mode==='party');
 if(remaining===null)return;
 const label='Turn time: '+Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
 if(el.textContent!==label)el.textContent=label;
 if(!solo.hidden){
  if(solo.textContent!==label)solo.textContent=label;
  solo.classList.toggle('clock-low',remaining<=10);
 }
}
function syncClock(g){clockUntil=performance.now()+(g?.turnRemainingMs??0);paintClock()}
setInterval(paintClock,250);
function update(g){
 if(G&&g.code===G.code&&g.version<G.version)return;
 const prev=G, before=snapshot();clearMotion();G=g;syncClock(g);
 if(g.status==='playing'&&prev&&(prev.status==='waiting'||prev.round!==g.round||prev.status==='finished'))window.rodeoAnalytics?.('game_started',g.mode);
 if(g.status==='finished'&&prev?.status==='playing')window.rodeoAnalytics?.('round_completed',g.mode);
 if(prev&&(prev.round!==g.round||prev.phase!==g.phase||prev.turn!==g.turn)){matching=false;swapSlot=null;}
 let revealed=null;
 if(peek&&prev&&((g.motion||[]).some(e=>e.id>(prev.motionSeq||0)&&((['replace','match'].includes(e.type)&&e.p===peek.owner&&e.i===peek.i)||(e.type==='swap'&&((e.p===peek.owner&&e.i===peek.i)||(e.owner===peek.owner&&e.j===peek.i)))))||g.status==='finished'))peek=null;
 if(g.reveal&&g.reveal.id!==seenReveal){seenReveal=g.reveal.id;peek=g.reveal;revealed=peek;const id=seenReveal,code=g.code;
 setTimeout(()=>{if(G?.code===code&&seenReveal===id&&peek?.id===id){const hide=peek;peek=null;render();if(G.status==='playing')flipCard(cardNode(hide.owner,hide.i),hide.card,false)}},2700)}
 if(prev&&prev.round!==g.round){handPages={};activityPage=0;peek=null;seenReveal=g.reveal?.id||null;revealed=null}
 render();soundGameUpdate(prev,g);
 if(prev)animateStateChange(prev,g);
 if(g.status==='finished'&&prev?.status!=='finished')refreshProfile();
 if(prev&&(prev.round!==g.round||(prev.status==='waiting'&&g.status==='playing')))dealAnimation();
 else if(prev){animateEvents(prev,g,before);if(revealed&&g.status==='playing')flipCard(cardNode(revealed.owner,revealed.i),revealed.card,true);if(prev.status!=='finished'&&g.status==='finished')revealAnimation(g)}
}
function persist(d){handPages={};activityPage=0;closeInfo();session={code:d.game.code,token:d.token};localStorage.setItem('cactusSession',JSON.stringify(session));T=d.token;G=d.game;syncClock(G);seenReveal=G.reveal?.id||null;peek=null;shownResult=0;matching=false;swapSlot=null;$('lobby').hidden=true;$('game').hidden=false;$('homeBtn').hidden=false;render();enterView($('game'));if(G.version===0&&G.status==='playing'){dealAnimation();soundRoundOpening(G)}clearInterval(pollTimer);pollTimer=setInterval(poll,1800);refreshProfile();}
async function enter(route,mode){if(busy)return;busy=true;error('');const trigger=$(route==='join'?'joinBtn':mode==='party'?'partyBtn':mode==='bot'?'botBtn':'createBtn');trigger.setAttribute('aria-busy','true');document.querySelectorAll('#lobby button').forEach(b=>b.disabled=true);try{const body={name:name(),mode,difficulty:$('difficulty').value,bettingEnabled:$('bettingEnabled').checked,code:$('joinCode').value.trim().toUpperCase()};if(route==='join'){const saved=JSON.parse(localStorage.getItem('cactusSession')||'null');if(saved?.code===body.code)body.token=saved.token}const d=await api(route,body);busy=false;persist(d);if(mode==='friend')window.rodeoAnalytics?.(route==='join'?'room_joined':'room_created',mode);if(d.game.status==='playing')window.rodeoAnalytics?.('game_started',mode)}catch(e){error(e.message)}finally{busy=false;trigger.removeAttribute('aria-busy');document.querySelectorAll('#lobby button').forEach(b=>b.disabled=false)}}
const connectionNotice='Connection interrupted. Reconnecting…';
async function poll(){
 if(!G||busy||polling||document.hidden)return;
 const code=G.code,token=T;
 const sameSession=()=>G?.code===code&&T===token;
 polling=true;
 try{
  const d=await api('state',{code,token,knownVersion:G.version});
  if(!sameSession())return;
  // A successful unchanged response still proves the connection is back.
  if($('gameError').textContent===connectionNotice)error('');
  if(d.game?.code===code&&d.game.version>G.version)update(d.game);
 }catch{if(sameSession())error(connectionNotice);}
 finally{polling=false;}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
addEventListener('online',poll);
async function move(action,keyboardDrawFrom=null){if(!G||busy)return;busy=true;error('');const code=G.code;$('table').classList.add('processing');$('actionBar').setAttribute('aria-busy','true');try{let d=await api('move',{code,token:T,version:G.version,gameVersion:G.gameVersion,round:G.round,action});busy=false;if(G&&G.code===code){
 const resumeKeyboard=keyboardDrawFrom&&document.activeElement===keyboardDrawFrom&&G.mode!=='friend';
 update(d.game);
 if(resumeKeyboard&&G.phase==='held'&&G.turn===G.me){
  (document.querySelector('#myHand button:not(:disabled)')||document.querySelector('#actions button:not(:disabled)'))?.focus({preventScroll:true});
 }
 }}catch(e){busy=false;error(e.message);if(G)render()}finally{busy=false;$('table').classList.remove('processing');$('actionBar').removeAttribute('aria-busy')}}
async function leave(){
 if(busy)return;
 if(G){busy=true;try{await api('leave',{code:G.code,token:T})}catch(e){error(e.message);busy=false;return}finally{busy=false}}
 closeInfo();clearMotion();if($('result').open)$('result').close();clearInterval(pollTimer);G=null;syncClock(null);syncMusic();T=null;session=null;matching=false;peek=null;swapSlot=null;localStorage.removeItem('cactusSession');history.replaceState({},'',location.pathname);$('game').hidden=true;$('lobby').hidden=false;$('homeBtn').hidden=true;enterView($('lobby'));$('lobbyError').textContent='';await refreshProfile();
}

$('botBtn').onclick=()=>enter('create','bot');$('partyBtn').onclick=()=>enter('create','party');$('createBtn').onclick=()=>enter('create','friend');$('joinBtn').onclick=()=>enter('join','friend');$('joinCode').oninput=e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'');$('joinCode').onkeydown=e=>{if(e.key==='Enter')$('joinBtn').click()};
$('homeBtn').onclick=()=>{if(!G||G.status!=='playing'||confirm('Leave this game? An unfinished round is forfeited, and any wagered play money stays in the pot.'))leave()};$('resultHome').onclick=leave;
$('rulesBtn').onclick=()=>{selectSection('rules','cards');$('rules').showModal()};$('closeRules').onclick=$('doneRules').onclick=()=>$('rules').close();$('viewBoard').onclick=()=>$('result').close();$('rematch').onclick=()=>{$('result').close();move({type:'rematch'})};
function pasteRoomCode(e){
 const text=e.clipboardData?.getData('text/plain')||'';
 const code=roomCodeFrom(text,location.origin);
 if(!code){
  if(/^https?:\/\//i.test(text.trim())){e.preventDefault();error('Paste a Cactus Rodeo invite link or a 7-character room code.');}
  return;
 }
 e.preventDefault();$('joinCode').value=code;error('');
}
$('joinCode').addEventListener('paste',pasteRoomCode);
let shareTimer;
async function copyRoomValue(kind){
 if(!G||G.mode!=='friend')return;
 const isCode=kind==='code',value=isCode?G.code:location.origin+'/?room='+G.code;
 const feedback=$('inviteFeedback');
 try{
  await navigator.clipboard.writeText(value);
  if(!isCode)window.rodeoAnalytics?.('invite_shared','friend');
  clearTimeout(shareTimer);feedback.textContent=isCode?'Room code copied':'Invite link copied';
  shareTimer=setTimeout(()=>{feedback.textContent='';},1800);
 }catch{prompt(isCode?'Copy this room code:':'Copy this invitation link:',value);}
}
$('copyCode').onclick=()=>copyRoomValue('code');
$('copyBtn').onclick=()=>copyRoomValue('link');
function power(c){if(!c)return null;return c.r==='Q'?'Swap':['J','10','9'].includes(c.r)?'Spy':['8','7','6'].includes(c.r)?'Peek':null}
function face(el,c){el.replaceChildren();el.className='playing-card face'+ (['♥','♦'].includes(c.s)?' red':'');const corner=document.createElement('span');corner.className='corner';corner.textContent=c.r;const suit=document.createElement('span');suit.textContent=c.s;corner.append(suit);const center=document.createElement('span');center.className='pip';center.textContent=c.s;const bottom=corner.cloneNode(true);bottom.classList.add('flip');el.append(corner,center,bottom);el.setAttribute('data-rank',c.r)}
function back(el){el.removeAttribute('data-rank');el.replaceChildren();el.className='playing-card card-back';const mark=document.createElement('span');mark.textContent='✳';const tiny=document.createElement('small');tiny.textContent='CACTUS RODEO';el.append(mark,tiny)}
let motionEpoch=0;
function reducedMotion(){return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches}
function rect(el){if(!el)return null;const r=el.getBoundingClientRect();return r.width&&r.height?{left:r.left,top:r.top,width:r.width,height:r.height}:null}
function cardNode(p,i){return document.querySelector('[data-card-key="'+p+':'+i+'"]')}
function snapshot(){const slots={};document.querySelectorAll('[data-card-key]').forEach(e=>{slots[e.dataset.cardKey]=rect(e)});return {stock:rect($('stock')),discard:rect($('discard')),held:rect($('heldCard')),slots}}
function clearMotion(){motionEpoch++;$('motionLayer')?.replaceChildren();document.querySelectorAll('.motion-hidden').forEach(e=>e.classList.remove('motion-hidden'));const toast=$('tableToast');if(toast){toast.getAnimations().forEach(a=>a.cancel());toast.textContent='';toast.className='table-toast'}}
function cardElement(c){const e=document.createElement('div');c?.r?face(e,c):back(e);e.classList.add('motion-card');return e}
function positionGhost(el,r){Object.assign(el.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});el.style.setProperty('--ghost-size',r.width+'px');$('motionLayer').append(el)}
function finishAnimation(a){return a.finished.catch(()=>{})}
async function flyCard(from,to,c=null,opts={}){
 if(reducedMotion()||!from||!to)return;
 const epoch=motionEpoch,ghost=cardElement(c),target=opts.target,hide=opts.hide!==false;
 if(target&&hide)target.classList.add('motion-hidden');
 positionGhost(ghost,from);
 const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2,sx=to.width/from.width,sy=to.height/from.height;
 const bend=opts.bend??-Math.min(48,Math.max(12,Math.abs(dx)*.11)),tilt=opts.tilt??(dx>0?10:-10);
 const a=ghost.animate([{transform:'translate3d(0,0,0) rotate(0deg) scale(1)',opacity:opts.fadeIn?0:1,offset:0},{transform:'translate3d('+(dx*.56)+'px,'+(dy*.56+bend)+'px,0) rotate('+tilt+'deg) scale('+((1+sx)/2*1.06)+','+((1+sy)/2*1.06)+')',opacity:1,offset:.54},{transform:'translate3d('+dx+'px,'+dy+'px,0) rotate(0) scale('+sx+','+sy+')',opacity:1,offset:1}],{duration:opts.duration||420,delay:opts.delay||0,easing:'cubic-bezier(.22,.68,.24,1)',fill:'both'});
 await finishAnimation(a);ghost.remove();if(epoch===motionEpoch&&target&&hide){target.classList.remove('motion-hidden');if(target.isConnected&&!target.classList.contains('slot-empty'))target.animate([{filter:'brightness(1.18)'},{filter:'brightness(1)'}],{duration:170})}
}
async function flipCard(target,card,toFace=true,delay=0){
 if(!target||!card?.r||reducedMotion()||!rect(target))return;
 const epoch=motionEpoch,r=rect(target);target.classList.add('motion-hidden');
 const scene=document.createElement('div');scene.className='flip-scene';positionGhost(scene,r);
 const inner=document.createElement('div');inner.className='flip-inner';const a=cardElement(null),b=cardElement(card);a.classList.add('flip-side','flip-back');b.classList.add('flip-side','flip-face');inner.append(a,b);scene.append(inner);
 const from=toFace?0:180,to=toFace?180:0;
 const anim=inner.animate([{transform:'rotateY('+from+'deg) scale(1)'},{transform:'rotateY('+((from+to)/2)+'deg) scale(1.065)'},{transform:'rotateY('+to+'deg) scale(1)'}],{duration:430,delay,easing:'cubic-bezier(.32,.04,.18,1)',fill:'both'});
 await finishAnimation(anim);scene.remove();if(epoch===motionEpoch)target.classList.remove('motion-hidden');
}
function dealAnimation(){
 if(reducedMotion())return;const start=rect($('stock'));if(!start)return;
 const slots=[...document.querySelectorAll('[data-card-key]')].filter(e=>!e.classList.contains('slot-empty'));
 slots.sort((a,b)=>{const [ap,ai]=a.dataset.cardKey.split(':').map(Number),[bp,bi]=b.dataset.cardKey.split(':').map(Number);return ai-bi||ap-bp});
 slots.forEach((el,i)=>flyCard(start,rect(el),null,{target:el,delay:i*38,duration:390,fadeIn:true,bend:-20,tilt:i%2?12:-12}));
}
function revealAnimation(g){if(reducedMotion())return;let i=0;g.hands.forEach((h,p)=>h.forEach((c,j)=>{if(c?.r)flipCard(cardNode(p,j),c,true,380+Math.min(340,i++*16))}))}
function tableToast(text,kind='info'){
 const el=$('tableToast');if(!el)return;el.getAnimations().forEach(a=>a.cancel());el.textContent=text;el.className='table-toast '+kind;
 if(reducedMotion()){const epoch=motionEpoch;setTimeout(()=>{if(epoch===motionEpoch)el.textContent=''},1400);return}
 const epoch=motionEpoch;const a=el.animate([{opacity:0,transform:'translate(-50%,-6px) scale(.94)'},{opacity:1,transform:'translate(-50%,0) scale(1)',offset:.14},{opacity:1,transform:'translate(-50%,0) scale(1)',offset:.79},{opacity:0,transform:'translate(-50%,-6px) scale(.97)'}],{duration:1650,easing:'ease-out',fill:'both'});
 finishAnimation(a).then(()=>{if(epoch===motionEpoch&&el.textContent===text){el.textContent='';el.className='table-toast'}});
}
function anchorFor(p,snap){let r=snap.slots[p+':0'];if(r)return r;const seat=document.querySelector('[data-seat="'+p+'"]');const sr=rect(seat)||rect($('myHand'));return sr?{left:sr.left+sr.width/2-24,top:sr.top+sr.height/2-30,width:48,height:60}:null}
function flyChips(p,amount,payout=false){
 if(!amount||reducedMotion())return;
 const seat=rect(seatNode(p)),pot=rect($('potDisplay'))||rect($('potHeader')),from=payout?pot:seat,to=payout?seat:pot;
 if(!from||!to)return;
 let n=Math.min(4,Math.ceil(amount/10)),epoch=motionEpoch;
 for(let i=0;i<n;i++){const chip=document.createElement('div');chip.className='chip-motion gold-chip';chip.textContent='✦';positionGhost(chip,{left:from.left+from.width/2-12+i*3,top:from.top+from.height/2-12,width:24,height:24});
 const x=to.left+to.width/2-from.left-from.width/2-i*3,y=to.top+to.height/2-from.top-from.height/2;
 const a=chip.animate([{transform:'translate(0,0) rotate(0deg)',opacity:1},{transform:'translate('+x*.48+'px,'+(y*.48-28)+'px) rotate(65deg)',opacity:1,offset:.55},{transform:'translate('+x+'px,'+y+'px) rotate(160deg) scale(.6)',opacity:0}],{duration:440,delay:i*65,easing:'cubic-bezier(.25,.72,.3,1)',fill:'both'});
 finishAnimation(a).then(()=>{chip.remove();if(epoch===motionEpoch&&!$('potDisplay').hidden&&!payout)(rect($('potDisplay'))?$('potDisplay'):$('potHeader')).animate([{scale:1},{scale:1.06},{scale:1}],{duration:230})});}
}
function seatNode(p){return p===G?.me?document.querySelector('.table-bottom .seat'):document.querySelector('[data-seat="'+p+'"] .seat')}
function flashTable(kind){const el=$('tableFlash');if(!el||reducedMotion())return;el.className='table-flash '+kind;el.getAnimations().forEach(a=>a.cancel());el.animate([{opacity:0},{opacity:.65,offset:.25},{opacity:0}],{duration:800,easing:'ease-out'})}
function pulse(el){if(!el||reducedMotion()||!el.getClientRects().length)return;el.animate([{filter:'brightness(1)',scale:1},{filter:'brightness(1.35)',scale:1.045},{filter:'brightness(1)',scale:1}],{duration:360,easing:'ease-out'})}
function updateBalanceHighlights(prev,g){
 if(!g.bet||!prev.bet)return;
 if(g.bet.pot!==prev.bet.pot||g.bet.settled!==prev.bet.settled)pulse($('potHeader'));
 g.chips.forEach((v,p)=>{if(v!==prev.chips[p]){pulse(document.querySelector('[data-score="'+p+'"]'));pulse(seatNode(p));}});
}
function seatFeedback(p,label,tone='neutral'){
 if(reducedMotion())return;
 const anchor=rect(seatNode(p));if(!anchor)return;
 const badge=document.createElement('span');badge.className='seat-feedback '+tone;badge.textContent=label;
 $('motionLayer').append(badge);const w=badge.offsetWidth;
 badge.style.left=Math.max(5,Math.min(innerWidth-w-5,anchor.left+(anchor.width-w)/2))+'px';
 badge.style.top=Math.max(5,anchor.top-22)+'px';
 const a=badge.animate([{opacity:0,transform:'translateY(4px) scale(.92)'},{opacity:1,transform:'translateY(-6px) scale(1)',offset:.15},{opacity:1,transform:'translateY(-10px)',offset:.70},{opacity:0,transform:'translateY(-18px)'}],{duration:1080,easing:'ease-out',fill:'both'});finishAnimation(a).then(()=>badge.remove());
}
function animateStateChange(prev,g){
 if(reducedMotion())return;
 if(g.status==='playing' && prev.turn!==g.turn){pulse(seatNode(g.turn));if(g.turn===g.me)pulse($('actionEmblem'))}
 if(g.round!==prev.round){pulse($('roundLabel'));flashTable('flash-gold')}
 updateBalanceHighlights(prev,g);
 if(g.status==='finished'&&prev.status!=='finished'){
  const epoch=motionEpoch,code=g.code,round=g.round;
  setTimeout(()=>{if(epoch!==motionEpoch||G?.code!==code||G.round!==round||G.status!=='finished')return;const wins=g.winners||g.bet?.winners||[];flashTable(wins.includes(g.me)?'flash-gold':'flash-teal');for(const p of wins){pulse(seatNode(p));if(g.bet?.payouts[p])flyChips(p,g.bet.payouts[p],true)}},880)
 }
}
function resultCelebration(won,tie){
 const dlg=$('result'),sparks=$('resultSparks');dlg.dataset.outcome=won?'win':tie?'tie':'loss';sparks.replaceChildren();
 if(!won||tie||reducedMotion())return;
 for(let i=0;i<18;i++){const p=document.createElement('i');const a=i*(Math.PI*2/18),r=55+(i%3)*12;p.style.setProperty('--sx',Math.cos(a)*r+'px');p.style.setProperty('--sy',Math.sin(a)*r+'px');p.style.setProperty('--sd',(i%4)*38+'ms');p.style.setProperty('--sr',i*37+'deg');sparks.append(p)}
}
function animateEvents(prev,g,before){
 const events=(g.motion||[]).filter(e=>e.id>(prev.motionSeq||0));if(!events.length)return;
 const now=snapshot(),epoch=motionEpoch;let delay=0;const feedback=new Map();
 const cardRect=(p,i)=>now.slots[p+':'+i]||before.slots[p+':'+i],oldRect=(p,i)=>before.slots[p+':'+i]||cardRect(p,i);
 for(const e of events){
  const own=e.p===g.me,source=e.source==='discard'?before.discard:before.stock;
  const next=events.find(x=>x.id>e.id&&x.p===e.p&&['replace','discard','power'].includes(x.type));
  if(e.type==='draw'){
   feedback.set(e.p,['Drew a card','neutral']);
   if(own&&g.drawn){
    const target=$('heldCard'),to=rect(target);flyCard(source,to,e.source==='discard'?prev.discard:null,{target,delay,duration:350}).then(()=>{if(epoch===motionEpoch&&e.source!=='discard'&&G?.drawn)flipCard(target,g.drawn,true)});
   }else{const to=next?.type==='replace'?cardRect(e.p,next.i):anchorFor(e.p,now);flyCard(source,to,null,{delay,duration:330});}
   delay+=own?120:175;
  }else if(e.type==='replace'){
   feedback.set(e.p,['Replaced','neutral']);const dest=cardNode(e.p,e.i),from=oldRect(e.p,e.i);
   if(own&&prev.drawn)flyCard(before.held,rect(dest),prev.drawn,{target:dest,delay,duration:380,bend:16}).then(()=>{if(epoch===motionEpoch&&G?.status==='playing')flipCard(dest,prev.drawn,false)});
   flyCard(from,now.discard,e.card,{target:$('discard'),hide:events.at(-1)===e,delay:delay+60,duration:360,bend:-18});delay+=100;
  }else if(e.type==='discard'||e.type==='power'){
   feedback.set(e.p,[e.type==='power'?(power(e.card)||'Power'):'Discarded',e.type==='power'?'power':'neutral']);const from=own&&prev.drawn?before.held:anchorFor(e.p,before);flyCard(from,now.discard,e.card,{target:$('discard'),hide:events.at(-1)===e,delay,duration:370});
   if(own&&e.type==='power')tableToast(power(e.card)||'Power card','power-toast');delay+=100;
  }else if(e.type==='match'){
   feedback.set(e.p,['Matched!','good']);flashTable('flash-gold');
   flyCard(oldRect(e.p,e.i),now.discard,e.card,{target:$('discard'),hide:events.at(-1)===e,delay,duration:380});tableToast((own?'You matched!':g.players[e.p].name+' matched!'),'positive-toast');delay+=100;
  }else if(e.type==='miss'){
   feedback.set(e.p,['+'+e.added+' cards','bad']);flashTable('flash-red');
   const count=g.hands[e.p]?.length||0;for(let k=0;k<e.added;k++){const dest=cardNode(e.p,count-e.added+k);flyCard(before.stock,rect(dest),null,{target:dest,delay:delay+80+k*100,duration:340})}tableToast(own?'Wrong match · +'+e.added+' cards':g.players[e.p].name+' missed a match','negative-toast');delay+=70;
  }else if(e.type==='swap'){
   feedback.set(e.p,['Swapped','power']);flashTable('flash-teal');
   const a=cardNode(e.p,e.i),b=cardNode(e.owner,e.j);flyCard(oldRect(e.p,e.i),rect(b),null,{target:b,delay,duration:420,bend:-24});flyCard(oldRect(e.owner,e.j),rect(a),null,{target:a,delay,duration:420,bend:24});tableToast(own?'Cards swapped':g.players[e.p].name+' swapped cards','power-toast');delay+=100;
  }else if(e.type==='peek'){feedback.set(e.p,[e.owner===e.p?'Peeked':'Spied','power']);}
  else if(e.type==='bet'){flyChips(e.p,e.amount);feedback.set(e.p,[e.action==='fold'?'Folded':e.action==='check'?'Checked':(e.action==='call'?'Called ':prev.bet?.current?'Raised ':'Bet ')+cash(e.amount),e.action==='fold'?'bad':'gold'])}
  else if(e.type==='cactus'){feedback.set(e.p,['CACTUS!','gold']);flashTable('flash-gold');tableToast((own?'You':g.players[e.p].name)+' called CACTUS!','cactus-toast')}
 }
 if(g.status!=='finished')for(const [p,[label,tone]] of feedback)seatFeedback(p,label,tone);
}

function button(label,fn,cls='outline',disabled=false){let b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.disabled=disabled;b.onclick=fn;$('actions').append(b)}
function choose(owner,i){if(!G||!G.hands[owner][i]||busy||G.bet?.folded[G.me]||G.bet?.folded[owner])return;const own=owner===G.me;if(matching&&own){matching=false;move({type:'match',i});return}if(G.turn!==G.me)return;if(G.phase==='held'&&own)move({type:'replace',i});else if(G.phase==='peek'&&own||G.phase==='spy'&&!own)move({type:'peek',i,owner});else if(G.phase==='swap'){if(own){swapSlot=i;render()}else if(swapSlot!==null){const j=i,i2=swapSlot;swapSlot=null;move({type:'swap',i:i2,j,owner})}}}
function hand(owner,id){const el=typeof id==='string'?$(id):id;el.replaceChildren();const own=owner===G.me,arr=G.hands[owner],myTurn=G.turn===G.me&&G.status==='playing';const pageCount=Math.max(1,Math.ceil(arr.length/4)),page=handPages[owner]=Math.min(handPages[owner]||0,pageCount-1);for(let i=page*4;i<Math.min(arr.length,page*4+4);i++){const card=arr[i],b=document.createElement('button');b.type='button';b.dataset.cardKey=owner+':'+i;b.setAttribute('aria-label',(own?'Your':G.players[owner].name||'Opponent')+' card '+(i+1));if(!card){b.className='playing-card slot-empty';b.textContent='✓';b.disabled=true}else if(G.status==='finished'){face(b,card);b.disabled=true}else{if(peek?.owner===owner&&peek.i===i)face(b,peek.card);else back(b);const clickable=!busy&&!G.bet?.folded[G.me]&&!G.bet?.folded[owner]&&!G.players[owner].departed&&G.status==='playing'&&(matching?own:myTurn&&((['held','peek'].includes(G.phase)&&own)||(G.phase==='spy'&&!own)||(G.phase==='swap'&&(own||swapSlot!==null))));b.disabled=!clickable;if(clickable)b.classList.add('actionable');if(own&&swapSlot===i)b.classList.add('selected');b.onclick=()=>choose(owner,i)}el.append(b)}if(pageCount>1){const pager=document.createElement('div');pager.className='pager hand-pager';pageControls(pager,page,pageCount,p=>{handPages[owner]=p;hand(owner,el)},(own?'your':G.players[owner].name+'’s')+' cards');el.append(pager)}}
function drawHint(g){
 if(!g.hands[g.me].some(Boolean)||(!g.canDrawStock&&!g.discard)){
  return g.caller===null?'You can call Cactus now.':'End your final turn to reveal the scores.';
 }
 if(g.caller!==null)return 'Cactus was called. Make your last move.';
 if(!g.discard)return 'Draw from the deck. Your cards stay face down, so remember where you put each card you keep.';
 if(!g.canDrawStock)return 'The deck is empty. Take the top discard.';
 return 'Draw from the deck or take the top discard.';
}
function stage(title,desc){const emblem=$('actionEmblem'),state=G.status==='finished'?'result':G.phase==='betting'?'bet':matching?'match':G.phase==='peek'||G.phase==='spy'||G.phase==='swap'?'power':G.caller!==null?'cactus':G.turn===G.me?'ready':'wait';emblem.dataset.state=state;$('actionBar').dataset.state=state;const el=$('turnStatus');if(el.textContent!==title){el.textContent=title;if(!reducedMotion())el.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'})}$('instruction').textContent=desc;}
// Decorate the same seat angles used by renderOpponents; the lower chair is always the viewer's.
function renderChairs(){
 const zone=$('tableChairs'),total=G.players.length;
 const layout=total+':'+G.me;
 if(zone.dataset.layout===layout)return;
 zone.dataset.layout=layout;zone.replaceChildren();
 for(let offset=0;offset<total;offset++){
  const angle=Math.PI/2+2*Math.PI*offset/total;
  const chair=document.createElement('div');
  chair.className='saloon-chair';
  chair.dataset.chairFor=(G.me+offset)%total;
  chair.style.setProperty('--chair-cos',Math.cos(angle).toFixed(6));
  chair.style.setProperty('--chair-sin',Math.sin(angle).toFixed(6));
  chair.style.setProperty('--chair-rotation',((angle-Math.PI/2)*180/Math.PI).toFixed(2)+'deg');
  zone.append(chair);
 }
}
function renderOpponents(ids){const zone=$('opponents');zone.replaceChildren();zone.classList.toggle('party-seats',ids.length>1);zone.style.setProperty('--seat-count',ids.length);const total=G.players.length;for(const owner of ids){const player=G.players[owner],name=player.name||'Waiting for friend',active=G.status==='playing'&&G.turn===owner;const seat=document.createElement('div');seat.className='opponent-seat'+(active?' active-seat':'')+(player.departed||G.bet?.folded[owner]?' folded-seat':'');seat.dataset.seat=owner;seat.classList.toggle('winner-seat',G.status==='finished'&&(G.winners||G.bet?.winners||[]).includes(owner));const angle=Math.PI/2+2*Math.PI*((owner-G.me+total)%total)/total;seat.style.setProperty('--seat-cos',Math.cos(angle).toFixed(6));seat.style.setProperty('--seat-sin',Math.sin(angle).toFixed(6));const header=document.createElement('div');header.className='seat';const avatar=document.createElement('span');avatar.className='avatar rival';avatar.dataset.emblem=['hat','horseshoe','bandana','skull','boot','tumbleweed','cactus'][((owner-G.me+total)%total-1)%7];avatar.textContent=name[0].toUpperCase();avatar.setAttribute('aria-hidden','true');const label=document.createElement('span');const strong=document.createElement('strong');strong.textContent=name;if(player.bestStreak>=2)strong.append(crest(player.bestStreak));const small=document.createElement('small');small.textContent=player.departed?'Left the table':G.bet?.folded[owner]?'Folded':G.hands[owner].filter(Boolean).length+' cards'+(G.bet?' · '+cash(G.chips[owner]):' · '+G.wins[owner]+'W');label.append(strong,small);header.append(avatar,label);if(active&&G.caller!==owner){const chip=document.createElement('span');chip.className='turn-chip';chip.textContent=G.phase==='betting'?'BETTING':'TURN';header.append(chip)}if(G.caller===owner&&!player.departed){const chip=document.createElement('span');chip.className='turn-chip cactus-chip';chip.textContent='CACTUS';header.append(chip)}const h=document.createElement('div');h.className='hand';seat.append(header,h);zone.append(seat);hand(owner,h)}}
function render(){if(!G)return;syncMusic();const m=G.me,others=G.players.map((_,i)=>i).filter(i=>i!==m),order=[m,...others],my=G.players[m].name,mine=G.turn===m&&G.status==='playing',party=G.mode==='party';$('game').classList.toggle('party-game',others.length>1);$('game').toggleAttribute('data-solo-play',party||G.mode==='bot');$('table').classList.add('round-table');$('table').dataset.players=G.players.length;renderChairs();$('table').classList.toggle('betting-open',G.phase==='betting'&&G.status==='playing');$('table').classList.toggle('chips-game',!!G.bet);$('potDisplay').hidden=!G.bet;$('potHeader').hidden=!G.bet;if(G.bet){$('potValue').textContent=$('potHeaderValue').textContent=cash(G.bet.settled?G.bet.awarded:G.bet.pot);$('potCaption').textContent=$('potHeaderCaption').textContent=G.bet.settled?'POT AWARDED':'TABLE POT';}$('modeLabel').textContent=party?'PARTY · '+difficultyLabel(G.difficulty).toUpperCase():G.mode==='bot'?'1V1 · '+difficultyLabel(G.difficulty).toUpperCase():'ONLINE · FRIEND ROOM';$('roundLabel').textContent='ROUND '+G.round;$('record').replaceChildren();for(const p of order){const el=document.createElement('div');el.dataset.score=p;el.className='score-item'+(G.turn===p&&G.status==='playing'?' score-active':'');el.append(document.createTextNode(p===m?'You':G.players[p].name||'Friend'));const b=document.createElement('b');b.textContent=G.bet?cash(G.chips[p]):G.wins[p];if(G.bet){el.classList.add('chip-score');el.title='Virtual game money · '+G.wins[p]+' round wins';if(G.bet.folded[p])el.classList.add('folded-score');}if(G.players[p].departed)el.classList.add('folded-score');el.append(b);$('record').append(el)}
$('roomTools').hidden=G.mode!=='friend';$('roomCode').textContent=G.code;$('roomSeats').textContent=G.mode==='friend'?G.seats+'/'+G.maxPlayers+' players':'';$('myName').textContent=my+' (you)';if(G.players[m].bestStreak>=2)$('myName').append(crest(G.players[m].bestStreak));$('myAvatar').textContent=my[0].toUpperCase();$('myCount').textContent=G.bet?.folded[m]?'Folded':G.hands[m].filter(Boolean).length+' cards'+(G.bet?' · '+cash(G.chips[m]):' · '+G.wins[m]+'W');$('myTurn').hidden=!mine;$('myTurn').textContent=G.phase==='betting'?'YOUR BET':'YOUR TURN';$('myHand').classList.toggle('folded-hand',!!G.bet?.folded[m]);renderOpponents(others);hand(m,'myHand');$('table').classList.toggle('your-turn',mine);$('table').classList.toggle('my-win',G.status==='finished'&&(G.winners||G.bet?.winners||[]).includes(m));$('table').classList.toggle('waiting-turn',G.status==='playing'&&!mine);$('deckCount').textContent=G.stock;$('stock').disabled=!mine||G.phase!=='draw'||matching||busy||!G.canDrawStock;$('stock').classList.toggle('actionable',!$('stock').disabled);$('stock').onclick=e=>move({type:'draw',source:'stock'},e.detail===0?e.currentTarget:null);
const dis=$('discard');if(G.discard)face(dis,G.discard);else{dis.className='playing-card empty';dis.textContent='EMPTY'}dis.disabled=!mine||G.phase!=='draw'||!G.discard||matching||busy;if(!dis.disabled)dis.classList.add('actionable');dis.onclick=e=>move({type:'draw',source:'discard'},e.detail===0?e.currentTarget:null);$('heldZone').hidden=!G.drawn;if(G.drawn)face($('heldCard'),G.drawn);$('heldPower').hidden=!G.drawn||!G.eligible||!power(G.drawn);$('heldPower').textContent=G.drawn&&G.eligible?power(G.drawn)||'':'';
$('activity').replaceChildren();G.log.forEach(item=>{let el=document.createElement('div');el.className='event';el.textContent=item.msg;$('activity').append(el)});activityPage=listPage('activity','activityPager',activityPage,4,p=>activityPage=p,'events');$('actions').replaceChildren();
if(G.status==='waiting'){
 const full=G.seats>=G.maxPlayers;
 if(G.queued){stage('You’re in for the next round','The current players will finish this round first. Keep this room open; you’ll be dealt in when they start a rematch.');return;}
 const canStart=G.players.length>=2;
 stage('Friend room · '+G.seats+'/'+G.maxPlayers,canStart?(m===0?'Start when everyone’s here.':'Your host will start the round.')+(full?' The room is full.':' You can invite more friends with the same code.'):'Share the room code. You need at least two players to start.');
 if(m===0)button('Start round',()=>move({type:'start'}),'primary',!canStart||busy);
 if(!full)button('Copy invite link',()=>$('copyBtn').click(),m===0?'outline':'primary');
 return;
}
if(G.status==='finished'){
 const needFriend=G.mode==='friend'&&G.seats<2;
 $('rematch').hidden=!!G.closed;$('rematch').disabled=needFriend||!!G.ready[m];
 stage('Round complete',needFriend?'Invite one more player to play again.':G.hasQueue?'New players will be dealt in when everyone still at the table chooses Rematch.':G.bet?'The pot has been awarded. Your play chips carry into the next round.':'All cards are revealed. Lowest score wins.');
 if(G.closed)button('Back to lobby',leave,'primary',busy);else if(needFriend)button('Copy invite link',()=>$('copyBtn').click(),'primary',busy);else button(G.ready[m]?'Waiting for other players…':'Rematch',()=>move({type:'rematch'}),'primary',G.ready[m]||busy);button('Round results',()=>{if(!$('result').open)$('result').showModal()},'outline');
 if(shownResult!==G.round){shownResult=G.round;const low=Math.min(...G.score),winners=G.winners|| (G.bet?.settled?G.bet.winners:order.filter(i=>G.score[i]===low)),won=winners.length===1&&winners[0]===m,tie=winners.length>1;
 $('rematch').hidden=!!G.closed;$('resultTitle').textContent=tie?'Tie for first!':won?'You won!':G.players[winners[0]].name+' wins!';
 const base=tie?winners.map(i=>i===m?'You':G.players[i].name).join(' & ')+' share the lowest score.':won?'You won the round.':'Better luck next round.';
 $('resultText').textContent=G.bet?base+' '+(G.bet.payouts[m]?'You collected '+cash(G.bet.payouts[m])+'.':'Pot: '+cash(G.bet.awarded)+'.')+' Balance: '+cash(G.chips[m])+'.':base;
 $('resultSymbol').textContent=tie?'◎':won?'✳':'✦';$('resultSymbol').dataset.emblem=tie?'horseshoe':won?'star':'hat';resultCelebration(won,tie);$('finalScores').replaceChildren();
 for(const p of [...order].sort((a,b)=>(G.bet?.folded[a]?1:0)-(G.bet?.folded[b]?1:0)||G.score[a]-G.score[b])){const d=document.createElement('div');if(winners.includes(p))d.className='winner';d.append(document.createTextNode(p===m?'You':G.players[p].name));const b=document.createElement('b');const satOut=G.players[p].forfeited||G.bet?.folded[p];b.textContent=G.players[p].forfeited?'Left':G.bet?.folded[p]?'Folded':G.score[p];if(satOut)b.className='folded-result';d.append(b,document.createTextNode(satOut?'': 'points'));if(G.bet){const payout=document.createElement('small');payout.className='payout';payout.textContent=G.bet.payouts[p]?'+'+cash(G.bet.payouts[p]):cash(G.chips[p])+' left';d.append(payout)}$('finalScores').append(d)}
 const code=G.code,round=G.round;setTimeout(()=>{if(G&&G.code===code&&G.round===round&&G.status==='finished'&&!$('result').open)$('result').showModal()},reducedMotion()?0:1590)}return
}
if($('result').open)$('result').close();
if(G.phase==='betting'&&G.bet){
 matching=false;const {due,raises}=G.bet.limits,opening=G.bet.stage==='opening';
 if(G.bet.folded[m])stage('You folded','Sit out this round. Your remaining balance carries into the next round.');
 else if(!mine)stage(G.players[G.turn].name+' is betting',(opening?'Opening bets':'Showdown')+' · '+cash(G.bet.pot)+' in the pot. Cards stay hidden.');
 else{
  stage(opening?'Your opening bet':'Your showdown bet',due?'Call '+cash(due)+', raise, or fold. Your balance: '+cash(G.chips[m])+'.':'Check or bet. Your balance: '+cash(G.chips[m])+'.');
  if(due)button('Call '+cash(due),()=>move({type:'bet',action:'call'}),'primary',busy);else button('Check',()=>move({type:'bet',action:'check'}),'primary',busy);
  for(const amount of raises)button((G.bet.current?'Raise +':'Bet ')+cash(amount),()=>move({type:'bet',action:'raise',amount}),'outline bet-btn',busy);
  if(due)button('Fold',()=>{move({type:'bet',action:'fold'})},'outline fold-btn',busy);
 }
 return;
}
if(G.bet?.folded[m]){stage('You folded','Watch this round. You’ll be dealt back in on the next round.');return;}
if(G.status==='cancelled'){stage('Table closed','Start a new game.');button('Back to lobby',leave,'primary');return;}
if(matching&&!G.discard)matching=false;
if(matching){stage('Find a match','Select one of your cards matching '+G.discard.r+' on the discard pile. Wrong guess = 2 penalty cards.');button('Cancel match',()=>{matching=false;render()});return}
if(!mine)stage(G.players[G.turn].name+'’s '+(G.caller!==null?'final turn':'turn'),G.caller===m?'You called Cactus. Each rival has one last turn.':G.caller!==null?G.players[G.caller].name+' called Cactus. Everyone else gets one final turn.':'You can still match the top discard while you wait.');
else if(G.phase==='draw'){stage(G.caller!==null?'Your final turn':'Your turn',drawHint(G));if(G.canDrawStock)button('Draw card',e=>move({type:'draw',source:'stock'},e.detail===0?e.currentTarget:null),'primary',busy);if(G.discard)button('Take discard',e=>move({type:'draw',source:'discard'},e.detail===0?e.currentTarget:null),'outline',busy);if(!G.hands[m].some(Boolean)||!G.canDrawStock&&!G.discard){button(G.caller===null?'Cactus!':'End turn',()=>move({type:G.caller===null?'cactus':'end'}),'primary',busy)}}
else if(G.phase==='held'){stage('Choose what to do','Select one of your hidden cards to replace it, or discard your draw.');button('Discard',()=>move({type:'discard'}),'outline',busy);if(G.eligible&&power(G.drawn))button('Use '+power(G.drawn),()=>move({type:'power'}),'primary',busy)}
else if(G.phase==='peek'||G.phase==='spy'){stage(G.phase==='peek'?'Peek at your card':'Spy on a rival’s card','Choose a highlighted card to reveal it briefly. Remember its location.');button('Skip',()=>move({type:'skipPower'}),'outline',busy)}
else if(G.phase==='swap'){stage('Swap two cards',swapSlot===null?'Choose one of your cards first.':'Now choose one of your opponent’s cards.');button('Skip',()=>move({type:'skipPower'}),'outline',busy)}
else if(G.phase==='finish'){stage('Move complete',G.caller!==null?'End your final turn. Cards and scores are revealed once the last turn is done.':'Think you have the lowest score? Call Cactus to give each rival one last turn.');button('End turn',()=>move({type:'end'}),'outline',busy);if(G.caller===null)button('Cactus!',()=>move({type:'cactus'}),'primary warm',busy)}
if(G.discard&&G.hands[m].some(Boolean)){button('Match a card',()=>{matching=true;swapSlot=null;render()},'outline match',busy)}
}
const hero=document.querySelector('.hero-art');if(hero){hero.addEventListener('pointermove',e=>{if(reducedMotion()||e.pointerType==='touch')return;const r=hero.getBoundingClientRect();hero.style.setProperty('--hero-x',((e.clientX-r.left)/r.width-.5)*7+'px');hero.style.setProperty('--hero-y',((e.clientY-r.top)/r.height-.5)*7+'px')});hero.addEventListener('pointerleave',()=>{hero.style.setProperty('--hero-x','0px');hero.style.setProperty('--hero-y','0px')})}
(async()=>{await refreshProfile();try{const saved=JSON.parse(localStorage.getItem('cactusSession')||'null');if(saved&&(!initialCode||initialCode===saved.code)){const d=await api('state',saved);persist({token:saved.token,game:d.game})}}catch{localStorage.removeItem('cactusSession')}})();
