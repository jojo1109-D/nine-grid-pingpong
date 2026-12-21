'use strict';
const test=require('node:test'), a=require('node:assert/strict');
for (const k of ['players','spin','exchange','playbook','opponent','game','paired','notebook'])require('../../src/practice/'+k+'.js');
const defaults={action:'drive',serve:false,spinSpec:null,band:0,lane:1,stretch:0,pressure:.30,
  attackSkill:70,defenseSkill:70,signature:null,read:0,shortBall:false,playerHits:true};
const measure=partial=>PingGame.evaluate({...defaults,...partial});
test('body and width rule reacts to actual position, flight and next target, for either side',()=>{
  for(const playerHits of [true,false]) {
    const jam=measure({playerHits}).cramped;
    a.ok(jam>.9);
    a.equal(measure({playerHits,stretch:.2}).cramped,0);
    a.equal(measure({playerHits,lane:2,stretch:.01}).cramped,0);
    a.equal(measure({playerHits,action:'push'}).cramped,0);
    a.ok(measure({playerHits,action:'push',band:2,shortBall:true}).cramped>.90);
    const wide={playerHits,lane:0,stretch:.35};
    a.ok(measure({...wide,restricted:jam}).net>measure(wide).net);
    a.equal(measure({playerHits,restricted:jam}).net,measure({playerHits}).net);
  }
  const preset=PingGame.create({storage:null}).getState();
  const c=PingOpponent.createMatch({...preset.cpuSettings,start:'early'},preset.profiles.player);
  const place=t=>c.placement('steady',.5,'right',false,()=>.55,.5,.4,t)[0];
  a.ok(Math.abs(place(1)-.5)<Math.abs(place(0)-.5));
});
test('changing depth changes costs, and immediate success remains conditional on a landed shot',()=>{
  const deep=measure({band:0}),mid=measure({band:1});
  a.ok(deep.direct>mid.direct && deep.out>mid.out && mid.recovery>deep.recovery);
  a.ok(measure({band:0,pressure:.84}).out>measure({band:0,pressure:.25}).out);
  a.ok(measure({action:'reloop',pressure:.9}).net>measure({action:'block',pressure:.9}).net);
  for(const action of ['push','flick','loop','drive','block','counter','reloop','finish'])for(const p of [0,.32,.53,.79,1]){
    for(const lane of [0,1,2])for(const band of [0,1,2])for(const delta of [-45,45]){
      const m=measure({action,lane,band,pressure:p,attackSkill:delta<0?50:95,defenseSkill:delta<0?95:50,restricted:1});
      a.ok(m.net+m.out<1 && m.direct>=0 && m.direct<=1 && m.sentPressure>=0 && m.sentPressure<=1);
      a.ok(Number.isFinite(m.direct));
    }
  }
});
test('comparing the same decision never changes its answer, reversing roles flips the sign, chunk size is immaterial',()=>{
  const g=PingGame.create({storage:null,random:()=>0});
  g.setTarget(7);g.act();g.advance(5000);
  const s=g.getState(),shot=s.events[0].shots[0],base=JSON.stringify(s);
  const same=PingPaired.batch(shot,{target:7});same.take(256);
  const equal=same.snapshot();
  a.equal(equal.leftOnly+equal.rightOnly,0);a.equal(equal.d,0);a.equal(equal.ci,null);
  const one=PingPaired.batch(shot,{target:3,spinId:'strong-top-right'});
  const two=PingPaired.batch(shot,{target:3,spinId:'strong-top-right'});
  one.take(1024);for(let j=0;j<16;j++)two.take(64);
  a.deepEqual(one.snapshot(),two.snapshot());
  const x=one.snapshot();
  a.ok(x.ci && x.ci[0]<x.d && x.d<x.ci[1]);
  a.equal(x.b.won-x.a.won,x.rightOnly-x.leftOnly);
  const backwards=PingPaired.batch({...shot,target:3,spinId:'strong-top-right'},{target:7,spinId:shot.spinId});
  backwards.take(1024);
  a.equal(backwards.snapshot().d,-x.d);
  a.equal(JSON.stringify(s),base);
});
test('fixed plans, trials and point exports preserve play state under different random seeds and shot horizons',()=>{
  let exported=0;
  for(let j=0;j<24;j++){
    const g=PingGame.create({random:PingPaired.generator(j+380),storage:null}),s=g.getState();
    g.configureOpponent({...s.cpuSettings,readMode:'pattern',memory:[0,2,4,6,8,12][j%6],
      servePool:Object.keys(PingSpin.catalogue)[j%17],review:[1,2,4,6][j%4]});
    const uncompleted=PingNotebook.exportBook(s);
    a.equal(uncompleted.complete,false);a.equal(uncompleted.points.length,0);
    while(s.phase!=='over'){
      g.setTarget(1+((s.rally+2*j+s.scouting.points)%9));
      g.act();g.advance(99999);
    }
    const out=PingNotebook.exportBook(s);
    a.equal(out.complete,true);a.deepEqual(out.score,[s.playerScore,s.cpuScore]);
    a.equal(out.points.length,s.playerScore+s.cpuScore);
    a.equal(out.points.filter(x=>x.winner==='player').length,s.playerScore);
    a.equal(out.points.filter(p=>p.server==='player').length,out.points.filter(p=>p.readBeforeServe).length);
    for(const point of out.points){
      for(const shot of point.shots){
        a.ok(shot.fault?shot.zone===null:Number.isInteger(shot.zone));
        if(shot.side==='player')a.ok(PingGame.alternatives(shot).includes(shot.action));
      }
      exported++;
    }
    const log=JSON.stringify(out);g.reset();
    a.equal(log,JSON.stringify(out));a.equal(PingNotebook.exportBook(g.getState()).points.length,0);
  }
  a.ok(exported>264);
});
test('the short no-spin setting is not universal: selecting the back line still projects long',()=>{
  for(const side of [true,false]){
    const bounce=d=>PingSpin.secondBounce(PingSpin.get('none'),side?d:1-d,side);
    a.equal(bounce(.25).short,true);a.equal(bounce(.08).short,false);
  }
  const g=PingGame.create({storage:null,random:()=>.99});
  a.equal(g.configureOpponent({...g.getState().cpuSettings,servePool:'strange'}),false);
  a.equal(g.configureOpponent({...g.getState().cpuSettings,readMode:'guess-now'}),false);
  a.equal(g.setFallback('shortFlat','reloop'),false);
  a.equal(g.setFallback('shortFlat','flick'),true);
  a.throws(()=>PingGame.tryPoint({metrics:null},{target:5,random:()=>0}));
});
