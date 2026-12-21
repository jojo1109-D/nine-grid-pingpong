// Read one local export at a time. No user-provided HTML, URLs or scripts.
(function(root){
'use strict';
const sides=['player','cpu'],lanes=['左','中','右'];
const lane=z=>lanes[(z-1)%3],grid=z=>Number.isInteger(z)&&z>=1&&z<=9;
const okay=(test,message)=>{if(!test)throw new Error(message);};
const checkedScore=(v,score)=>Array.isArray(v)&&v.length===2&&score.every((k,i)=>v[i]===k);
const ended=([p,c])=>Math.max(p,c)>=11 && Math.abs(p-c)>=2;
const count=()=>({won:0,n:0});
const add=(item,won)=>{item.n++;if(won)item.won++;};
const serveTypes={none:'不转'};
for(const [power,a] of [['weak','弱'],['strong','强']]){
  for(const [rot,b] of [['back','下旋'],['top','上旋'],['side','旋']]){
    for(const [side,c] of [['',''],['-left','左侧'],['-right','右侧']]){
      if(!side&&rot==='side')continue;
      serveTypes[power+'-'+rot+side]=a+c+b;
    }
  }
}
function readBook(b){
  okay(b&&b.game==='九格球台'&&b.copy==='算球练习'&&b.unit==='point'&&b.release==='v003',
    '请使用本次《算球练习》在「逐分复盘」导出的 JSON 手记。');
  okay(Array.isArray(b.points)&&b.points.length&&Array.isArray(b.playerCalls),'手记缺少完整分或预判记录。');
  const result={score:[0,0],complete:false,allCalls:0,valid:0,hits:0,excluded:0,
    predicted:[count(),count()],moved:count(),stayed:count(),first:count(),
    receiving:count(),serving:count(),rows:[],shots:0,manual:0,spins:new Map()};
  const ref=new Map();
  let prev=null;
  for(const [i,p] of b.points.entries()){
    const where=`第 ${i+1} 分`;
    const server=sides[(i<20?Math.floor(i/2):i-20)%2];
    okay(p&&!ended(result.score)&&p.index===i+1&&sides.includes(p.winner)&&p.server===server,where+'的顺序、发球方或胜方有误。');
    const won=p.winner==='player';
    result.score[won?0:1]++;
    okay(checkedScore(p.score,result.score),where+'记分不连续。');
    okay(Array.isArray(p.shots)&&p.shots.length,where+'缺少逐板记录。');
    const first=p.shots[0];
    okay(first&&Object.hasOwn(serveTypes,first.spinId),where+'缺少合法的发球旋转。');
    const row={number:i+1,won,score:result.score.join(' ∶ '),mine:server==='player',spin:serveTypes[first.spinId],
      target:first.target,change:'接发',length:p.shots.length,firstCall:null,calls:0};
    for(const [j,x] of p.shots.entries()){
      const side=j%2?sides[1-sides.indexOf(server)]:server;
      okay(x&&x.number===j+1&&x.side===side&&grid(x.target),where+'的击球顺序或目标有误。');
      okay(x.fault===null?grid(x.zone):(['net','out'].includes(x.fault)&&x.zone===null&&j===p.shots.length-1),
        where+'的落区与失误记录矛盾。');
      if(j===p.shots.length-1)okay(p.winner===(x.fault?sides[1-sides.indexOf(side)]:side),where+'的末板与得分不符。');
      if(side==='player'){
        result.shots++;if(x.manual)result.manual++;
        const next=p.shots[j+1];
        ref.set([i+1,j+1].join('/'),{actual:next&&grid(next.zone)?lane(next.zone):null,row});
      }
    }
    if(row.mine){
      const dir=lane(first.target);
      row.change=prev===null?'首发':prev===dir?'同列':'换列';
      add(prev===null?result.first:prev===dir?result.stayed:result.moved,won);
      prev=dir;
      add(result.serving,won);
      if(!result.spins.has(row.spin))result.spins.set(row.spin,count());
      add(result.spins.get(row.spin),won);
    }else add(result.receiving,won);
    result.rows.push(row);
  }
  okay(checkedScore(b.score,result.score)&&ended(result.score)===b.complete,'最终比分或完赛状态不符。');
  result.complete=b.complete;
  for(const x of b.playerCalls){
    okay(x&&Number.isInteger(x.point)&&Number.isInteger(x.stroke)&&lanes.includes(x.called),'缺少有效的预判方向。');
    const key=x.point+'/'+x.stroke, link=ref.get(key);
    okay(link,'预判重复或指向了不存在的击球。');
    ref.delete(key);
    const {actual,row}=link;
    const correct=actual===null?null:x.called===actual;
    okay(x.actual===actual&&x.correct===correct&&x.pointWon===row.won,'预判与下一板的真实落区或该分胜负不符。');
    result.allCalls++;
    row.calls++;
    if(correct===null){result.excluded++;continue;}
    result.valid++;result.hits+=Number(correct);
    if(row.firstCall===null||x.stroke<row.firstCall.stroke)row.firstCall={called:x.called,actual,correct,stroke:x.stroke};
  }
  for(const r of result.rows)if(r.firstCall)add(result.predicted[r.firstCall.correct?1:0],r.won);
  return result;
}
if(typeof module!=='undefined'&&module.exports)module.exports={readBook};
else root.LabBook={readBook};
})(globalThis);
