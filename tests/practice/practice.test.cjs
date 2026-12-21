'use strict';
const test=require('node:test');
const a=require('node:assert/strict');
for (const file of ['players','spin','exchange','playbook','opponent','game']) require('../../src/practice/'+file+'.js');
function rng(n) {
  return ()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/4294967296;};
}
function game(random=()=>.99,storage=null) {return PingGame.create({random,storage});}
function step(g) {g.act();g.advance(99999);}
function checkSpin(id) {
  const spin=PingSpin.get(id);
  a.ok(Object.isFrozen(spin));
  a.equal(PingSpin.make(spin.power,spin.vertical,spin.lateral).id,id);
  return spin;
}
test('17 spin choices include a single no-spin state and the eight directions at both strengths',()=>{
  a.equal(Object.keys(PingSpin.catalogue).length,17);
  for(const power of ['strong','weak']) {
    for(const v of ['top','back','side']) {
      for(const lateral of ['none','left','right']) {
        if (v==='side' && lateral==='none') {a.equal(PingSpin.make(power,v,lateral),null);continue;}
        const spec=PingSpin.make(power,v,lateral);
        a.equal(checkSpin(spec.id).power,power);
      }
    }
  }
  a.equal(PingSpin.make('none','back','left').id,'none');
  for (const id of ['strong-flat','strong-side','__proto__','',true,null]) a.equal(PingSpin.get(id),null);
  const g=game();
  for(const id of Object.keys(PingSpin.catalogue)) {
    a.ok(g.setServeSpin(id));
    a.equal(g.playerTurn().spinId,id);
    a.equal(g.playerTurn().action,PingSpin.get(id).action);
  }
  a.equal(g.setServeSpin('zero-top'),false);
});
test('all 153 spin and landing pairs keep sector, second bounce, label and return geometry distinct',()=>{
  for(const id of Object.keys(PingSpin.catalogue)) for(let zone=1;zone<=9;zone++) {
    const g=game(), s=g.getState();
    a.ok(g.setServeSpin(id));
    g.setTarget(zone);
    g.act();
    const first=s.stroke;
    a.equal(first.spinId,id);
    a.equal(first.target,zone);
    a.equal(first.metrics.shortBall,first.projected>=0);
    a.equal(first.metrics.band,Math.floor((zone-1)/3));
    a.equal(first.metrics.lane,(zone-1)%3);
    if(zone<=3) a.ok(!first.metrics.shortBall);
    if(id==='none'&&zone>=4) a.ok(first.metrics.shortBall);
    g.advance(9999);
    a.equal(s.pointLog[0].zone,zone);
    a.equal(s.pointLog[0].spinId,id);
    a.ok(['between','player'].includes(s.phase));
    const forecast=PingSpin.preview(PingSpin.get(id),zone);
    if(forecast!=='半出台边缘')a.equal(forecast,first.metrics.shortBall?'二跳留台':'二跳出台');
  }
});
test('side spin is mirrored across hands of play and changes post-bounce lateral travel at fixed target',()=>{
  const x=[];
  for(const id of ['weak-back-left','weak-back','weak-back-right']){
    const g=game(()=>.5);
    g.setTarget(5);g.setServeSpin(id);g.act();
    g.advance(208+290+515*1.1+.01);
    x.push(g.getState().flight.to[0]);
    a.equal(g.getState().pointLog[0].zone,5);
    const sp=PingSpin.get(id);
    a.equal(PingSpin.turn(sp,true)+PingSpin.turn(sp,false),0);
  }
  a.ok(x[0]<x[1] && x[1]<x[2]);
  a.ok(Math.abs((x[0]+x[2])/2-x[1])<1e-9);
});
test('a serve fault never supplies an actual landing or contaminates later forecasts',()=>{
  const g=game(),s=g.getState();
  let roll=0;
  const first=game(()=>roll);
  first.setServeSpin('strong-top-left');first.setTarget(1);
  let i=0;
  for(let j=1;j<1000;j++) {
    roll=j/1000;
    first.reset();first.setTarget(1);first.setServeSpin('strong-top-left');first.act();
    if(first.getState().stroke.fault){i++;break;}
  }
  a.ok(i);
  first.advance(99999);
  const t=first.getState();
  a.equal(t.cpuScore,1);
  a.equal(t.scouting.playerServes.length,0);
  a.equal(t.events[0].shots[0].zone,null);
  a.equal(t.events[0].shots[0].fault,'out');
  a.equal(t.events[0].shots[0].target,1);
  a.equal(t.firstPlacements.forehand.played,0);
  a.equal(s.playerScore,0);
});
test('general, context-specific and manual choices resolve in order; a short ball never permits reloop',()=>{
  const run=(incoming,extras={})=>PingExchange.resolve({number:2,intent:'control',incoming,...extras});
  const short={short:true,spin:'backspin',attacking:false};
  a.equal(run(short).action,'push');
  a.equal(run(short,{fallback:{shortBack:'flick'}}).action,'flick');
  const actual=run(short,{fallback:{shortBack:'flick'},manual:'push'});
  a.equal(actual.planned,'flick');a.equal(actual.action,'push');
  a.equal(actual.usedFallback,false);a.equal(actual.manual,true);
  a.equal(run({...short,short:false,spin:'topspin'}).action,'block');
  a.equal(run({...short,spin:'topspin'}).action,'drive');
  a.equal(run({...short,spin:'neutral'}).context,'shortFlat');
  a.equal(run({...short,spin:'neutral',short:false}).context,'longFlat');
  for(const b of [true,false]){
    const ctx=run({attacking:true,short:b,spin:'topspin'},{number:5,fallback:{attacked:'reloop'}});
    a.equal(ctx.options.includes('reloop'),!b);
    a.equal(ctx.action,b?'block':'reloop');
    a.equal(ctx.usedFallback,!b);
  }
});
test('third ball after an attacking receive accepts reloop and records it as a true stroke',()=>{
  const g=game(),s=g.getState();
  g.setCompetitor('cpu','MsS001');g.setPlan({opening:'long',third:'attack',rally:'steady'});g.setTarget(2);
  step(g);
  a.equal(s.decision.context,'attacked');
  a.ok(g.chooseShot('reloop'));
  a.equal(s.decision.action,'reloop');
  g.act();a.ok(s.stroke.metrics.net>s.stroke.metrics.out);
  g.advance(208);
  a.equal(s.pointLog[2].action,'reloop');
});
test('fixed/turn/point adjustment timings constrain the plan, while one-shot spin still expires',()=>{
  for(const cadence of ['point','serve','fixed']){
    const g=game(()=>0),s=g.getState();
    a.ok(g.pinServeSpin('weak-top-right'));
    g.setPlan({cadence});
    g.setServeSpin('none');
    g.setPaused(true);
    a.equal(g.setServeSpin('strong-back'),false);
    g.setPaused(false);
    g.act();a.equal(g.setServeSpin('strong-back'),false);g.advance(99999);
    a.equal(s.events[0].shots[0].spinId,'none');
    a.equal(g.playerTurn().spinId,'weak-top-right');
    a.equal(s.canPlan,cadence==='point');
    a.equal(g.setFallback('attacked','reloop'),cadence==='point');
    a.equal(g.pinServeSpin('strong-side-left'),cadence==='point');
    a.ok(g.setServeSpin('weak-back-left'));
    step(g);
    a.equal(s.server,'cpu');
    a.equal(s.canPlan,cadence!=='fixed');
    a.equal(g.setServeSpin('none'),false);
    a.equal(g.pinServeSpin(null),cadence!=='fixed');
    a.equal(g.setPlan({third:'control'}),cadence!=='fixed');
  }
});
test('same 3:3 frequency, opposite sequence read, fallback under sparse observations',()=>{
  const a1=[7,9,7,9,7,9],a2=[7,7,7,9,9,9];
  const freq=PingOpponent.forecast(a1);
  a.equal(freq.shift,0);
  a.deepEqual(freq.probability,PingOpponent.forecast(a2).probability);
  const f=PingOpponent.forecast(a1,'pattern');
  a.equal(f.probability[0],5/6);
  a.equal(f.probability[2],1/6);
  a.ok(f.shift<0);
  const same=PingOpponent.forecast(a2,'pattern');
  a.equal(same.probability[2],5/6);
  a.ok(same.shift>0);
  a.equal(PingOpponent.forecast([7,9,7,9],'pattern').conditional,false);
  a.equal(PingOpponent.forecast([1,2,10]),null);
  a.equal(PingOpponent.forecast([2.2]),null);
  a.equal(PingOpponent.forecast([]).confidence,0);
  for(const zones of [a1,a2,[5,5,5],[1,3,6,1,3,6,1],[2,3,2],[]]) {
    for(const m of ['frequency','pattern']){
      const fc=PingOpponent.forecast(zones,m);
      a.ok(Math.abs(fc.probability.reduce((p,q)=>p+q,0)-1)<1e-9);
      a.ok(Math.abs(fc.shift)<=.09);
    }
  }
});
test('no reading in the absence of memory, no use of current intent, update only when landed point ends',()=>{
  for(const memory of [0,6]) {
    const g=game(()=>0);const s=g.getState();
    a.ok(g.configureOpponent({...s.cpuSettings,readMode:'pattern',memory,review:0}));
    for(let i=0;i<6;i++) {
      while(s.server==='cpu')step(g);
      g.setTarget(i%2?9:7);
      step(g);
    }
    const snapshot=s.scouting.forecast;
    g.setTarget(8);const prev=s.scouting.offset;g.setTarget(9);g.setServeSpin('none');
    a.equal(s.scouting.forecast,snapshot);a.equal(s.scouting.offset,prev);
    a.equal(snapshot.count,memory);
    a.equal(snapshot.conditional,!!memory);
    a.equal(snapshot.shift<0,!!memory);
  }
});
test('no leakage to old browser storage or shared progress, including separate writers',()=>{
  const old=new Map([['pingpong-singles:character:v2','original'],['rally-club.playbook.v1.standard','older']]);
  const data=new Map(old);
  const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),
    key:i=>[...data.keys()][i],get length(){return data.size;}};
  const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:store});
    const g=PingGame.create({random:()=>0});
    a.ok(g.setCharacterMode('custom'));
    g.setFallback('longFlat','loop');
    a.ok(g.configureOpponent({...g.getState().cpuSettings,readMode:'pattern',servePool:'mixed'}));
    step(g);
    for (const [k,v] of old) a.equal(data.get(k),v);
    a.ok([...data.keys()].every(k=>old.has(k)||k.startsWith('ninecourt.practice.')));
    const fresh=PingGame.create().getState();
    a.equal(fresh.builder.mode,'custom');
    a.equal(fresh.playbook.rules.longFlat,'loop');
    a.equal(fresh.matchSettings.servePool,'mixed');
    a.equal(fresh.matchSettings.readMode,'pattern');
  } finally {
    if(before)Object.defineProperty(globalThis,'localStorage',before);
    else delete globalThis.localStorage;
  }
});
test('a full recorded random tape reconstructs real outcomes from every player stroke without changing game or saves',ctx=>{
  let checked=0, reversing=0, profiles=new Set();
  for(let seed=101;seed<=152;seed++){
    const draw=rng(seed),controller=rng(seed+44);
    const memory=new Map(),db={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
    const g=game(draw,db),s=g.getState();
    g.setCharacterMode(['standard','custom','ML001','MsS001'][seed%4]);
    g.setCompetitor('cpu',['standard','ML001','MsS001'][seed%3]);
    profiles.add(s.competitors.player.id+'/'+s.competitors.cpu.id);
    g.configureOpponent({...s.cpuSettings,readMode:seed%2?'frequency':'pattern',servePool:'mixed',review:2});
    g.setFallbacks({shortBack:'flick',attacked:'reloop'});
    g.pinServeSpin('strong-top-right');
    while(s.phase!=='over'){
      if (s.phase==='between' && s.server==='cpu') g.setReceivePosition(Math.floor(controller()*3)-1);
      const turn=g.playerTurn();
      if (turn && turn.number===1) {
        const ids=Object.keys(PingSpin.catalogue);
        g.setServeSpin(ids[Math.floor(controller()*ids.length)]);
      } else if(turn && controller()<.6) g.chooseShot(turn.options[Math.floor(turn.options.length*controller())]);
      g.setTarget(1+Math.floor(controller()*9));
      step(g);
    }
    const snapshot=JSON.stringify(s),save=JSON.stringify([...memory]);
    a.equal(s.events.length,s.playerScore+s.cpuScore);
    for (const point of s.events) for(const shot of point.shots){
      if(shot.side!=='player')continue;
      const found=PingGame.tryPoint(shot,{recorded:point.shots});
      a.equal(found.won,point.winner==='player');
      a.equal(found.rally,point.shots.length);
      a.equal(found.fault,shot.fault);
      a.equal(found.final,point.reason);
      a.deepEqual(found.metrics,shot.metrics);
      const change=PingGame.tryPoint(shot,{target:10-shot.target,random:rng(555)});
      if(change.won!==found.won)reversing++;
      checked++;
    }
    a.equal(JSON.stringify(s),snapshot);a.equal(JSON.stringify([...memory]),save);
  }
  a.equal(profiles.size,12);a.ok(checked>1000);a.ok(reversing>0);
  ctx.diagnostic('逐板重建 '+checked+' 次，52 局，球员搭配 '+profiles.size+' 种。');
});
