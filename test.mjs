import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
let core=await readFile('src/core.js','utf8');
const {game,deal,act,botTurn,view,value,count,top,upgrade,seatFriend,expireCardTurn,CARD_TURN_MS}=await import('data:text/javascript;base64,'+Buffer.from(core+'\nexport {game,deal,act,botTurn,view,value,count,top,upgrade,seatFriend,expireCardTurn,CARD_TURN_MS}').toString('base64'));
for(let i=0;i<100;i++){
 let s=game('bot','You','TOKEN',['easy','medium','hard'][i%3]);
 for(let t=0;t<80&&s.status==='playing';t++){
 if(s.turn===1){botTurn(s);continue}
 if(!count(s.hands[0])){act(s,0,{type:s.caller===null?'cactus':'end'});botTurn(s);continue}
 if(!s.stock.length&&!s.discard.length)break;
 act(s,0,{type:'draw',source:!s.stock.length&&s.discard.length===1?'discard':'stock'});
 let slot=s.hands[0].findIndex(Boolean);
 act(s,0,value(s.drawn)<=4?{type:'replace',i:slot}:{type:'discard'});
 const v=view(s,0,'CODE',0);assert.equal(v.hands[1].filter(Boolean).every(x=>x===true),true);assert.equal(v.drawn,null);
 act(s,0,{type:s.caller===null&&t>15?'cactus':'end'});botTurn(s);
 }
 assert.equal(s.status,'finished');assert.equal(s.score.length,2);
}
let s=game('friend','A','1','smart');seatFriend(s,{name:'B',token:'2'},100);act(s,0,{type:'start'});
s.hands[0][0]={r:'7',s:'♥'};s.discard=[{r:'7',s:'♣',usable:true}];act(s,0,{type:'match',i:0});assert.equal(s.hands[0][0],null);
s.hands[0][1]={r:'K',s:'♦'};act(s,0,{type:'match',i:1});assert.equal(s.hands[0].length,6);
s.stock.push({r:'Q',s:'♥'});act(s,0,{type:'draw',source:'stock'});act(s,0,{type:'power'});let c=s.hands[0][1],d=s.hands[1][0];act(s,0,{type:'swap',i:1,j:0});assert.equal(s.hands[0][1],d);assert.equal(s.hands[1][0],c);act(s,0,{type:'cactus'});act(s,1,{type:'draw',source:'stock'});act(s,1,{type:'discard'});act(s,1,{type:'end'});assert.equal(s.status,'finished');
act(s,0,{type:'rematch'});act(s,1,{type:'rematch'});assert.equal(s.round,2);assert.equal(s.status,'playing');
console.log('100 full bot rounds plus match, penalty, queen swap, scoring, and rematch passed.');
const counts=new Set();
for(let i=0;i<240;i++){
 const s=game('party','You','TOKEN',['easy','medium','hard'][i%3]),n=s.players.length;
 counts.add(n-1);assert.ok(n===5);assert.equal(new Set(s.players.map(p=>p.name)).size,n);
 assert.equal(s.stock.length,52-4*n);
 for(let t=0;t<150&&s.status==='playing';t++){
  if(s.turn!==0){botTurn(s)}
  else if(!count(s.hands[0])||(!s.stock.length&&!s.discard.length)){act(s,0,{type:s.caller===null?'cactus':'end'})}
  else{
   act(s,0,{type:'draw',source:!s.stock.length&&s.discard.length===1?'discard':'stock'});
   let slot=s.hands[0].findIndex(Boolean);
   act(s,0,value(s.drawn)<=4?{type:'replace',i:slot}:{type:'discard'});
   act(s,0,{type:s.caller===null&&t>n*4?'cactus':'end'});
  }
  assert.equal(s.stock.length+s.discard.length+s.hands.flat().filter(Boolean).length+(s.drawn?1:0),52);
  if(s.status==='playing')assert.ok(view(s,0,'CODE',0).hands.flat().filter(Boolean).every(c=>c===true));
 }
 assert.equal(s.status,'finished');assert.equal(s.score.length,n);
 act(s,0,{type:'rematch'});assert.equal(s.players.length,n);assert.equal(s.round,2);assert.equal(s.status,'playing');
}
assert.deepEqual([...counts].sort(),[4]);
const party=game('party','Host','TOKEN','smart');
party.stock.unshift(...party.stock.splice(0,1));party.stock.push({r:'Q',s:'♥'});act(party,0,{type:'draw',source:'stock'});act(party,0,{type:'power'});
const last=party.players.length-1;
const own=party.hands[0][0],target=party.hands[last][0];act(party,0,{type:'swap',i:0,j:0,owner:last});assert.equal(party.hands[0][0],target);assert.equal(party.hands[last][0],own);
act(party,0,{type:'cactus'});
for(let i=1;i<party.players.length;i++){assert.equal(party.turn,i);act(party,i,{type:'draw',source:'stock'});act(party,i,{type:'discard'});act(party,i,{type:'end'});}
assert.equal(party.status,'finished');
const spy=game('party','Host','TOKEN','smart');spy.stock.push({r:'J',s:'♣'});act(spy,0,{type:'draw',source:'stock'});act(spy,0,{type:'power'});act(spy,0,{type:'peek',owner:spy.players.length-1,i:2});assert.equal(view(spy,0,'X',1).reveal.owner,spy.players.length-1);assert.equal(view(spy,1,'X',1).reveal,null);
console.log('240 party rounds passed: exactly four bots, card conservation, hidden hands, rematches, targeted swap and spy, and every player’s final turn.');

