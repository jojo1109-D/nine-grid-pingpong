'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {readBook}=require('../../analysis/handbook.cjs');
for (const f of ['players','spin','exchange','playbook','opponent','game','paired','notebook']) require('../../src/practice/'+f+'.js');
function sample(seed,steps=Infinity) {
  const r=PingPaired.generator(seed), pick=PingPaired.generator(1011+seed);
  const g=PingGame.create({storage:null,random:r});
  const s=g.getState();
  g.configureOpponent({...s.cpuSettings,servePool:'mixed',readMode:'pattern'});
  while(s.phase!=='over'&&s.events.length<steps) {
    if(g.playerTurn()?.number===1)g.setServeSpin(Object.keys(PingSpin.catalogue)[Math.floor(pick()*17)]);
    g.setTarget(Math.floor(pick()*9)+1);
    g.act();g.advance(99999);
  }
  return JSON.parse(JSON.stringify(PingNotebook.exportBook(s)));
}
function predictions(b) {
  return b.points.flatMap(p=>p.shots.filter(t=>t.side==='player').map(x=>{
    const next=p.shots[x.number];
    const actual=next?.zone?'左中右'[(next.zone-1)%3]:null;
    return {point:p.index,stroke:x.number,called:'中',actual,correct:actual===null?null:actual==='中',pointWon:p.winner==='player'};
  }));
}
test('手记校验 · 完整、未完赛、加分局、发球换列和无回球分母',()=>{
  let deuce=0,errors=0,doubled=0;
  for(let i=0;i<100;i++) {
    const book=sample(i);
    if(book.score.every(x=>x>=10))deuce++;
    book.playerCalls=predictions(book).reverse();
    const x=readBook(book);
    assert.deepEqual(x.score,book.score);assert(x.complete);
    assert.equal(x.allCalls,x.shots);
    assert.equal(x.hits,book.playerCalls.filter(x=>x.correct===true).length);
    assert.equal(x.excluded,book.playerCalls.filter(x=>x.correct===null).length);
    assert.equal(x.valid,x.shots-x.excluded);
    const points=new Set(book.playerCalls.filter(x=>x.correct!==null).map(x=>x.point));
    assert.equal(x.predicted[0].n+x.predicted[1].n,points.size);
    if(points.size<x.valid)doubled++;
    for (const z of x.rows.filter(x=>x.firstCall)) {
      const calls=book.playerCalls.filter(v=>v.point===z.number&&v.correct!==null);
      assert.equal(z.firstCall.stroke,Math.min(...calls.map(v=>v.stroke)));
    }
    errors+=book.points.filter(p=>p.shots[0].fault).length;
    assert.equal(x.first.n,1);assert.equal(x.moved.n+x.stayed.n+1,x.serving.n);
    assert.equal(x.serving.n+x.receiving.n,x.rows.length);
    assert.equal(x.serving.won+x.receiving.won,book.score[0]);
  }
  assert(deuce>0&&errors>0&&doubled>0);
  const partial=readBook(sample(12,4));
  assert.equal(partial.complete,false);assert.equal(partial.allCalls,0);
});
test('手记校验 · 拒绝重记、虚假猜中、非法落区、错误发球权和终局状态',()=>{
  const b=sample(32);
  b.playerCalls=predictions(b);
  for(const change of [x=>x.score[0]++,x=>x.points[0].score[0]++,x=>x.points[2].server='player',
    x=>x.points[0].shots[0].zone=32,x=>x.points[0].shots[0].spinId='__proto__',x=>x.game='伪造',
    x=>x.playerCalls.push(x.playerCalls[0]),x=>x.playerCalls[0].correct='是',x=>x.complete=false]) {
      const copy=structuredClone(b);change(copy);assert.throws(()=>readBook(copy));
  }
});
