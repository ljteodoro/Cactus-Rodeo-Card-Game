import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
// Local D1-compatible test double: no real users or production records.
const sqlite=new DatabaseSync(':memory:');
for(const file of ['0000_rooms.sql','0001_profiles.sql'])sqlite.exec(await readFile('drizzle/'+file,'utf8'));
class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args;}
 bind(...args){return new Statement(this.sql,args)}
 async first(){return sqlite.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
 async run(){const r=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(stmts){sqlite.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const js=(await readFile('src/core.js','utf8'))+"\nconst PAGE='test';\n"+(await readFile('src/seo.js','utf8'))+'\n'+await readFile('src/server.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const keys={};
async function request(route,data={},headers={}){
 return worker.fetch(new Request('https://test.invalid/api/'+route,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)}),{DB});
}
async function api(route,data={},id=null,status=200){
 const headers={};if(keys[id])headers.cookie='__Host-rodeo='+keys[id];
 const r=await request(route,data,headers),d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;
}
async function create(id,nickname){
 const r=await request('auth-create',{nickname});assert.equal(r.status,200);const d=await r.json();keys[id]=d.key;
 assert.match(d.key,/^[0-9a-f]{48}$/);assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 const dbRow=sqlite.prepare('SELECT id FROM profiles WHERE nickname=?').get(nickname);
 assert.notEqual(dbRow.id,d.key);assert.match(dbRow.id,/^[0-9a-f]{64}$/);
 return d.profile;
}
assert.equal((await (await request('profile',{}, {'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'fake@example.test'})).json()).profile,null);
assert.equal((await request('auth-create',{nickname:'attacker'},{origin:'https://malicious.example'})).status,403);
assert.equal((await request('auth-login',{key:'f'.repeat(48)})).status,401);
assert.equal((await (await request('profile',{}, {cookie:'__Host-rodeo='+'f'.repeat(48)})).json()).profile,null);
assert.equal((await api('profile')).profile,null);
const a=await create('a','Cowgirl');
assert.equal(a.nickname,'Cowgirl');assert.equal(a.balance,100);
assert.equal((await create('b','Cowboy')).balance,100);
await create('other','Other');
assert.equal((await api('auth-key',{},'a')).key,keys.a);
const restored=await request('auth-login',{key:keys.a});assert.equal(restored.status,200);assert.equal((await restored.json()).profile.nickname,'Cowgirl');assert.match(restored.headers.get('set-cookie'),/HttpOnly/);
const logout=await request('auth-logout',{}, {cookie:'__Host-rodeo='+keys.a});assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
assert.equal((await api('profile-name',{nickname:'Rodeo Ace'},'a')).profile.nickname,'Rodeo Ace');
assert.equal((await api('profile',{},'b')).profile.nickname,'Cowboy');
let d=await api('create',{mode:'friend',bettingEnabled:true},'a'),g=d.game,c=g.code,at=d.token;
assert.equal(g.players[0].name,'Rodeo Ace');assert.equal(g.phase,'lobby');
await api('create',{mode:'bot'},'a',400);
assert.equal((await api('resume',{},'a')).game.code,c);
await api('state',{code:c,token:at},null,403);
await api('state',{code:c,token:at},'other',403);
const join=await api('join',{code:c},'b'),bt=join.token;g=join.game;
assert.equal(g.players[1].name,'Cowboy');assert.equal(g.status,'waiting');
async function move(id,token,action){g=(await api('move',{code:c,token,version:g.version,action},id)).game;return g}
await move('a',at,{type:'start'});assert.deepEqual(g.chips,[90,90]);
await move('a',at,{type:'bet',action:'raise',amount:10});
await move('b',bt,{type:'bet',action:'fold'});
assert.equal(g.status,'finished');assert.deepEqual(g.winners,[0]);assert.deepEqual(g.chips,[110,90]);
for(let i=0;i<3;i++)await api('state',{code:c,token:at},'a');
let pa=(await api('profile',{},'a')).profile,pb=(await api('profile',{},'b')).profile;
assert.deepEqual([pa.wins,pa.losses,pa.streak,pa.best_streak,pa.balance],[1,0,1,1,110]);assert.deepEqual([pb.wins,pb.losses,pb.streak,pb.balance],[0,1,0,90]);
await move('a',at,{type:'rematch'});await move('b',bt,{type:'rematch'});assert.equal(g.round,2);assert.equal(g.turn,1);assert.equal(g.phase,'betting');
await move('b',bt,{type:'bet',action:'check'});await move('a',at,{type:'bet',action:'raise',amount:10});await move('b',bt,{type:'bet',action:'fold'});
pa=(await api('profile',{},'a')).profile;pb=(await api('profile',{},'b')).profile;
assert.deepEqual([pa.wins,pa.losses,pa.streak,pa.best_streak,pa.balance,pa.history.length],[2,0,2,2,120,2]);assert.deepEqual([pb.losses,pb.streak,pb.balance],[2,0,80]);assert.equal(g.players[0].bestStreak,2);assert.equal(g.players[0].registered,true);
await api('leave',{code:c,token:at},'a');assert.equal((await api('profile',{},'a')).profile.active_room,null);assert.equal((await api('profile',{},'b')).profile.active_room,null);
d=await api('create',{mode:'bot',bettingEnabled:true},'a');assert.equal(d.game.chips[0],110);assert.equal(d.game.players[0].bestStreak,2);
await api('leave',{code:d.game.code,token:d.token},'a');pa=(await api('profile',{},'a')).profile;assert.equal(pa.losses,1);assert.equal(pa.streak,0);assert.equal(pa.best_streak,2);assert.equal(pa.balance,110);
assert.equal(pa.active_room,null);
const guest=await api('create',{mode:'bot',bettingEnabled:true,name:'Guest'});assert.equal(guest.game.chips[0],90);assert.equal(guest.game.players[0].registered,false);
assert.equal((await api('profile')).profile,null);
for(const [sent,level] of [['easy','easy'],['medium','medium'],['hard','hard'],['smart','medium'],['other','medium']]){
 const g=await api('create',{mode:'bot',difficulty:sent,bettingEnabled:false});
 assert.equal(g.game.difficulty,level);
 assert.equal(g.game.bettingEnabled,false);
}
const stale=await api('state',{code:guest.game.code,token:guest.token,knownVersion:guest.game.version});assert.equal(stale.unchanged,true);
// Real worker room API: simultaneous joins cannot overbook; a late guest plays next round.
const host=await api('create',{mode:'friend',name:'Host'}),room=host.game.code;
let seats=[host],group=host.game;
const roomMove=async (seat,action,status=200)=>{const d=await api('move',{code:room,token:seat.token,version:group.version,action},null,status);if(d.game)group=d.game;return d};
await roomMove(host,{type:'start'},400);
seats.push(await api('join',{code:room,name:'Two'}));group=seats[1].game;
await roomMove(seats[1],{type:'start'},400);
seats.push(await api('join',{code:room,name:'Three'}));group=seats[2].game;
await roomMove(host,{type:'start'});assert.equal(group.stock,40);assert.equal(group.players.length,3);
await roomMove(host,{type:'draw',source:'stock'});
const joins=await Promise.all(['Four','Five','Six'].map(name=>request('join',{code:room,name})));
assert.equal(joins.filter(r=>r.status===200).length,2);assert.equal(joins.filter(r=>r.status===409).length,1);
for(const res of joins)if(res.ok){const d=await res.json();assert.equal(d.game.queued,true);assert.equal(d.game.status,'waiting');assert.equal(d.game.drawn,null);assert.equal(d.game.discard,null);assert.ok(d.game.hands.every(h=>h.length===0));seats[d.game.me]=d;}
const queued=seats[3],queuedView=await api('state',{code:room,token:queued.token});assert.equal(queuedView.game.seats,5);
assert.equal((await api('join',{code:room,token:queued.token})).token,queued.token);
group=(await api('state',{code:room,token:host.token})).game;
assert.equal(group.seats,5);assert.equal(group.players.length,3);
await roomMove(queued,{type:'discard'},409);
await roomMove(host,{type:'discard'});await roomMove(host,{type:'cactus'});
for(const i of [1,2]){assert.equal(group.turn,i);await roomMove(seats[i],{type:'draw',source:'stock'});await roomMove(seats[i],{type:'discard'});await roomMove(seats[i],{type:'end'});}
assert.equal(group.status,'finished');assert.equal(group.score.length,3);
for(const i of [0,1,2])await roomMove(seats[i],{type:'rematch'});
assert.equal(group.stock,32);assert.equal(group.round,2);assert.equal(group.players.length,5);
for(const seat of seats){
 const {game}=await api('state',{code:room,token:seat.token});
 assert.equal(game.queued,false);assert.equal(game.players.length,5);assert.equal(game.hands[game.me].length,4);assert.equal(game.hands.flat().every(x=>x===true),true);
}
await roomMove(seats[1],{type:'draw',source:'stock'});await roomMove(seats[1],{type:'discard'});await roomMove(seats[1],{type:'cactus'});
for(const i of [2,3,4,0]){assert.equal(group.status,'playing');assert.equal(group.turn,i);await roomMove(seats[i],{type:'draw',source:'stock'});await roomMove(seats[i],{type:'discard'});await roomMove(seats[i],{type:'end'});}
assert.equal(group.status,'finished');assert.equal(group.score.length,5);
await api('leave',{code:room,token:host.token});

// A departure before the first round frees a seat without closing the room.
const lobby=await api('create',{mode:'friend',name:'Host'}),lobbyCode=lobby.game.code;
const tentative=await api('join',{code:lobbyCode,name:'Leaving'});
await api('leave',{code:lobbyCode,token:tentative.token});
assert.equal((await api('state',{code:lobbyCode,token:lobby.token})).game.seats,1);
assert.equal((await api('join',{code:lobbyCode,name:'Replacement'})).game.seats,2);
console.log('Friend rooms passed: host-only start, simultaneous joins capped at five, late seats, reconnect, private views and final turns for five humans.');

// If the host leaves a waiting lobby, the room code and the remaining seats survive.
const original=await api('create',{mode:'friend'},'a'),handoff=original.game.code;
const successor=await api('join',{code:handoff},'b');
const third=await api('join',{code:handoff,name:'Guest Three'});
await api('leave',{code:handoff,token:original.token},'a');
assert.equal((await api('profile',{},'a')).profile.active_room,null);
const hosted=(await api('resume',{},'b')).game;
assert.equal(hosted.code,handoff);assert.equal(hosted.me,0);assert.equal(hosted.seats,2);
assert.ok(hosted.log.some(row=>row.msg==='Cowboy is now the host.'));
await api('state',{code:handoff,token:original.token},'a',403);
await api('move',{code:handoff,token:third.token,version:hosted.version,action:{type:'start'}},null,400);
const started=await api('move',{code:handoff,token:successor.token,version:hosted.version,action:{type:'start'}},'b');
assert.equal(started.game.status,'playing');assert.equal(started.game.players.length,2);
await api('leave',{code:handoff,token:successor.token},'b');
console.log('Lobby host handoff passed: code, remaining seats, profile release, and start controls.');

// Start with five, forfeit two consecutive final-lap seats, and refill them.
{
 const host=await api('create',{mode:'friend',name:'Caller'}),code=host.game.code;
 const seats=[host];for(const name of ['Second','Third','Fourth','Fifth'])seats.push(await api('join',{code,name}));
 let g=seats[4].game;
 const move=async (seat,action)=>g=(await api('move',{code,token:seat.token,version:g.version,action})).game;
 const state=async()=>g=(await api('state',{code,token:seats[3].token})).game;
 await move(host,{type:'start'});await move(host,{type:'draw',source:'stock'});await move(host,{type:'discard'});await move(host,{type:'cactus'});
 await move(seats[1],{type:'draw',source:'stock'});
 await api('leave',{code,token:host.token});await state();assert.equal(g.turn,1);assert.equal(g.caller,0);assert.equal(g.drawn,null);
 await api('leave',{code,token:seats[1].token});await state();
 assert.deepEqual([g.status,g.turn,g.stock,g.seats],['playing',2,31,3]);
 assert.deepEqual(g.players.map(x=>x.departed),[true,true,false,false,false]);
 assert.deepEqual(g.hands.slice(0,2),[[],[]]);assert.equal(g.players[0].forfeited,true);
 await api('state',{code,token:host.token},null,403);
 const replacements=await Promise.all(['New One','New Two'].map(name=>api('join',{code,name})));
 for(const d of replacements){assert.equal(d.game.queued,true);assert.equal(d.game.players[d.game.me].name.startsWith('New '),true);assert.ok(d.game.hands.every(h=>h.length===0));}
 await api('join',{code,name:'Too Late'},null,409);await state();assert.equal(g.seats,5);
 for(const p of [2,3,4]){
  assert.equal(g.turn,p);await move(seats[p],{type:'draw',source:'stock'});await move(seats[p],{type:'discard'});await move(seats[p],{type:'end'});
 }
 assert.equal(g.status,'finished');assert.equal(g.closed,false);assert.ok(g.winners.every(p=>p>=2));
 assert.deepEqual(g.score.slice(0,2),[null,null]);assert.deepEqual(g.hands.slice(0,2),[[],[]]);
 for(const p of [2,3,4])await move(seats[p],{type:'rematch'});
 assert.equal(g.round,2);assert.equal(g.players.length,5);assert.equal(g.players[0].name,'Third');assert.equal(g.players[g.me].name,'Fifth');
 for(const d of replacements){const r=(await api('state',{code,token:d.token})).game;assert.equal(r.queued,false);assert.equal(r.hands[r.me].length,4);}
}
console.log('Mid-round leave: preserves other players, skips a departing turn, honors a departed Cactus caller, frees capacity and fills the next round.');

{
 const before=(await api('profile',{},'a')).profile;
 const host=await api('create',{mode:'friend',bettingEnabled:true},'a'),code=host.game.code;
 const b=await api('join',{code,name:'BB'}),c=await api('join',{code,name:'CC'});
 let g=c.game;const move=async (d,action,id)=>g=(await api('move',{code,token:d.token,version:g.version,action},id)).game;
 await move(host,{type:'start'},'a');await move(host,{type:'bet',action:'raise',amount:25},'a');
 await api('leave',{code,token:host.token},'a');await api('leave',{code,token:host.token},'a');
 const left=(await api('profile',{},'a')).profile;
 assert.deepEqual([left.active_room,left.balance,left.losses,left.total_wagered],[null,before.balance-35,before.losses+1,before.total_wagered+35]);
 await api('join',{code},'a',409);
 const next=await api('create',{mode:'bot',bettingEnabled:true},'a');await api('leave',{code:next.game.code,token:next.token},'a');
 const afterNewTable=(await api('profile',{},'a')).profile;
 g=(await api('state',{code,token:b.token})).game;assert.deepEqual([g.turn,g.bet.pot,g.status],[1,55,'playing']);
 await move(b,{type:'bet',action:'call'});await move(c,{type:'bet',action:'fold'});
 assert.equal(g.status,'finished');assert.deepEqual(g.winners,[1]);assert.equal(g.bet.awarded,80);
 const afterOldRoom=(await api('profile',{},'a')).profile;assert.equal(afterOldRoom.balance,afterNewTable.balance);assert.equal(afterOldRoom.losses,afterNewTable.losses);
 // Remaining player can rematch with a new friend without waiting on the former seats.
 await api('leave',{code,token:c.token});g=(await api('state',{code,token:b.token})).game;
 assert.equal(g.seats,1);assert.equal(g.closed,false);
 await api('move',{code,token:b.token,version:g.version,action:{type:'rematch'}},null,400);
 g=(await api('join',{code,name:'New player'})).game;
 await move(b,{type:'rematch'});assert.equal(g.status,'playing');assert.equal(g.players.length,2);assert.equal(g.round,2);
}
console.log('Departure accounting: wagers stay in the pot, profiles can start elsewhere, old outcomes cannot rewrite new balances, and solo survivors can invite a rematch.');

// Votes against one completed round may race without losing a vote or advancing twice.
{
 const a=await api('create',{mode:'friend',name:'Quick A'}),code=a.game.code,b=await api('join',{code,name:'Quick B'});
 let g=b.game;
 const move=async(seat,action)=>g=(await api('move',{code,token:seat.token,version:g.version,round:g.round,action})).game;
 await move(a,{type:'start'});await move(a,{type:'draw',source:'stock'});await move(a,{type:'discard'});await move(a,{type:'cactus'});
 await move(b,{type:'draw',source:'stock'});await move(b,{type:'discard'});await move(b,{type:'end'});
 assert.equal(g.status,'finished');
 const vote=seat=>api('move',{code,token:seat.token,version:g.version,round:g.round,action:{type:'rematch'}});
 const votes=await Promise.all([vote(a),vote(b)]);
 assert.ok(votes.some(r=>r.game.round===2));
 const replay=await vote(b);assert.equal(replay.game.round,2);assert.equal(replay.game.status,'playing');
 const state=(await api('state',{code,token:a.token})).game;
 assert.deepEqual(state.ready,[false,false]);assert.equal(state.round,2);
 assert.equal(state.version,g.version+2);assert.equal(replay.game.version,state.version);
 await api('move',{code,token:b.token,version:g.version,round:g.round,action:{type:'draw',source:'stock'}},null,409);
}
console.log('Concurrent rematch votes passed: one deal, safe replay, and stale card moves still rejected.');

// Queue-only changes may race a move, but card, turn and active-seat changes may not.
{
 const host=await api('create',{mode:'friend',name:'Host'}),code=host.game.code;
 const b=await api('join',{code,name:'Second'}),c=await api('join',{code,name:'Third'});
 const move=async(seat,snapshot,action,status=200)=>(await api('move',{
  code,token:seat.token,version:snapshot.version,gameVersion:snapshot.gameVersion,round:snapshot.round,action
 },null,status)).game;
 let g=await move(host,c.game,{type:'start'});assert.equal(g.version,g.gameVersion);
 // Simulate an in-progress room saved before gameVersion was introduced.
 const row=sqlite.prepare('SELECT state FROM rooms WHERE code=?').get(code);
 const legacy=JSON.parse(row.state);delete legacy.gameVersion;
 sqlite.prepare('UPDATE rooms SET state=? WHERE code=?').run(JSON.stringify(legacy),code);
 assert.equal((await api('state',{code,token:host.token})).game.gameVersion,g.version);
 const late=await api('join',{code,name:'Queued'});assert.equal(late.game.gameVersion,g.gameVersion);
 assert.equal(late.game.version,g.version+1);
 g=await move(host,g,{type:'draw',source:'stock'});assert.equal(g.phase,'held');assert.equal(g.version,g.gameVersion);
 const held=g;
 await api('leave',{code,token:late.token});
 g=await move(host,held,{type:'discard'});assert.equal(g.phase,'finish');
 const rejected=await move(host,held,{type:'replace',i:0},409);assert.equal(rejected.phase,'finish');
 await api('leave',{code,token:c.token});
 const changed=await move(host,g,{type:'end'},409);
 assert.equal(changed.players[2].departed,true);assert.notEqual(changed.gameVersion,g.gameVersion);
 g=await move(host,changed,{type:'end'});assert.equal(g.turn,1);
 assert.equal((await api('state',{code,token:b.token})).game.turn,1);
}
console.log('Queued joins and leaves no longer cancel a move; real card and active-seat changes still require refreshing the turn.');

const built=await readFile('dist/server/index.js','utf8');
const published=(await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))).default;
const home=await published.fetch(new Request('https://rodeo.example/'),{DB,GOOGLE_SITE_VERIFICATION:'SampleGoogleToken123'});
const html=await home.text();assert.match(html,/https:\/\/rodeo.example\//);assert.match(html,/name="google-site-verification" content="SampleGoogleToken123"/);
assert.doesNotMatch(html,/signin-with-chatgpt|signout-with-chatgpt/);
assert.equal(home.headers.get('x-robots-tag'),'index, follow');
assert.match(html, /rel="icon" type="image\/png" sizes="96x96" href="\/favicon\.png\?v=1"/);
for(const [path,mime,magic] of [['favicon.png?v=1','image/png',[137,80,78,71]],['favicon.ico','image/x-icon',[0,0,1,0]]]){
 const icon=await published.fetch(new Request('https://rodeo.example/'+path),{});
 assert.equal(icon.status,200);assert.equal(icon.headers.get('content-type'),mime);
 assert.deepEqual(Array.from(new Uint8Array(await icon.arrayBuffer()).slice(0,4)),magic);
}

const invite=await published.fetch(new Request('https://rodeo.example/?room=ABCDE23'),{DB});assert.equal(invite.headers.get('x-robots-tag'),'noindex, nofollow');
assert.match(await (await published.fetch(new Request('https://rodeo.example/robots.txt'),{DB})).text(),/Disallow: \/api\//);
assert.match(await (await published.fetch(new Request('https://rodeo.example/sitemap.xml'),{DB})).text(),/https:\/\/rodeo.example\//);
// Verify the actual canonical public sitemap and SEO pages, not private rooms.
const primary='https://cactusrodeogame.com';
const alternate='https://cactus-rodeo-card-game.ljteodoro.workers.dev';
const publicPaths=['/','/how-to-play','/strategy','/about'];
const publicSitemap=await published.fetch(new Request(primary+'/sitemap.xml'),{});
assert.equal(publicSitemap.status,200);assert.match(publicSitemap.headers.get('content-type'),/application\/xml/);
const xml=await publicSitemap.text();
assert.deepEqual(Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]),publicPaths.map(path=>primary+path));
assert.doesNotMatch(xml,/workers\.dev|room=|\/api\//);
const robots=await (await published.fetch(new Request(primary+'/robots.txt'),{})).text();
assert.match(robots,/Sitemap: https:\/\/cactusrodeogame\.com\/sitemap\.xml/);
assert.match(robots,/Disallow: \/api\//);
const titles=new Set();
for(const path of publicPaths){
 const response=await published.fetch(new Request(primary+path),{});
 assert.equal(response.status,200);assert.equal(response.headers.get('x-robots-tag'),'index, follow');
 const html=await response.text();
 assert.ok(html.includes('<link rel="canonical" href="'+primary+path+'">'));
 assert.ok(html.includes('<meta name="description"'));
 assert.ok(html.includes('href="/how-to-play"')&&html.includes('href="/strategy"')&&html.includes('href="/about"'));
 assert.ok(html.includes('content="'+primary+'/share-image.jpg"'));
 assert.doesNotMatch(html,/__PUBLIC_(HOME|ORIGIN)__|__SEO_SCHEMA__|__ROBOTS__/);
 titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
 for(const match of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g))assert.equal(JSON.parse(match[1])['@context'],'https://schema.org');
 const secondary=await (await published.fetch(new Request(alternate+path),{})).text();
 assert.ok(secondary.includes('<link rel="canonical" href="'+primary+path+'">'));
 const head=await published.fetch(new Request(primary+path,{method:'HEAD'}),{});
 assert.equal(head.status,200);assert.equal(await head.text(),'');
}
assert.equal(titles.size,publicPaths.length);
const aboutHTML=await (await published.fetch(new Request(primary+'/about'),{})).text();
assert.match(aboutHTML,/<h1>What is Cactus Rodeo\?<\/h1>/);
assert.match(aboutHTML,/<h2>How do I play Cactus online with a friend\?<\/h2>/);
const aboutSchema=JSON.parse(aboutHTML.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
assert.equal(aboutSchema['@type'],'AboutPage');
assert.equal(aboutSchema.mainEntity['@type'],'VideoGame');
assert.deepEqual(aboutSchema.mainEntity.playMode,['SinglePlayer','MultiPlayer']);
const otherSitemap=await (await published.fetch(new Request(alternate+'/sitemap.xml'),{})).text();
assert.equal(otherSitemap,xml);
assert.match(await invite.text(),/<meta name="robots" content="noindex, nofollow">/);
const slash=await published.fetch(new Request(primary+'/how-to-play/'),{});
assert.equal(slash.status,301);assert.equal(slash.headers.get('location'),primary+'/how-to-play');
const missing=await published.fetch(new Request(primary+'/missing-page'),{});
assert.equal(missing.status,404);assert.equal(missing.headers.get('x-robots-tag'),'noindex');
const apiPage=await published.fetch(new Request(primary+'/api/profile',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),{DB});
assert.equal(apiPage.headers.get('x-robots-tag'),'noindex, nofollow');
const preview=await published.fetch(new Request(primary+'/share-image.jpg'),{});
assert.equal(preview.status,200);assert.equal(preview.headers.get('content-type'),'image/jpeg');
assert.deepEqual(Array.from(new Uint8Array(await preview.arrayBuffer()).slice(0,3)),[255,216,255]);
// Regression guard: the first mobile response must not contain heavyweight
// inline artwork, and all hashed static assets must be served with cache headers.
const mobileHTML=await (await published.fetch(new Request(primary+'/'),{})).text();
const {gzipSync}=await import('node:zlib');
assert.ok(gzipSync(mobileHTML).length<60_000,'Homepage should stay below 60 KB compressed');
assert.doesNotMatch(mobileHTML,/data:image\/webp;base64/);
const assetPaths=[...new Set(mobileHTML.match(/\/assets\/[a-f0-9]{12}\/[\w.-]+/g))];
assert.equal(assetPaths.length,21);
assert.match(mobileHTML,/<script defer src="\/assets\/[a-f0-9]{12}\/client\.js"><\/script>/);
assert.match(mobileHTML,/<button type="button" class="rodeo-analytics-settings">Analytics settings<\/button>/);
const byName=new Map();
for(const path of assetPaths){
 const r=await published.fetch(new Request(primary+path),{});
 assert.equal(r.status,200);
 assert.equal(r.headers.get('cache-control'),'public, max-age=31536000, immutable');
 const bytes=new Uint8Array(await r.arrayBuffer());byName.set(path.split('/').at(-1),bytes.length);
 if(path.endsWith('.webp')){
  assert.equal(r.headers.get('content-type'),'image/webp');
  assert.equal(Buffer.from(bytes.subarray(0,4)).toString(),'RIFF');
 }else if(path.endsWith('.mp3')){
  assert.equal(r.headers.get('content-type'),'audio/mpeg');
  assert.ok(bytes.length<120_000);
  const partial=await published.fetch(new Request(primary+path,{headers:{range:'bytes=0-1'}}),{});
  assert.equal(partial.status,206);
  assert.equal(partial.headers.get('content-range'),'bytes 0-1/'+bytes.length);
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()),bytes.slice(0,2));
 }else assert.match(r.headers.get('content-type'),/javascript/);
 const headResponse=await published.fetch(new Request(primary+path,{method:'HEAD'}),{});
 assert.equal(headResponse.status,200);assert.equal(await headResponse.text(),'');
}
for(const name of ['saloon-hero','saloon-sky','rodeo-card-back','hat','horseshoe','cactus']){
 assert.ok(byName.get(name+'-mobile.webp')<byName.get(name+'.webp')*.35);
}
const missingAsset=await published.fetch(new Request(primary+'/assets/000000000000/unknown.webp'),{});
assert.equal(missingAsset.status,404);
const mobileArt=['saloon-hero-mobile.webp','saloon-sky-mobile.webp','rodeo-card-back-mobile.webp','hat-mobile.webp','horseshoe-mobile.webp','cactus-mobile.webp'].reduce((total,name)=>total+byName.get(name),0);
assert.ok(mobileArt<110_000);
console.log('Mobile performance passed: compressed HTML below 60 KB, six smaller mobile assets, deferred script, fixed analytics link, hashed cacheable asset routes.');
const gaEnv={GA_MEASUREMENT_ID:'G-TESTABCDE123'};
for(const path of publicPaths){
 const html=await (await published.fetch(new Request(primary+path),gaEnv)).text();
 assert.match(html,/<script data-measurement-id="G-TESTABCDE123">/);
 assert.doesNotMatch(html,/<script[^>]+src="https:\/\/www.googletagmanager/);
 assert.match(html,/analytics_storage/);
 assert.match(html,/rodeoAnalyticsConsentV1/);
}
for(const path of publicPaths){
 const html=await (await published.fetch(new Request(primary+path),{})).text();
 assert.match(html,/<script data-measurement-id="G-ZPMBY2RQSW">/);
 assert.match(html,/GTM-PMQ5F5HJ/);
 assert.doesNotMatch(html,/<script[^>]+src="https:\/\/www.googletagmanager/);
}
for(const [url,env] of [[primary+'/',{GA_MEASUREMENT_ID:''}],[primary+'/',{GA_MEASUREMENT_ID:'<script>'}],[primary+'/?room=ABCDE23',gaEnv],[alternate+'/',gaEnv]]){
 const html=await (await published.fetch(new Request(url),env)).text();
 assert.doesNotMatch(html,/<script data-measurement-id=/);
}
console.log('Analytics routes passed: production-only, optional valid ID, no invite tracking, no eager Google script.');
console.log('SEO passed: four canonical crawlable public pages, sitemap, robots, unique metadata, structured data, alternate hostname, private-room noindex, and share image.');
console.log('Account API passed: secure cookie identity separation, recovery key sign-in, cross-origin and forged-header rejection, profile naming, active-game lock, resume, durable balance, two-win star, exact-once stats, leave, guest play.');

{
// Execute the actual browser-side integration in a minimal DOM test double.
// Check consent gating, allowlisted events and parameters, and revocation.
const {runInNewContext}=await import('node:vm');
const analyticsScript=await readFile('src/analytics.js','utf8');
function simulateAnalytics(saved){
 const head=[],body=[],handlers={},reloads=[],values=new Map(saved?[['rodeoAnalyticsConsentV1',saved]]:[]);
 const buttons=['deny','allow'].map(choice=>({dataset:{choice},addEventListener(type,handler){handlers[choice]=handler}}));
 const element=tag=>({tag,dataset:{},setAttribute(){},querySelectorAll(){return buttons}});
 const window={};
 const document={currentScript:{dataset:{measurementId:'G-TESTABCDE123'}},title:'Cactus Rodeo',referrer:'https://example.com/path?secret=yes',cookie:'',head:{append(e){head.push(e)}},body:{append(e){body.push(e)}},createElement:element,querySelector(){return null}};
 const localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 runInNewContext(analyticsScript,{window,document,localStorage,location:{origin:primary,hostname:'cactusrodeogame.com',pathname:'/',search:'?utm_source=reddit&secret=hidden&utm_term=bad%40email.com',reload(){reloads.push(true)}},URL,URLSearchParams,Set,Date});
 return {window,head,body,handlers,values,reloads};
}
const a=simulateAnalytics(null);
assert.equal(a.head.filter(e=>e.tag==='script').length,0);
assert.equal(a.body[0].hidden,false);
a.window.rodeoAnalytics('game_started','bot');
assert.equal(a.window.dataLayer,undefined);
a.handlers.allow();
assert.equal(a.head.filter(e=>e.tag==='script').length,2);
assert.deepEqual(a.head.filter(e=>e.tag==='script').map(e=>e.src),[
 'https://www.googletagmanager.com/gtag/js?id=G-TESTABCDE123',
 'https://www.googletagmanager.com/gtm.js?id=GTM-PMQ5F5HJ'
]);
assert.equal(a.window.dataLayer.filter(x=>x.event==='gtm.js').length,1);
a.handlers.allow();assert.equal(a.head.filter(e=>e.tag==='script').length,2);
assert.equal(a.values.get('rodeoAnalyticsConsentV1'),'allow');
a.window.rodeoAnalytics('game_started','bot');
a.window.rodeoAnalytics('game_started','private-room-code');
a.window.rodeoAnalytics('unapproved_event','friend');
let calls=Array.from(a.window.dataLayer,x=>Array.from(x));
assert.equal(calls.filter(x=>x[0]==='event'&&x[1]==='page_view').length,1);
assert.equal(calls.filter(x=>x[0]==='event'&&x[1]==='game_started').length,1);
assert.equal(calls.find(x=>x[1]==='game_started')[2].game_mode,'bot');
assert.doesNotMatch(JSON.stringify(calls),/secret=|hidden|bad%40|private-room-code|unapproved_event/);
assert.match(JSON.stringify(calls),/utm_source=reddit/);
a.handlers.deny();
assert.equal(a.window['ga-disable-G-TESTABCDE123'],true);
assert.equal(a.reloads.length,1);
a.window.rodeoAnalytics('round_completed','bot');
assert.equal(a.window.dataLayer.some(x=>x[1]==='round_completed'),false);
const denied=simulateAnalytics('deny');assert.equal(denied.head.filter(e=>e.tag==='script').length,0);
console.log('Analytics browser passed: no GA4 or GTM load before consent, both tags load once, one page view, safe campaign attribution, allowlisted game events, opt out and remembered refusal.');

}