// Hard spends a small potential gain on a legal peek when it is missing
// information; Medium takes the immediate improvement. Both ignore unseen ranks.
for(const [difficulty,want] of [['medium','replace'],['hard','peek']]){
 const s=game('bot','You','token',difficulty);
 s.turn=1;s.phase='draw';s.discard=[];
 s.knowledge[1][1]=['7',null,'K','K'];
 s.hands[1]=[{r:'7',s:'♠'},{r:'A',s:'♥'},{r:'K',s:'♣'},{r:'K',s:'♥'}];
 s.stock.push({r:'6',s:'♦'});
 botTurn(s);
 assert.ok(s.motion.some(e=>e.type===want),difficulty);
 assert.equal(s.motion.some(e=>e.type=== (want==='replace'?'peek':'replace')),false,difficulty);
}
console.log('Hard and Medium make different choices using only remembered ranks.');

// Animation metadata must never include a hidden drawn or peeked card.
const animated=game('party','Player','token','smart');
animated.stock.push({r:'8',s:'♠'});act(animated,0,{type:'draw',source:'stock'});
let ownView=view(animated,0,'X',1),rivalView=view(animated,1,'X',1);
assert.equal(ownView.motion.at(-1).type,'draw');assert.equal(rivalView.motion.at(-1).card,undefined);assert.equal(rivalView.drawn,null);
act(animated,0,{type:'power'});assert.equal(view(animated,1,'X',2).motion.at(-1).card.r,'8');
act(animated,0,{type:'peek',owner:0,i:0});
rivalView=view(animated,1,'X',3);assert.equal(rivalView.motion.at(-1).type,'peek');assert.equal(rivalView.motion.at(-1).card,undefined);assert.equal(rivalView.reveal,null);
assert.ok(view(animated,0,'X',3).reveal.card.r);
assert.ok(animated.motion.every((e,i,a)=>i===0||e.id>a[i-1].id));
console.log('Motion events passed privacy and ordering checks.');

