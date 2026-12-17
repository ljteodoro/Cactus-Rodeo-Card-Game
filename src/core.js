const CARD_TURN_MS=60_000;
function hasTurnClock(s){return s.status==='playing'&&!s.closed&&s.phase!=='betting'&&(s.mode==='friend'||(solo(s)&&s.turn===0))}
function armTurnClock(s,now=Date.now()){s.turnDeadline=hasTurnClock(s)?now+CARD_TURN_MS:null}
function expireCardTurn(s,now=Date.now()){
 if(!hasTurnClock(s)||!Number.isFinite(s.turnDeadline)||now<s.turnDeadline)return false;
 const p=s.turn;
 if(s.phase==='held'){
  if(s.source==='discard'){
   s.discard.splice(s.drawDiscardIndex??s.discard.length,0,{...s.drawn,usable:s.eligible});
   s.drawn=null;s.eligible=false;
  }else act(s,p,{type:'discard'});
 }
 log(s,s.players[p].name+' ran out of turn time.');
 advanceCardTurn(s,p,now);
 return true;
}
const SUITS=['♠','♥','♣','♦'], RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
function deck(){let a=SUITS.flatMap(s=>RANKS.map(r=>({r,s})));for(let i=a.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function value(c){return !c?0:c.r==='K'?0:c.r==='A'?1:['J','Q'].includes(c.r)?10:Number(c.r)}
function power(c){return !c?null:c.r==='Q'?'swap':['J','10','9'].includes(c.r)?'spy':['8','7','6'].includes(c.r)?'peek':null}
function top(s){return s.discard.at(-1)||null}
function label(c){return c.r+c.s}
function secret(){return Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('')}
function code(){let a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from(crypto.getRandomValues(new Uint8Array(7)),n=>a[n%a.length]).join('')}
const MAX_FRIEND_PLAYERS=5;
const BOT_NAMES=['Prickles','Cholla','Poppy','Saguaro','Spike','Aloe','Sandy','Barrel','Clover','Rio'];
function rand(n){return crypto.getRandomValues(new Uint32Array(1))[0]%n}
function solo(s){return s.mode==='bot'||s.mode==='party'}
function participants(s){return [...s.players,...(s.queue||[])]}
function occupied(s){return participants(s).filter(p=>!p.departed).length}
function game(mode,name,token,difficulty,bettingEnabled=false,account=null){
 const players=[{name,token,...(account?{accountId:account.id,bestStreak:account.best_streak||0}:{})}];
 if(mode==='party'){
  const names=[...BOT_NAMES];for(let i=0;i<4;i++)players.push({name:names.splice(rand(names.length),1)[0],token:'BOT'});
 }else if(mode==='bot')players.push({name:'Prickles',token:'BOT'});
 const s={mode,difficulty,players,queue:[],bettingEnabled:!!bettingEnabled,bettingAtStart:true,chips:players.map((_,i)=>i===0&&account?account.balance:BUY_IN),round:1,wins:players.map(()=>0),log:[],status:mode==='friend'?'waiting':'playing'};
 if(mode==='friend'){s.log=[];resetLobby(s);log(s,'Room created. Share the code to invite friends.')}else deal(s);
 return s;
}
function resetLobby(s){

 Object.assign(s,{turnDeadline:null,hands:s.players.map(()=>[]),stock:[],discard:[],turn:0,phase:'lobby',drawn:null,eligible:false,caller:null,reveal:s.players.map(()=>null),ready:s.players.map(()=>false),score:null,winners:null,bet:null,motion:[],motionSeq:0});
 s.knowledge=s.players.map(()=>s.players.map(()=>[]));
}
function seatFriend(s,player,balance){
 s.players.push(player);s.chips.push(balance);s.wins.push(0);
}
function seatQueue(s){
 for(const {balance,...player} of s.queue||[])seatFriend(s,player,balance);
 s.queue=[];
}
function deal(s){let n=s.players.length;s.stock=deck();s.hands=s.players.map(()=>s.stock.splice(0,4));s.discard=[];s.turn=(s.round-1)%n;s.phase='draw';s.drawn=null;s.eligible=false;s.caller=null;s.reveal=s.players.map(()=>null);s.knowledge=s.players.map(()=>s.players.map(()=>[]));s.turns=0;s.last=null;s.motion=[];s.motionSeq=0;s.score=null;s.winners=null;s.forfeit=null;s.ready=s.players.map(()=>false);s.log=[];s.nextBotAt=Date.now()+1700;log(s,'Four hidden cards each. Let’s play!');if(s.bettingEnabled){setupBet(s);if(s.bettingAtStart){s.bet.stage='opening';s.phase='betting';log(s,'Opening bets: check, bet, call, raise or fold before the first card turn.')}}else s.bet=null;armTurnClock(s);}
function upgrade(s){
 s.queue??=[];
 // Rooms saved before group lobbies had a reserved second seat and pre-dealt cards.
 if(s.mode==='friend'&&s.status==='waiting'&&s.players[1]&&!s.players[1].token){
  s.players.pop();s.chips=[(s.chips?.[0]??BUY_IN)+(s.bet?ANTE:0)];s.wins=[s.wins[0]||0];
  resetLobby(s);s.log=[];log(s,'Room ready. Share the code to invite friends.');
 }
 if(!s.knowledge){s.knowledge=s.players.map((_,v)=>s.players.map((_,o)=>(v===o?s.memory?.[v]:s.spyMemory?.[v])||[]));delete s.memory;delete s.spyMemory}if(!s.motion){s.motion=[];s.motionSeq=0}return s}
function memories(s,v,o){return s.knowledge[v][o]}
function activePlayer(s,p){return !s.players[p]?.departed&&!s.bet?.folded[p]&&s.forfeit!==p}
function opponents(s,p){return s.players.map((_,i)=>i).filter(i=>i!==p&&activePlayer(s,i))}
function nextActive(s,p){let next=(p+1)%s.players.length;while(!activePlayer(s,next)&&next!==p)next=(next+1)%s.players.length;return next}
function log(s,msg){s.log.unshift({msg,at:Date.now()});s.log=s.log.slice(0,12)}
function motion(s,type,p,details={}){s.motionSeq=(s.motionSeq||0)+1;(s.motion??=[]).push({id:s.motionSeq,type,p,...details});s.motion=s.motion.slice(-24)}
function fail(msg){throw new Error(msg)}
function count(h){return h.filter(Boolean).length}
function drawStock(s){if(!s.stock.length&&s.discard.length>1){let hold=s.discard.pop();s.stock=s.discard;for(let i=s.stock.length-1;i>0;i--){let j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[s.stock[i],s.stock[j]]=[s.stock[j],s.stock[i]]}s.discard=[hold];log(s,'The discard pile was shuffled into a new deck.')}return s.stock.pop()||null}
function validSlot(s,p,i){return Number.isInteger(p)&&p>=0&&p<s.players.length&&Number.isInteger(i)&&i>=0&&i<s.hands[p].length&&!!s.hands[p][i]}
function discard(s,c,usable=false){s.discard.push({...c,usable})}
function known(s,viewer,owner,i,c){memories(s,viewer,owner)[i]=c?c.r:null}
function forget(s,owner,i){for(let v=0;v<s.players.length;v++)memories(s,v,owner)[i]=null}
const ANTE=10, BUY_IN=100, BET_INCREMENTS=[10,25,50];
function setupBet(s){
 if(!s.chips||s.chips.length!==s.players.length)s.chips=s.players.map(()=>BUY_IN);
 const n=s.players.length;let refilled=[];
 for(let p=0;p<n;p++){if(s.chips[p]<ANTE){s.chips[p]=BUY_IN;refilled.push(s.players[p].name||'Friend')}s.chips[p]-=ANTE}
 s.bet={stage:'showdown',closed:false,pot:ANTE*n,current:0,contributed:Array(n).fill(0),folded:Array(n).fill(false),acted:Array(n).fill(false),raises:0,payouts:Array(n).fill(0),winners:[],awarded:0,settled:false};
 if(refilled.length)log(s,refilled.join(', ')+' received a free $100 play-money refill.');
 log(s,'Everyone antes $'+ANTE+'. Pot: $'+s.bet.pot+'.');
}
function liveBettors(s){return s.players.map((_,i)=>i).filter(i=>!s.bet.folded[i])}
function betLimits(s,p){
 const b=s.bet;if(!b||b.settled||b.closed||b.folded[p]||s.phase!=='betting')return {due:0,raises:[]};
 const due=b.current-b.contributed[p];
 // Equal-stake limit: no player can raise beyond the smallest live stack.
 const cap=Math.min(...liveBettors(s).map(i=>s.chips[i]+b.contributed[i]))-b.current;
 return {due,raises:b.raises>=3?[]:BET_INCREMENTS.filter(a=>a<=cap)};
}
function beginBet(s){
 s.phase='betting';s.turnDeadline=null;s.bet.stage='showdown';s.turn=nextActive(s,s.caller);s.nextBotAt=Date.now()+1200;
 log(s,'Showdown betting: check, bet, call, raise or fold before the reveal.');
}
function bettingAction(s,p,a){
 let b=s.bet;if(s.turn!==p||!b||b.settled||b.folded[p])fail('Wait for your betting turn.');
 const {due,raises}=betLimits(s,p),name=s.players[p].name;
 let amount=0,verb='';
 if(a.action==='check'){if(due!==0)fail('Call, raise or fold.');verb='checked';}
 else if(a.action==='call'){if(!due||due>s.chips[p])fail('No bet to call.');amount=due;verb='called $'+due;}
 else if(a.action==='raise'){if(!raises.includes(a.amount))fail('Choose an available bet size.');amount=due+a.amount;verb=(b.current?'raised by $':'bet $')+a.amount;b.current+=a.amount;b.raises++;b.acted.fill(false);}
 else if(a.action==='fold'){if(!due)fail('You can check instead.');b.folded[p]=true;verb='folded';}
 else fail('Choose a betting action.');
 if(amount>s.chips[p])fail('Not enough play chips.');
 s.chips[p]-=amount;b.contributed[p]+=amount;b.pot+=amount;b.acted[p]=true;
 log(s,name+' '+verb+'.');motion(s,'bet',p,{action:a.action,amount,verb});
 advanceBet(s,p);
}
function advanceBet(s,p){
 const b=s.bet,live=liveBettors(s);
 if(live.length===1){finish(s);return;}
 if(live.every(i=>b.acted[i]&&b.contributed[i]===b.current)){
  b.closed=true;
  if(b.stage==='opening'){s.phase='draw';const first=(s.round-1)%s.players.length;s.turn=activePlayer(s,first)?first:nextActive(s,first);s.nextBotAt=Date.now()+1600;log(s,'Opening bets are closed. Pot: $'+b.pot+'. Cards are in play.');armTurnClock(s);return;}
  finish(s);return;
 }
 let next=(p+1)%s.players.length;for(let k=0;k<s.players.length;k++){if(!b.folded[next]&&(!b.acted[next]||b.contributed[next]!==b.current))break;next=(next+1)%s.players.length}
 s.turn=next;s.nextBotAt=Date.now()+1200;
}
function finish(s){
 s.status='finished';s.turnDeadline=null;s.score=s.hands.map(h=>h.reduce((a,c)=>a+value(c),0));
 let eligible=s.players.map((_,i)=>i).filter(i=>activePlayer(s,i)),low=Math.min(...eligible.map(i=>s.score[i])),w=eligible.filter(i=>s.score[i]===low);
 s.winners=w;
 if(w.length===1)s.wins[w[0]]++;
 if(s.bet&&!s.bet.settled){
  let b=s.bet;const share=Math.floor(b.pot/w.length),extra=b.pot%w.length;
  // Deterministic odd chips, distributed clockwise from the round's starting seat.
  const order=[...w].sort((a,c)=>(a-(s.round-1)%s.players.length+s.players.length)%s.players.length-(c-(s.round-1)%s.players.length+s.players.length)%s.players.length);
  order.forEach((i,k)=>{let pay=share+(k<extra?1:0);s.chips[i]+=pay;b.payouts[i]=pay});
  b.awarded=b.pot;b.pot=0;b.winners=w;b.settled=true;
  log(s,(w.length>1?'Split pot: '+w.map(i=>s.players[i].name).join(', '):s.players[w[0]].name+' wins the pot')+' · $'+b.awarded+'.');
 }else log(s,'Cards revealed. '+(w.length>1?'Tie for first: '+w.map(i=>s.players[i].name).join(', '):s.players[w[0]].name+' wins!'));
}
function advanceCardTurn(s,p,now=Date.now()){
 // The original caller is the final-lap boundary even after they leave.
 for(let step=1;step<=s.players.length;step++){
  const next=(p+step)%s.players.length;
  if(next===s.caller){if(s.bettingEnabled&&s.bet&&!s.bettingAtStart)beginBet(s);else finish(s);return}
  if(activePlayer(s,next)){s.turn=next;s.phase='draw';s.turns++;s.nextBotAt=now+1900;armTurnClock(s,now);return}
 }
}
function maybeRematch(s){
 if(s.status!=='finished'||s.closed||occupied(s)<2||!s.players.every((p,i)=>p.departed||s.ready[i]))return;
 const seats=s.players.map((_,i)=>i).filter(i=>!s.players[i].departed);
 s.players=seats.map(i=>s.players[i]);s.chips=seats.map(i=>s.chips[i]);s.wins=seats.map(i=>s.wins[i]);
 s.round++;s.status='playing';s.bettingAtStart=true;seatQueue(s);deal(s);
}
function departFriend(s,p){
 const wasPlaying=s.status==='playing',player=s.players[p];
 player.departed=true;player.forfeited=wasPlaying;
 log(s,player.name+(wasPlaying?' left and forfeited the round.':' left the room.'));
 if(!wasPlaying){if(!s.players.some(x=>!x.departed))s.closed=true;else maybeRematch(s);return}
 if(s.bet)s.bet.folded[p]=true;
 if(s.turn===p&&s.drawn){
  // Restore the draw without revealing a stock card or changing discard eligibility.
  if(s.source==='discard')s.discard.splice(s.drawDiscardIndex??s.discard.length,0,{...s.drawn,usable:s.eligible});else s.stock.unshift(s.drawn);
  s.drawn=null;s.eligible=false;
 }
 if(s.players.filter((_,i)=>activePlayer(s,i)).length<=1){finish(s);return}
 if(s.phase==='betting')advanceBet(s,s.turn===p?p:(s.turn+s.players.length-1)%s.players.length);
 else if(s.turn===p)advanceCardTurn(s,p);
}
function act(s,p,a){let others=opponents(s,p),other=others[0],n=s.players[p].name;
 if(a.type==='start'){
  if(s.mode!=='friend'||s.status!=='waiting'||p!==0)fail('Only the host can start the round from the lobby.');
  if(s.players.length<2)fail('At least two players are needed.');
  s.status='playing';deal(s);return;
 }
 if(a.type==='rematch'){if(s.closed)fail('This table is closed. Start a new game.');if(s.players[p].departed)fail('You left this round.');if(s.status!=='finished')fail('Finish this round first.');if(occupied(s)<2)fail('Invite one more player to play again.');s.ready[p]=true;if(solo(s))s.ready.fill(true);maybeRematch(s);return}
 if(s.status!=='playing')fail('The game is not active.');
 if(s.phase==='betting'){if(a.type!=='bet')fail('Complete betting first.');bettingAction(s,p,a);return}
 if(a.type==='bet')fail('Opening betting has closed.');
 if(!activePlayer(s,p))fail('You folded. Wait for the next round.');
 if(a.type==='match'){let i=a.i;if(!validSlot(s,p,i)||!top(s))fail('Choose a card and a discard to match.');let c=s.hands[p][i];if(c.r===top(s).r){s.hands[p][i]=null;forget(s,p,i);discard(s,c,true);log(s,n+' matched '+c.r+' and removed a card.');s.last={kind:'match',p};motion(s,'match',p,{i,card:c});}else{for(let v=0;v<s.players.length;v++){known(s,v,p,i,c);s.reveal[v]={owner:p,i,card:c,id:secret()}}let added=0;for(let k=0;k<2;k++){let card=drawStock(s);if(card){s.hands[p].push(card);added++}}log(s,n+' missed a match ('+label(c)+') and drew '+added+' penalty cards.');s.last={kind:'miss',p};motion(s,'miss',p,{i,added});}return}
 if(s.turn!==p)fail('Wait for your turn.');
 if(a.type==='draw'){if(s.phase!=='draw')fail('You already drew a card.');let c=a.source==='discard'?s.discard.pop():drawStock(s);if(!c)fail('That pile is empty.');s.drawn={r:c.r,s:c.s};s.eligible=a.source!=='discard'||!!c.usable;s.source=a.source==='discard'?'discard':'stock';s.drawDiscardIndex=s.discard.length;s.phase='held';motion(s,'draw',p,{source:s.source});log(s,n+' drew '+(s.source==='discard'?'a '+label(c)+' from the discard pile.':'from the deck.'));return}
 if(a.type==='replace'){if(s.phase!=='held'||!validSlot(s,p,a.i))fail('Draw a card, then choose a slot.');let c=s.hands[p][a.i];s.hands[p][a.i]=s.drawn;forget(s,p,a.i);known(s,p,p,a.i,s.drawn);if(s.source==='discard')others.forEach(v=>known(s,v,p,a.i,s.drawn));discard(s,c,true);motion(s,'replace',p,{i:a.i,card:c});log(s,n+' replaced a card and discarded '+label(c)+'.');s.drawn=null;s.phase='finish';return}
 if(a.type==='discard'||a.type==='power'){if(s.phase!=='held')fail('Draw a card first.');let pow=power(s.drawn);if(a.type==='power'&&(!pow||!s.eligible))fail('No usable power on this card.');discard(s,s.drawn,false);motion(s,a.type,p,{card:s.drawn});log(s,n+' discarded '+label(s.drawn)+(a.type==='power'?' to use '+pow.toUpperCase()+'.':'.'));s.drawn=null;s.phase=a.type==='power'?pow:'finish';return}
 if(a.type==='peek'){if(s.phase!=='peek'&&s.phase!=='spy')fail('No peek power is active.');let owner=s.phase==='peek'?p:(a.owner??other);if(!validSlot(s,owner,a.i)||(s.phase==='spy'&&(owner===p||!activePlayer(s,owner))))fail('Choose an existing card.');let c=s.hands[owner][a.i];known(s,p,owner,a.i,c);s.reveal[p]={owner,i:a.i,card:c,id:secret()};motion(s,'peek',p,{owner,i:a.i});log(s,n+' peeked at '+(owner===p?'their own':s.players[owner].name+'’s')+' card.');s.phase='finish';return}
 if(a.type==='swap'){let owner=a.owner??other;if(s.phase!=='swap'||owner===p||!validSlot(s,p,a.i)||!validSlot(s,owner,a.j)||!activePlayer(s,owner))fail('Select one card from each hand.');[s.hands[p][a.i],s.hands[owner][a.j]]=[s.hands[owner][a.j],s.hands[p][a.i]];for(let v=0;v<s.players.length;v++){let mem=memories(s,v,p),opp=memories(s,v,owner);[mem[a.i],opp[a.j]]=[opp[a.j]??null,mem[a.i]??null]}motion(s,'swap',p,{owner,i:a.i,j:a.j});log(s,n+' swapped a hidden card with '+s.players[owner].name+'.');s.phase='finish';return}
 if(a.type==='skipPower'){if(!['peek','spy','swap'].includes(s.phase))fail('No power is active.');s.phase='finish';return}
 if(a.type==='end'||a.type==='cactus'){if(s.phase!=='finish'&&!(s.phase==='draw'&&(!count(s.hands[p])||!s.stock.length&&!s.discard.length)))fail('Complete your turn first.');if(a.type==='cactus'&&s.caller!==null)fail('Cactus has already been called.');if(a.type==='cactus'){s.caller=p;motion(s,'cactus',p);log(s,n+' called CACTUS! '+(s.players.length===2?'One last turn.':'Everyone else has one final turn.'))}advanceCardTurn(s,p);return}
 fail('Unknown move.');
}
function guess(r){return r?value({r}):5.5}
function botMatch(s,p=1){if(s.status!=='playing'||s.phase==='betting'||!solo(s)||!activePlayer(s,p)||!top(s))return;let i=memories(s,p,p).findIndex((r,i)=>r===top(s).r&&validSlot(s,p,i));if(i>=0)act(s,p,{type:'match',i})}
function botBet(s,p){
 const {due,raises}=betLimits(s,p);
 if(s.bet.stage==='opening'){
  const roll=rand(100), easy=s.difficulty==='easy';
  if(due>=25&&roll<(due>=50?24:12)){act(s,p,{type:'bet',action:'fold'});return}
  if(raises.length&&roll>(due?92:easy?85:76)){act(s,p,{type:'bet',action:'raise',amount:raises[Math.min(raises.length-1,roll>97?1:0)]});return}
  act(s,p,{type:'bet',action:due?'call':'check'});return;
 }
 // Estimate card totals using only bot memory, not actual hidden cards.
 const est=owner=>s.hands[owner].reduce((sum,c,i)=>sum+(c?guess(memories(s,p,owner)[i]):0),0);
 const mine=est(p),opp=Math.min(...liveBettors(s).filter(i=>i!==p).map(est)),confidence=opp-mine;
 const easy=s.difficulty==='easy',roll=rand(100),aggressive=confidence>3||(confidence>-1&&roll<(easy?12:25)),bluff=roll<(easy?3:8);
 let action='check',amount;
 if(due>0){if((confidence< -6&&due>=25&&roll<70)||(confidence< -2&&due>=50&&roll<55))action='fold';else action='call';}
 if(raises.length&&(aggressive||bluff)&&roll<(due?48:66)){action='raise';amount=raises[Math.min(raises.length-1,confidence>7&&roll<20?2:confidence>3?1:0)];}
 act(s,p,{type:'bet',action,amount});
}
function botTurn(s){
 const p=s.turn;
 if(s.status!=='playing'||!solo(s)||p===0)return;
 if(s.phase==='betting'){botBet(s,p);return}
 const easy=s.difficulty==='easy',hard=s.difficulty==='hard';
 // A bot can use remembered ranks, occupied slots and the public discard,
 // never the actual rank of a facedown card it hasn't seen.
 const own=()=>s.hands[p].flatMap((card,i)=>{
  const rank=memories(s,p,p)[i];
  return card?[{i,v:guess(rank),seen:!!rank}]:[];
 }).sort((a,b)=>b.v-a.v);
 const rivals=()=>opponents(s,p).flatMap(owner=>s.hands[owner].flatMap((card,i)=>{
  const rank=memories(s,p,owner)[i];
  return card?[{owner,i,v:guess(rank),seen:!!rank}]:[];
 })).sort((a,b)=>a.v-b.v);
 botMatch(s,p);
 if(!count(s.hands[p])||!s.stock.length&&!s.discard.length){
  act(s,p,{type:s.caller===null?'cactus':'end'});return;
 }
 const ownCards=own(),candidate=ownCards[0],opposing=rivals(),t=top(s);
 const ownUnknown=ownCards.find(x=>!x.seen),rivalUnknown=opposing.find(x=>!x.seen);
 const swapTarget=opposing[0];
 const useful=pow=>pow==='peek'&&ownUnknown||pow==='spy'&&rivalUnknown||
  pow==='swap'&&swapTarget&&(hard?swapTarget.seen&&candidate.v-swapTarget.v>=2:candidate.v>swapTarget.v);
 const knownGain=t?candidate.v-value(t):0;
 let useDiscard=!!t&&(hard
  ?knownGain>=1.5||knownGain>0&&value(t)<=3||t.usable&&power(t)!=='spy'&&useful(power(t))
  :knownGain>0.2||t.usable&&power(t)==='peek'&&ownUnknown);
 if(!s.stock.length&&s.discard.length===1)useDiscard=true;
 act(s,p,{type:'draw',source:useDiscard?'discard':'stock'});
 const c=s.drawn,pow=s.eligible&&power(c),gain=candidate.v-value(c);
 const powerWorthUsing=pow&&useful(pow);
 const useBeforeSmallSwap=hard&&powerWorthUsing&&gain<1.5&&(pow==='peek'||pow==='swap');
 if(gain>(easy?1:0.3)&&!useBeforeSmallSwap){
  act(s,p,{type:'replace',i:candidate.i});
 }else if(powerWorthUsing){
  act(s,p,{type:'power'});
  if(pow==='peek')act(s,p,{type:'peek',i:ownUnknown.i});
  if(pow==='spy')act(s,p,{type:'peek',i:rivalUnknown.i,owner:rivalUnknown.owner});
  if(pow==='swap')act(s,p,{type:'swap',i:candidate.i,j:swapTarget.i,owner:swapTarget.owner});
 }else act(s,p,{type:'discard'});
 botMatch(s,p);
 const after=own(),est=after.reduce((a,x)=>a+x.v,0);
 const opp=Math.min(...opponents(s,p).map(owner=>s.hands[owner].reduce((a,x,i)=>a+(x?guess(memories(s,p,owner)[i]):0),0)));
 const late=s.turns>s.players.length*14;
 const ahead=s.turns>=s.players.length*3&&est<opp-3;
 const call=s.caller===null&&(est<=(easy?4:hard?5:6)||ahead&&(!hard||after.filter(x=>!x.seen).length<=1)||late);
 act(s,p,{type:call?'cactus':'end'});
}
function closeTable(s,p){
 if(s.closed)return;
 if(s.status==='playing'){
  s.forfeit=p;if(s.bet)s.bet.folded[p]=true;
  log(s,s.players[p].name+' left the table and forfeited the round.');
  finish(s);
 }else if(s.status==='waiting')s.status='cancelled';
 s.closed=true;
}
function view(s,p,code,version){
 const seats=occupied(s),queued=p>=s.players.length,hasQueue=s.queue.length>0;
 if(queued){
  // Waiting players receive roster and capacity only, never the live round or its hidden information.
  const roster=participants(s),member=roster[p],players=roster.filter(x=>!x.departed);p=players.indexOf(member);s={...s,players,status:s.closed?'cancelled':'waiting',wins:players.map(()=>0),chips:players.map(()=>BUY_IN),log:[]};
  resetLobby(s);
 }
 return {code,version,turnDeadline:hasTurnClock(s)?s.turnDeadline??null:null,turnRemainingMs:hasTurnClock(s)&&Number.isFinite(s.turnDeadline)?Math.max(0,s.turnDeadline-Date.now()):null,gameVersion:s.gameVersion??version,queued,seats,hasQueue,maxPlayers:s.mode==='friend'?MAX_FRIEND_PLAYERS:s.players.length,mode:s.mode,difficulty:s.difficulty,status:s.status,me:p,players:s.players.map(({name,bestStreak,accountId,departed,forfeited})=>({name,bestStreak:bestStreak||0,registered:!!accountId,departed:!!departed,forfeited:!!forfeited})),hands:s.hands.map((h,i)=>s.players[i].forfeited?[]:h.map(c=>c?(s.status==='finished'?{r:c.r,s:c.s}:true):null)),stock:s.stock.length,canDrawStock:s.stock.length>0||s.discard.length>1,discard:top(s),turn:s.turn,phase:s.phase,drawn:s.turn===p?s.drawn:null,eligible:s.turn===p&&s.eligible,caller:s.caller,round:s.round,closed:!!s.closed,winners:s.winners||null,forfeit:s.forfeit??null,wins:s.wins,log:s.log,score:s.score?.map((n,i)=>s.players[i].forfeited?null:n)??null,ready:s.ready,reveal:s.reveal[p],last:s.last,motion:s.motion||[],motionSeq:s.motionSeq||0,bettingEnabled:!!s.bettingEnabled,chips:s.bettingEnabled?s.chips:null,bet:s.bet?{...s.bet,limits:betLimits(s,p)}:null};}
