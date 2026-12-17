function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow',...headers}})}
const KEY_PATTERN=/^[0-9a-f]{48}$/;
const SESSION_COOKIE='__Host-rodeo';
function tokenFrom(req){const token=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(SESSION_COOKIE+'='))?.slice(SESSION_COOKIE.length+1)||'';return KEY_PATTERN.test(token)?token:null;}
async function keyId(key){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
function sessionCookie(key){return SESSION_COOKIE+'='+key+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+(key?31536000:0);}
function escapeHTML(s){return s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
function originPage(url,env){
 const origin=publicOrigin(url),privatePage=url.searchParams.has('room');
 const verification=String(env.GOOGLE_SITE_VERIFICATION||'');
 const page=PAGE.replaceAll('__PUBLIC_HOME__',escapeHTML(origin+'/')).replaceAll('__PUBLIC_ORIGIN__',escapeHTML(origin))
  .replace('__SEO_SCHEMA__',()=>seoJSON(websiteSchema(origin)))
  .replace('__ROBOTS__',privatePage?'noindex, nofollow':'index, follow, max-image-preview:large')
  .replace('<!--GOOGLE_VERIFICATION-->',/^[A-Za-z0-9_-]{10,200}$/.test(verification)?'<meta name="google-site-verification" content="'+verification+'">':'');
 return page;
}
function analyticsPage(body,url,env){
 // The public GA4 ID is safe to embed; an explicit env override can change or disable it.
 const id=String(env.GA_MEASUREMENT_ID??'G-ZPMBY2RQSW').trim();
 if(!/^G-[A-Z0-9]{4,20}$/.test(id)||url.searchParams.has('room'))return body;
 // Track the production custom domain only, not preview or test deployments.
 if(url.hostname!=='cactusrodeogame.com'&&url.hostname!=='www.cactusrodeogame.com')return body;
 return body.replace('<!--ANALYTICS_SETTINGS-->','<button type="button" class="rodeo-analytics-settings">Analytics settings</button>')
  .replace('</head>','<style>.rodeo-analytics-settings{font:inherit;font-size:12px;color:inherit;background:none;border:0;text-decoration:underline;text-underline-offset:2px;cursor:pointer;padding:0 3px;line-height:1.5}</style></head>')
  .replace('</body>',()=>'<script data-measurement-id="'+id+'">'+ANALYTICS_JS+'</script></body>');
}
function publicResponse(req,body,headers,status=200){return new Response(req.method==='HEAD'?null:body,{status,headers:{'x-content-type-options':'nosniff',...headers}})}
function htmlResponse(req,body,privatePage=false){return publicResponse(req,body,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','referrer-policy':'strict-origin-when-cross-origin','x-robots-tag':privatePage?'noindex, nofollow':'index, follow'})}

function cleanName(n){return String(n||'Player').trim().slice(0,22)||'Player'}
async function identity(req,db){const token=tokenFrom(req);if(!token)return null;const id=await keyId(token);return (await db.prepare('SELECT id FROM profiles WHERE id=?').bind(id).first())?.id||null;}
function playerIndex(s,id,token){return participants(s).findIndex(p=>p.accountId?!!id&&p.accountId===id:!!p.token&&p.token!=='BOT'&&p.token===token)}
async function account(db,id,nickname){
 if(!id)return null;
 await db.prepare('INSERT OR IGNORE INTO profiles (id,nickname,created_at,updated_at) VALUES (?,?,?,?)').bind(id,cleanName(nickname),Date.now(),Date.now()).run();
 return await db.prepare('SELECT * FROM profiles WHERE id=?').bind(id).first();
}
async function reserve(db,id,c,nickname){
 const p=await account(db,id,nickname);if(!p)return null;
 if(p.active_room&&p.active_room!==c)fail('You already have a table. Open your profile to resume or leave it.');
 const result=await db.prepare('UPDATE profiles SET active_room=?,updated_at=? WHERE id=? AND (active_room IS NULL OR active_room=?)').bind(c,Date.now(),id,c).run();
 if(result.meta.changes!==1)fail('You already have a table. Open your profile to resume or leave it.');
 return p;
}
async function release(db,id,c){if(id)await db.prepare('UPDATE profiles SET active_room=NULL,updated_at=? WHERE id=? AND active_room=?').bind(Date.now(),id,c).run()}
function roundWinners(s){if(s.winners)return s.winners;if(s.bet?.winners?.length)return s.bet.winners;const low=Math.min(...s.score);return s.score.map((v,i)=>v===low?i:-1).filter(i=>i>=0)}
async function settle(db,c,s){
 if(s.status!=='finished')return;
 const w=roundWinners(s),stmts=[];
 for(let i=0;i<s.players.length;i++){
  const p=s.players[i];if(!p.accountId)continue;
  // A unique result key plus a SQL trigger makes stats and balances exactly-once.
  const result=w.includes(i)?w.length===1?'win':'tie':'loss',payout=s.bet?.payouts[i]||0,wager=s.bet?ANTE+(s.bet.contributed[i]||0):0,balance=s.chips?.[i]??BUY_IN;
  stmts.push(db.prepare('INSERT OR IGNORE INTO profile_rounds (account_id,room_code,round_no,mode,result,score,balance,payout,wager,net,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(p.accountId,c,s.round,s.mode,result,s.score[i],balance,payout,wager,payout-wager,Date.now()));
 }
 if(stmts.length)await db.batch(stmts);
}
async function save(db,row,s,{departure=null,rosterOnly=false}={}){
 // A queue change updates polling but cannot invalidate an otherwise current move.
 s.gameVersion=rosterOnly?(s.gameVersion??row.version):row.version+1;
 const write=db.prepare('UPDATE rooms SET state=?, version=version+1, updated_at=? WHERE code=? AND version=?').bind(JSON.stringify(s),Date.now(),row.code,row.version);
 // The room update, certain forfeit loss and account unlock commit together.
 // The preceding statement's changes() suppresses both side effects if the room CAS loses.
 let res;
 if(departure?.id){
  const stmts=[write];
  if(departure.loss)stmts.push(db.prepare('INSERT OR IGNORE INTO profile_rounds (account_id,room_code,round_no,mode,result,score,balance,payout,wager,net,completed_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1')
   .bind(departure.id,row.code,s.round,s.mode,'loss',departure.score,departure.balance,0,departure.wager,-departure.wager,Date.now()));
  stmts.push(db.prepare('UPDATE profiles SET active_room=NULL,updated_at=? WHERE id=? AND active_room=? AND changes()=1').bind(Date.now(),departure.id,row.code));
  [res]=await db.batch(stmts);
 }else res=await write.run();
 if(res.meta.changes!==1)return false;
 await settle(db,row.code,s);
 if(s.closed)await Promise.all(participants(s).map(p=>release(db,p.accountId,row.code)));
 return true;
}
async function publicGame(db,s,p,c,version){
 const v=view(s,p,c,version);
 const roster=v.queued?participants(s).filter(x=>!x.departed):s.players;
 await Promise.all(roster.map(async(x,i)=>{
  if(!x.accountId)return;
  const r=await db.prepare('SELECT best_streak FROM profiles WHERE id=?').bind(x.accountId).first();v.players[i].bestStreak=r?.best_streak||0;
 }));
 return v;
}
async function profileView(db,id,nickname){
 let p=await account(db,id,nickname);if(!p)return null;
 let active=p.active_room,liveBalance=p.balance,activeStatus=null;
 if(active){
  const row=await db.prepare('SELECT state FROM rooms WHERE code=?').bind(active).first();
  if(row){
   const s=upgrade(JSON.parse(row.state));const i=participants(s).findIndex(x=>x.accountId===id);
   if(i>=0){await settle(db,active,s);if(s.closed){await release(db,id,active);active=null;}else{activeStatus=i>=s.players.length?'queued':s.status;if(activeStatus==='playing'&&s.bettingEnabled)liveBalance=s.chips[i];}}
   else if(Date.now()-p.updated_at>30000){await release(db,id,active);active=null;}
  }else if(Date.now()-p.updated_at>30000){await release(db,id,active);active=null;}
  p=await account(db,id,nickname);if(!active||activeStatus!=='playing')liveBalance=p.balance;
 }
 const rows=await db.prepare('SELECT mode,result,score,payout,wager,net,completed_at FROM profile_rounds WHERE account_id=? ORDER BY completed_at DESC LIMIT 12').bind(id).all();
 return {nickname:p.nickname,balance:liveBalance,wins:p.wins,losses:p.losses,ties:p.ties,streak:p.streak,best_streak:p.best_streak,biggest_pot:p.biggest_pot,highest_balance:p.highest_balance,total_wagered:p.total_wagered,active_room:active,active_status:activeStatus,history:rows.results||[]};
}
function attachFriend(s,p,token,profile){
 const player={name:profile?.nickname||cleanName(p.name),token,...(profile?{accountId:profile.id,bestStreak:profile.best_streak||0}:{})},balance=profile?.balance??BUY_IN;
 const i=participants(s).length;
 if(s.status==='waiting'){seatFriend(s,player,balance);resetLobby(s);log(s,player.name+' joined the table.')}
 else{s.queue.push({...player,balance});log(s,player.name+' joined for the next round.')}
 return i;
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname.startsWith('/assets/')){
  const file=Object.hasOwn(STATIC_FILES,url.pathname)?STATIC_FILES[url.pathname]:null;
  if(!file)return publicResponse(req,'Not found',{'content-type':'text/plain; charset=utf-8','x-robots-tag':'noindex'},404);
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
  const headers={'content-type':file.type,'cache-control':'public, max-age=31536000, immutable'};
  if(file.type==='audio/mpeg'){
   const data=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0));
   headers['accept-ranges']='bytes';
   const range=req.method==='GET'?req.headers.get('range'):null;
   if(range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range);
    const start=m?.[1]?Number(m[1]):Math.max(0,data.length-Number(m?.[2]));
    const end=m?.[1]&&m[2]?Math.min(Number(m[2]),data.length-1):data.length-1;
    if(!m||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=data.length||end<start){
     return publicResponse(req,null,{'accept-ranges':'bytes','content-range':'bytes */'+data.length,'cache-control':'no-store'},416);
    }
    return publicResponse(req,data.slice(start,end+1),{...headers,'content-range':'bytes '+start+'-'+end+'/'+data.length,'content-length':String(end-start+1)},206);
   }
   return publicResponse(req,data,{...headers,'content-length':String(data.length)});
  }
  return publicResponse(req,req.method==='HEAD'?null:Uint8Array.from(atob(file.data),c=>c.charCodeAt(0)),headers);
 }
 if(url.pathname==='/favicon.png'||url.pathname==='/favicon.ico'){
  const png=url.pathname.endsWith('.png'),ext=png?'png':'ico';
  return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(FAVICONS[ext]),c=>c.charCodeAt(0)),{headers:{'content-type':png?'image/png':'image/x-icon','cache-control':'public, max-age=86400','x-content-type-options':'nosniff'}});
 }
 if(url.pathname==='/share-image.jpg')return publicResponse(req,Uint8Array.from(atob(SOCIAL_IMAGE),c=>c.charCodeAt(0)),{'content-type':'image/jpeg','cache-control':'public, max-age=86400'});
 if(url.pathname==='/')return htmlResponse(req,analyticsPage(originPage(url,env),url,env),url.searchParams.has('room'));
 if(Object.hasOwn(SEO_GUIDES,url.pathname))return htmlResponse(req,analyticsPage(guidePage(url.pathname,publicOrigin(url)),url,env));
 if(url.pathname.endsWith('/')&&Object.hasOwn(SEO_GUIDES,url.pathname.slice(0,-1)))return Response.redirect(publicOrigin(url)+url.pathname.slice(0,-1),301);
 if(url.pathname==='/robots.txt')return publicResponse(req,'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+publicOrigin(url)+'/sitemap.xml\n',{'content-type':'text/plain; charset=utf-8','cache-control':'public,max-age=3600'});
 if(url.pathname==='/sitemap.xml'){
  const origin=publicOrigin(url);
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+SEO_PATHS.map(path=>'  <url><loc>'+escapeHTML(origin+path)+'</loc></url>').join('\n')+'\n</urlset>\n';
  return publicResponse(req,xml,{'content-type':'application/xml; charset=utf-8','cache-control':'public,max-age=300'});
 }
 if(!url.pathname.startsWith('/api/'))return publicResponse(req,'Not found',{'content-type':'text/plain; charset=utf-8','x-robots-tag':'noindex'},404);
 try{
  if(!env.DB)return json({error:'Game storage is not connected.'},503);
  if(req.method!=='POST')return json({error:'POST required'},405);
  // External hosting: never trust platform identity headers from public requests.
  if(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return json({error:'Cross-origin request rejected.'},403);
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return json({error:'JSON required'},415);
  const b=await req.json(),db=env.DB,route=url.pathname.slice(5),id=await identity(req,db);
  if(route==='auth-create'){
   if(id)return json({error:'You already have a signed-in profile.'},409);
   const key=secret(),newId=await keyId(key);
   const profile=await profileView(db,newId,b.nickname);
   return json({key,profile},200,{'set-cookie':sessionCookie(key)});
  }
  if(route==='auth-login'){
   if(id)return json({error:'Sign out before restoring a different profile.'},409);
   const key=String(b.key||'').trim().toLowerCase();
   if(!KEY_PATTERN.test(key))return json({error:'Enter your 48-character profile key.'},400);
   const found=await keyId(key);
   if(!(await db.prepare('SELECT id FROM profiles WHERE id=?').bind(found).first()))return json({error:'Profile key not found.'},401);
   return json({profile:await profileView(db,found)},200,{'set-cookie':sessionCookie(key)});
  }
  if(route==='auth-key'){
   if(!id)return json({error:'Sign in to view your profile key.'},401);
   return json({key:tokenFrom(req)});
  }
  if(route==='auth-logout')return json({ok:true},200,{'set-cookie':sessionCookie('')});
  if(route==='profile')return json({profile:await profileView(db,id,b.nickname)});
  if(route==='profile-name'){
   if(!id)return json({error:'Sign in to update your profile.'},401);
   await account(db,id,b.nickname);
   await db.prepare('UPDATE profiles SET nickname=? WHERE id=?').bind(cleanName(b.nickname),id).run();
   return json({profile:await profileView(db,id)});
  }
  if(route==='resume'){
   if(!id)return json({error:'Sign in to resume your game.'},401);
   const profile=await profileView(db,id,b.nickname);
   if(!profile.active_room)return json({error:'No active table.'},404);
   const row=await db.prepare('SELECT code,state,version FROM rooms WHERE code=?').bind(profile.active_room).first();
   if(!row)return json({error:'Your table is not ready. Try again shortly.'},409);
   const s=upgrade(JSON.parse(row.state)),p=participants(s).findIndex(x=>x.accountId===id);
   if(p<0||s.closed)return json({error:'This table is unavailable.'},409);
   return json({token:participants(s)[p].token,game:await publicGame(db,s,p,row.code,row.version)});
  }
  if(route==='create'){
   const c=code(),token=secret();let prof=null,created=false;
   try{
    prof=await reserve(db,id,c,b.name);
    const s=game(b.mode==='party'?'party':b.mode==='bot'?'bot':'friend',prof?.nickname||cleanName(b.name),token,b.difficulty==='easy'||b.difficulty==='hard'?b.difficulty:'medium',b.bettingEnabled===true,prof);
    await db.prepare('INSERT INTO rooms (code,state,version,created_at,updated_at) VALUES (?,?,0,?,?)').bind(c,JSON.stringify(s),Date.now(),Date.now()).run();created=true;
    return json({token,game:await publicGame(db,s,0,c,0)});
   }catch(e){if(prof&&!created)await release(db,id,c);throw e;}
  }
  const c=String(b.code||'').toUpperCase();if(!/^[A-Z2-9]{7}$/.test(c))return json({error:'Enter a valid 7-character room code.'},400);
  for(let attempt=0;attempt<8;attempt++){
   const row=await db.prepare('SELECT code,state,version FROM rooms WHERE code=?').bind(c).first();
   if(!row)return json({error:'Room not found. Check the room code.'},404);
   const s=upgrade(JSON.parse(row.state)),p=playerIndex(s,id,b.token);
   if(route==='join'){
    if(p>=0){if(participants(s)[p].departed)return json({error:'You left this round. Wait for the next deal to rejoin.'},409);return json({token:participants(s)[p].token,game:await publicGame(db,s,p,c,row.version)});}
    if(s.closed||s.mode!=='friend'||!['waiting','playing','finished'].includes(s.status))return json({error:'This room is closed.'},409);
    if(occupied(s)>=MAX_FRIEND_PLAYERS)return json({error:'This room is full (5 players max).'},409);
    const token=secret(),prof=await reserve(db,id,c,b.name);
    const seat=attachFriend(s,b,token,prof);let joined=false;
    try{
     if(await save(db,row,s,{rosterOnly:s.status==='playing'})){joined=true;return json({token,game:await publicGame(db,s,seat,c,row.version+1)})}
     if(prof){const now=await db.prepare('SELECT state FROM rooms WHERE code=?').bind(c).first();const state=JSON.parse(now?.state||'{}');if(!state.players||!participants(state).some(x=>x.accountId===id))await release(db,id,c);}
    }catch(e){if(prof&&!joined)await release(db,id,c);throw e;}
    continue;
   }
   if(p<0)return json({error:'Your room session expired. If this is an account game, sign back in.'},403);
   if(participants(s)[p].departed)return route==='leave'?json({ok:true}):json({error:'You left this round.'},403);
   if((route==='state'||route==='move')&&hasTurnClock(s)){
    const now=Date.now();
    if(!Number.isFinite(s.turnDeadline)){
     // Existing rooms get a minute without invalidating a valid in-flight move.
     armTurnClock(s,now);
     if(route==='state'){
      if(await save(db,row,s,{rosterOnly:true}))return json({game:await publicGame(db,s,p,c,row.version+1)});
      continue;
     }
    }else if(expireCardTurn(s,now)){
     if(await save(db,row,s)){
      const game=await publicGame(db,s,p,c,row.version+1);
      return route==='state'?json({game}):json({error:'That turn timed out.',game},409);
     }
     continue;
    }
   }
   // A completed result is persisted before any rematch, even if a previous request stopped after saving.
   if(s.status==='finished')await settle(db,c,s);
   if(route==='leave'){
    if(s.closed){await Promise.all(participants(s).map(x=>release(db,x.accountId,c)));return json({ok:true});}
    if(p>=s.players.length||(s.status==='waiting'&&s.players.length>1)){
     const leaving=participants(s)[p],queued=p>=s.players.length;
     if(queued)s.queue.splice(p-s.players.length,1);
     else{s.players.splice(p,1);s.chips.splice(p,1);s.wins.splice(p,1);resetLobby(s)}
     log(s,leaving.name+' left the room.');
     if(s.status==='waiting'&&p===0)log(s,s.players[0].name+' is now the host.');
     if(await save(db,row,s,{rosterOnly:queued&&s.status==='playing'})){await release(db,leaving.accountId,c);return json({ok:true})}continue;
    }
    if(s.mode==='friend'&&(s.status==='playing'||s.status==='finished'&&(s.players.length>2||s.queue.length>0||s.players.some(x=>x.forfeited)))){
     const d={id:s.players[p].accountId,loss:s.status==='playing',score:s.hands[p].reduce((sum,x)=>sum+value(x),0),balance:s.chips[p],wager:s.bet?ANTE+(s.bet.contributed[p]||0):0};
     departFriend(s,p);
     if(await save(db,row,s,{departure:d}))return json({ok:true});continue;
    }
    closeTable(s,p);
    if(await save(db,row,s))return json({ok:true});continue;
   }
   if(route==='state'){
    if(!s.closed&&solo(s)&&s.status==='playing'&&s.turn!==0&&Date.now()>=(s.nextBotAt||0)){
     botTurn(s);if(await save(db,row,s))return json({game:await publicGame(db,s,p,c,row.version+1)});continue;
    }
    if(b.knownVersion===row.version)return json({unchanged:true});
    return json({game:await publicGame(db,s,p,c,row.version)});
   }
   if(route!=='move')return json({error:'Unknown endpoint.'},404);
   if(s.closed)return json({error:'This table is closed.',game:await publicGame(db,s,p,c,row.version)},409);
   if(p>=s.players.length)return json({error:'You are seated for the next round.'},409);
   const rematch=b.action?.type==='rematch',roundMatch=rematch&&b.round===s.round&&s.status==='finished';
   // Ready is an idempotent vote for one finished round. Concurrent votes may use an
   // older version of that same result, but must never count toward a later round.
   if(rematch&&b.round!==undefined&&(b.round===s.round-1||roundMatch&&s.ready[p])){
    return json({game:await publicGame(db,s,p,c,row.version)});
   }
   const knownRoom=Number.isSafeInteger(b.version)&&b.version>=0&&b.version<=row.version;
   const compatibleVote=roundMatch&&knownRoom;
   const gameVersion=s.gameVersion??row.version;
   const sameTurn=!rematch&&s.mode==='friend'&&s.status==='playing'&&knownRoom&&b.version>=gameVersion&&b.round===s.round&&b.gameVersion===gameVersion;
   if((b.version!==row.version&&!compatibleVote&&!sameTurn)||(rematch&&b.round!==undefined&&b.round!==s.round)){
    return json({error:'The table changed. Try again.',game:await publicGame(db,s,p,c,row.version)},409);
   }
   act(s,p,b.action||{});
   if(s.mode==='bot'&&s.status==='playing'){if(b.action.type!=='draw')botMatch(s);botTurn(s)}
   // Rematch can compact seats; resolve the moving player's identity in the new roster.
   if(await save(db,row,s))return json({game:await publicGame(db,s,playerIndex(s,id,b.token),c,row.version+1)});
  }
  return json({error:'The table is busy. Try again.'},409);
 }catch(e){return json({error:e instanceof Error?e.message:'Something went wrong.'},400)}
}};