// Play-chip betting: ante, check, bet, call, raise, fold, tie, and rematch.
function cardTurn(s,p,last=false){
 if(count(s.hands[p])&&(s.stock.length||s.discard.length)){
  act(s,p,{type:'draw',source:s.stock.length||s.discard.length>1?'stock':'discard'});
  act(s,p,{type:'discard'});
 }
 act(s,p,{type:last?'cactus':'end'});
}
const wager=game('friend','A','1','smart',true);seatFriend(wager,{name:'B',token:'2'},100);act(wager,0,{type:'start'});
assert.deepEqual(wager.chips,[90,90]);assert.equal(wager.bet.pot,20);
assert.equal(wager.phase,'betting');assert.equal(wager.turn,0);
assert.throws(()=>act(wager,1,{type:'bet',action:'raise',amount:25}),/Wait/);
assert.throws(()=>act(wager,1,{type:'draw',source:'stock'}),/betting/);
act(wager,0,{type:'bet',action:'raise',amount:25});assert.equal(wager.bet.pot,45);assert.equal(wager.bet.current,25);
assert.throws(()=>act(wager,1,{type:'bet',action:'check'}),/Call/);
assert.throws(()=>act(wager,1,{type:'bet',action:'raise',amount:1000}),/available/);
act(wager,1,{type:'bet',action:'raise',amount:10});assert.equal(wager.bet.pot,80);
act(wager,0,{type:'bet',action:'fold'});assert.equal(wager.status,'finished');assert.deepEqual(wager.bet.winners,[1]);assert.equal(wager.bet.awarded,80);assert.equal(wager.chips.reduce((a,b)=>a+b,0),200);
assert.equal(wager.bet.pot,0);assert.equal(wager.bet.payouts[1],80);
act(wager,0,{type:'rematch'});act(wager,1,{type:'rematch'});assert.equal(wager.bet.pot,20);assert.equal(wager.chips[0],55);assert.equal(wager.chips[1],125);
const tieGame=game('friend','A','1','smart',true);seatFriend(tieGame,{name:'B',token:'2'},100);act(tieGame,0,{type:'start'});
act(tieGame,0,{type:'bet',action:'check'});act(tieGame,1,{type:'bet',action:'check'});assert.equal(tieGame.phase,'draw');tieGame.hands[0]=[{r:'A',s:'♠'}];tieGame.hands[1]=[{r:'A',s:'♥'}];cardTurn(tieGame,0,true);cardTurn(tieGame,1);assert.deepEqual(tieGame.bet.payouts,[10,10]);assert.deepEqual(tieGame.chips,[100,100]);
for(let run=0;run<160;run++){
 const s=game(run%3?'party':'bot','You','TOKEN','smart',true),total=s.players.length*100;
 for(let t=0;t<240&&s.status==='playing';t++){
  if(s.turn!==0){botTurn(s)}
  else if(s.phase==='betting'){
    const {due,raises}=view(s,0,'X',0).bet.limits;
    if(raises.length&&t%4===0)act(s,0,{type:'bet',action:'raise',amount:raises.at(-1)});
    else act(s,0,{type:'bet',action:due?(t%6===0?'fold':'call'):'check'});
  }else cardTurn(s,0,s.caller===null&&t>8);
  assert.equal(s.chips.reduce((a,b)=>a+b,0)+s.bet.pot,total);
  assert.ok(s.chips.every(b=>Number.isInteger(b)&&b>=0));
  if(s.status==='playing')assert.ok(view(s,0,'X',0).hands.flat().filter(Boolean).every(c=>c===true));
 }
 assert.equal(s.status,'finished');assert.equal(s.bet.settled,true);
 assert.ok(s.bet.winners.every(p=>!s.bet.folded[p]));
 assert.equal(s.bet.payouts.reduce((a,b)=>a+b,0),s.bet.awarded);
}
// Raise can't exceed poorest live balance; a low stack is refilled free next round.
const poor=game('friend','A','1','smart',true);seatFriend(poor,{name:'B',token:'2'},100);act(poor,0,{type:'start'});
poor.chips[0]=10;
assert.deepEqual(view(poor,0,'X',0).bet.limits.raises,[10]);
act(poor,0,{type:'bet',action:'raise',amount:10});act(poor,1,{type:'bet',action:'call'});assert.equal(poor.phase,'draw');cardTurn(poor,0,true);cardTurn(poor,1);
assert.equal(poor.status,'finished');
poor.chips[0]=0;act(poor,0,{type:'rematch'});act(poor,1,{type:'rematch'});assert.equal(poor.chips[0],90);
console.log('160 betting games passed: verified ante, betting sequence, affordability, fold, tie, pot conservation, privacy, and free virtual refill.');

// A folded party player cannot match, take a turn, or be targeted by a power.
const foldParty=game('party','You','TOKEN','smart',true);act(foldParty,0,{type:'bet',action:'raise',amount:10});
act(foldParty,1,{type:'bet',action:'fold'});for(let p=2;p<5;p++)act(foldParty,p,{type:'bet',action:'call'});
assert.equal(foldParty.phase,'draw');assert.equal(foldParty.turn,0);
foldParty.stock.push({r:'Q',s:'♠'});act(foldParty,0,{type:'draw',source:'stock'});act(foldParty,0,{type:'power'});
assert.throws(()=>act(foldParty,0,{type:'swap',owner:1,i:0,j:0}),/Select/);
act(foldParty,0,{type:'skipPower'});act(foldParty,0,{type:'cactus'});assert.equal(foldParty.turn,2);
assert.throws(()=>act(foldParty,1,{type:'match',i:0}),/folded/);
for(let p=2;p<5;p++)cardTurn(foldParty,p);
assert.equal(foldParty.status,'finished');assert.ok(!foldParty.bet.winners.includes(1));assert.equal(foldParty.bet.closed,true);
console.log('Opening betting and folded-player turn/target protections passed.');

// Test the exact browser-side invitation handlers, without any clipboard permission or network.
const {runInNewContext}=await import('node:vm');
const inviteSource=await readFile('src/client.js','utf8');
const inviteCodeSource=inviteSource.split('function roomCodeFrom(')[1].split('const initialCode=')[0];
const clipboardSource=inviteSource.split('function pasteRoomCode(')[1].split("$('copyCode').onclick")[0];
const invitationOrigin='https://cactusrodeogame.com',clipboardWrites=[],inviteAnalytics=[],prompts=[];
const selectors={joinCode:{addEventListener(){}},inviteFeedback:{}};let pastePrevented=0,inviteError='',clipboardDenied=false;
const inviteDriver=runInNewContext('function roomCodeFrom('+inviteCodeSource+'function pasteRoomCode('+clipboardSource+';({roomCodeFrom,pasteRoomCode,copyRoomValue})',{
 URL,location:{origin:invitationOrigin},G:{mode:'friend',code:'ABCDE23'},$:id=>selectors[id],error:value=>{inviteError=value},
 navigator:{clipboard:{async writeText(v){if(clipboardDenied)throw Error('Clipboard denied');clipboardWrites.push(v)}}},
 window:{rodeoAnalytics:(...a)=>inviteAnalytics.push(a)},prompt:(...a)=>prompts.push(a),setTimeout:()=>1,clearTimeout:()=>{}
});
assert.equal(inviteDriver.roomCodeFrom('abcde23',invitationOrigin),'ABCDE23');
const paste=value=>inviteDriver.pasteRoomCode({clipboardData:{getData:()=>value},preventDefault(){pastePrevented++}});
paste(invitationOrigin+'/?room=abcde23');assert.equal(selectors.joinCode.value,'ABCDE23');assert.equal(pastePrevented,1);
paste('https://other.example/?room=ZZZZZ23');assert.equal(selectors.joinCode.value,'ABCDE23');assert.equal(pastePrevented,2);assert.match(inviteError,/Cactus Rodeo/);
assert.equal(inviteDriver.roomCodeFrom(invitationOrigin+'/?room=ABCDE23&room=ABCDE24',invitationOrigin),'');
await inviteDriver.copyRoomValue('code');assert.equal(selectors.inviteFeedback.textContent,'Room code copied');
await inviteDriver.copyRoomValue('link');assert.deepEqual(clipboardWrites,['ABCDE23',invitationOrigin+'/?room=ABCDE23']);assert.equal(selectors.inviteFeedback.textContent,'Invite link copied');assert.deepEqual(inviteAnalytics,[['invite_shared','friend']]);
clipboardDenied=true;await inviteDriver.copyRoomValue('code');assert.deepEqual(prompts,[['Copy this room code:','ABCDE23']]);
console.log('Invite controls passed: code copy, link copy, link paste, host check, and manual clipboard fallback.');

{
 const {runInNewContext}=await import('node:vm');
 const client=await readFile('src/client.js','utf8');
 const pollSource=client.slice(client.indexOf('const connectionNotice='),client.indexOf('async function move('));
 const banner={textContent:''},events={},seen=[];
 let fail=true;
 const ctx={
  G:{code:'QA',version:3},T:'one',busy:false,polling:false,
  $:()=>banner,error:msg=>{banner.textContent=msg;},update:g=>{ctx.G=g},
  document:{hidden:false,addEventListener:(n,f)=>{events[n]=f;}},
  addEventListener:(n,f)=>{events[n]=f;},
  api:async(route,body)=>{seen.push(body);if(fail)throw Error('offline');return {unchanged:true};}
 };
 const poll=runInNewContext(pollSource+'\npoll',ctx);
 await poll();assert.match(banner.textContent,/Reconnecting/);
 fail=false;await events.online();assert.equal(banner.textContent,'');
 banner.textContent='You already drew a card.';await poll();assert.equal(banner.textContent,'You already drew a card.');
 ctx.document.hidden=true;events.visibilitychange();assert.equal(seen.length,3);
 ctx.document.hidden=false;events.visibilitychange();assert.equal(seen.length,4);
 await new Promise(resolve=>setImmediate(resolve));
 let finish;ctx.api=()=>new Promise(resolve=>{finish=resolve;});const older=poll();
 ctx.T='two';banner.textContent='Connection interrupted. Reconnecting…';
 finish({unchanged:true});await older;assert.match(banner.textContent,/Reconnecting/);
 console.log('Reconnect polling passed: unchanged clears banner, real errors stay, foreground checks resume, old sessions cannot alter the new session.');
}

{
 const {runInNewContext}=await import('node:vm');
 const client=await readFile('src/client.js','utf8');
 const hints=runInNewContext(client.slice(client.indexOf('function drawHint('),client.indexOf('function stage('))+'\ndrawHint');
 const opening={me:0,hands:[[true,true,true,true]],caller:null,canDrawStock:true,discard:null};
 assert.match(hints(opening),/^Draw from the deck\..*face down.*remember/);
 assert.doesNotMatch(hints(opening),/discard/);
 assert.match(hints({...opening,discard:{r:'K'}}),/top discard/);
 assert.match(hints({...opening,canDrawStock:false,discard:{r:'K'}}),/^The deck is empty/);
 assert.match(hints({...opening,canDrawStock:false}),/call Cactus/);
 assert.match(hints({...opening,hands:[[]],caller:1}),/End your final turn/);
 assert.match(hints({...opening,caller:1}),/last move/);
 console.log('Opening-turn guidance passed: face-down cards, available piles, empty hands and final turns.');
}

{
 const friend=game('friend','Host','H','smart');
 seatFriend(friend,{name:'Guest',token:'G'},100);
 assert.equal(view(friend,0,'ROOM',0).turnDeadline,null);
 act(friend,0,{type:'start'});
 const expiry=friend.turnDeadline;
 assert.equal(CARD_TURN_MS,60_000);assert.ok(expiry>Date.now());
 assert.equal(expireCardTurn(friend,expiry-1),false);
 const hand=structuredClone(friend.hands[0]);
 act(friend,0,{type:'draw',source:'stock'});
 const drawn=friend.drawn;
 assert.equal(friend.turnDeadline,expiry);
 assert.equal(expireCardTurn(friend,expiry),true);
 assert.deepEqual(friend.hands[0],hand);
 assert.deepEqual(top(friend),{...drawn,usable:false});
 assert.equal(friend.turn,1);assert.equal(friend.phase,'draw');
 assert.equal(friend.turnDeadline,expiry+60_000);
 assert.equal(expireCardTurn(friend,expiry),false);
 act(friend,1,{type:'draw',source:'discard'});
 assert.equal(expireCardTurn(friend,friend.turnDeadline),true);
 assert.deepEqual(top(friend),{...drawn,usable:false});
 assert.equal(friend.turn,0);
 act(friend,0,{type:'draw',source:'stock'});
 act(friend,0,{type:'discard'});
 act(friend,0,{type:'cactus'});
 assert.equal(friend.turn,1);
 assert.equal(expireCardTurn(friend,friend.turnDeadline),true);
 assert.equal(friend.status,'finished');assert.equal(friend.turnDeadline,null);
 for(const mode of ['bot','party']){
  const alone=game(mode,'Solo','B','smart');
  const deadline=alone.turnDeadline;
  assert.ok(Number.isFinite(deadline)&&deadline>Date.now());
  assert.equal(expireCardTurn(alone,deadline-1),false);
  assert.ok(expireCardTurn(alone,deadline));
  assert.equal(alone.turn,1);assert.equal(alone.turnDeadline,null);
  assert.equal(expireCardTurn(alone,deadline+600_000),false);
  for(let i=0;i<alone.players.length&&alone.status==='playing'&&alone.turn!==0;i++)botTurn(alone);
  assert.equal(alone.status,'playing');assert.equal(alone.turn,0);
  assert.ok(alone.turnDeadline>Date.now());
 }
 assert.equal(game('bot','Solo','B','smart',true).turnDeadline,null);
 const betting=game('friend','Host','H','smart',true);
 seatFriend(betting,{name:'Guest',token:'G'},100);
 act(betting,0,{type:'start'});
 assert.equal(betting.turnDeadline,null);
 assert.equal(expireCardTurn(betting,Date.now()+600_000),false);
 act(betting,0,{type:'bet',action:'check'});act(betting,1,{type:'bet',action:'check'});
 assert.equal(betting.phase,'draw');assert.ok(betting.turnDeadline>Date.now());
 console.log('Turn timer checks passed: friends, plain and party bots, held cards, final laps and untimed betting.');
}
