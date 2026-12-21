(() => {
"use strict";
const $=id=>document.getElementById(id);
const paths=['131313','111333'], names=['左右交替','先左后右'];
const scene={read:'pattern',zone:3,sample:7,guard:0,aim:3,tempo:'early'};
const f=x=>x.toFixed(3), pct=x=>(100*x).toFixed(2)+'%', labs=PingExchange.labels;
const sign=x=>Math.abs(x)<1e-7?'居中':'偏'+(x<0?'左':'右')+' '+(Math.abs(x)*100).toFixed(1)+'%';
const mem=a=>a.map(z=>z===1?'左':'右').join('');
const code=a=>a.map(z=>'<i class="'+(z===1?'l':'r')+'">'+(z===1?'左':'右')+'</i>').join('');
const shotText=a=>(a.side==='player'?'我':'电脑')+(a.number===1?(a.fault?'发球':'发'):PingExchange.shortLabels[a.action])+(a.fault?(a.fault==='out'?'出界':'触网'):'到 '+a.zone+' 区');
const flow=e=>'<div class="shots">'+e.shots.map(a=>'<span>'+shotText(a)+'</span>').join('')+'</div>';
const pairScore=e=>e.score.join(' ∶ ');
const bar=(name,value,isTop)=>'<div class="chartrow"><span>'+name+'</span><div class="track"><span class="'+(isTop?'top':'')+'" style="width:'+value*100+'%"></span></div><b>'+pct(value)+'</b></div>';
const pause=()=>new Promise(ok=>requestAnimationFrame(()=>ok()));
function requireTrue(v,why){if(!v)throw Error(why)}
let pair=[],revision=0,choice=null,proposalRev=0,battleSeed=6;
const racket='<svg class="racket" aria-hidden="true" viewBox="0 0 50 44" width="50"><g transform="rotate(-34 25 22)"><rect x="22" y="1" width="6" height="18" rx="1.7" fill="currentColor"/><ellipse cx="25" cy="27" rx="14" ry="15.5" fill="currentColor" stroke="#fff" stroke-width="1.4"/><path d="M19 15Q25 17 31 15" stroke="#fff" fill="none" stroke-width="1.3"/></g></svg>';
const grid=__GRID__, planGrid=__PLAN_GRID__;
const pickText=id=>$(id).querySelector('[aria-pressed="true"]').textContent;
const wins=(n,base=4096)=>pct(n/base);
const nameOf=raw=>raw.answer?labs[raw.answer.action]:raw.first.fault?'发球出界':'发球得分';
const item=(i,r)=>'<span><b>'+('AB'[i])+'　'+nameOf(r)+'</b>　'+(r.answer?'压力 '+f(r.measure.sentPressure):'无第二板')+' · '+(r.e.winner==='player'?'你得分':'电脑得分')+'</span>';
let before=null,beforePilot=null;
function announce(){
 const [a,b]=pair,prev=before;
 const idx=1+[7,1,8].indexOf(scene.sample);
 const bodies=pair.map(r=>[nameOf(r),r.measure.sentPressure,r.e.winner,r.old.x]);
 const same=prev&&JSON.stringify(prev.bodies)===JSON.stringify(bodies);
 const info=[pickText('read'),pickText('zone'),pickText('tempo'),'第 '+idx+' 组'].join('　·　');
 const label=$('historyHeading');
 label.textContent=!a.answer||!b.answer?'这记发球，电脑有机会接吗？':a.answer.action!==b.answer.action?'同一记上旋长球，电脑为什么一挡一拉？':'同一记上旋长球，为什么两场都'+nameOf(a)+'？';
 let note='';
 if(prev&&prev.tempo!==scene.tempo){
  const can=pair.find(r=>r.answer);
  note=same?(can?'预案已换。抢攻要求压力低于 '+f(can.lim)+'，这组来球没有越过门槛，稳打时也会挡回。':'预案已换。这一分没有进入接发阶段。'):'预案已换。稳打优先挡回，抢攻还需压力低于本板门槛。';
 }else if(prev&&prev.sample!==scene.sample)note='换了这一分的随机样本。下方的成对重打始终用同一批起点，便于比较。';
 else if(prev&&prev.zone!==scene.zone)note='目标由 '+prev.zone+' 区换到 '+scene.zone+' 区。看黄点、电脑用手和接发压力。';
 else if(scene.read==='pattern')note='两场都发了三左三右。看顺序时，A 向左、B 向右各偏台宽的 6%。';
 else if(scene.read==='frequency')note='只看次数，两场都是三左三右。电脑均居中，仍保留熟悉发球的加成。';
 else note='已关闭记忆。电脑均居中，不再获得熟悉发球的加成。';
 $('feedback').innerHTML='<div class="what">'+info+'</div><div class="quick">'+item(0,a)+item(1,b)+'</div><div class="why">'+note+'</div>';
 before={...scene,bodies};
 const saved=pair.map(r=>grid.find(x=>x.hist===r.hist&&x.mode===scene.read&&x.tempo===scene.tempo));
 $('replay').innerHTML='<div class="result-grid">'+saved.map((r,i)=>{
  const gap=r.right-r.left;
  return '<div><h3>'+('AB'[i])+'　'+names[i]+'</h3>'+bar('发左 1 区',r.left/4096,gap<0)+bar('发右 3 区',r.right/4096,gap>0)+'<b>'+(gap===0?'两边同分':(gap>0?'发右':'发左')+'多赢 '+Math.abs(gap)+' 分')+'</b></div>';
 }).join('')+'</div><p>这是当前记忆和战术下预先跑好的结果，每场各 4,096 对。每对都比较左、右两个目标，改变单次样本或当前目标不会改变这张表。点击上方按钮可用相同起点在本机核验。</p>';
}
function pilotSummary(row,done=false){
 const now=row.stats.find(x=>x.action===row.p.action), plan=row.stats.find(x=>x.action===row.p.fallback);
 const base=beforePilot;
 const press=choice.live.decision.pressure;
 const lift=row.stats.find(x=>x.action==='loop');
 const note=base&&base.aim!==scene.aim&&base.guard===scene.guard?
 '仅换回球落点。来球没变，压力仍为 '+f(press)+'。同样拉球，单分得分率由 '+wins(base.loop,2048)+' 变为 '+wins(lift.won,2048)+'。':
 base&&base.guard!==scene.guard?'换了起始站位。接发压力由 '+f(base.press)+' 变为 '+f(press)+'，越小越从容。':
 '先看得分率，再看是否值得换招。只换目标时，来球压力保持不变。';
 const cap=done?'本机已验证':'已载入预计算结果';
 $('pilotFeedback').innerHTML='<div class="what">我方'+pickText('guard')+'　·　回'+pickText('aim')+'　·　'+cap+'</div>'+
 '<div class="quick"><span>原预案　<b>'+labs[row.p.fallback]+' '+wins(plan.won,2048)+'</b></span><span>建议　<b>'+labs[row.p.action]+' '+wins(now.won,2048)+'</b></span></div><div class="why">'+note+'</div>';
}
function showPreview(){
 const row=planGrid.find(t=>t.position===scene.guard&&t.target===scene.aim);
 requireTrue(row&&row.p.count===2048,'缺少此局面');
 pilotSummary(row);
 $('estimates').innerHTML='<p>已载入每种 2,048 次的预计算值，正在本机复核。</p>'+row.stats.map(v=>bar(labs[v.action],v.won/row.p.count,v.action===row.p.best)).join('');
}
function verifyPilot(x,z){
 const row=planGrid.find(t=>t.position===scene.guard&&t.target===scene.aim);
 requireTrue(JSON.stringify(x.stats)===JSON.stringify(row.stats)&&z.action===row.p.action,'试打与预计算不符');
 pilotSummary(row,true);
}
function rememberPilot(){
 if(!choice)return;
 const row=planGrid.find(t=>t.position===choice.originGuard&&t.target===choice.target);
 if(row)beforePilot={aim:choice.target,guard:row.position,press:choice.live.decision.pressure,loop:row.stats.find(x=>x.action==='loop').won};
}
function fail(err){
 $('startup').hidden=false;
 $('startup').textContent='推演中断，结果未更新。请重新打开此文件。'+String(err?.message||err);
 $('startup').scrollIntoView({block:'center'});
}


function play(hist){
 const mode=scene.read==='frequency'?'frequency':'pattern';
 const t=TableLoop.start({key:20,mode,memory:scene.read==='off'?0:6,tempo:scene.tempo});
 requireTrue(t.prepare(hist),'未能重现 6 平');
 const {s}=t;
 const old={x:s.aiX,forecast:s.scouting.forecast,tempo:s.scouting.tempo,wing:s.scouting.wing};
 const e=t.step(scene.zone,scene.sample),first=e.shots[0],answer=e.shots[1],measure=first.metrics;
 const inherited=s.scouting;
 const abilities=s.profiles.cpu;
 const lim=answer?.hand ? .4+(abilities[answer.hand]+abilities.closeTable-150)/220+(answer.hand===old.wing?.07:-.05)+(old.tempo==='early'?.045:0):null;
 const accept=PingExchange.resolve({number:2,incoming:{short:measure.shortBall,spin:'topspin',pressure:measure.sentPressure,action:'serveTop',attacking:false},intent:'control'}).options;
 requireTrue(e.index===13 && (!answer||accept.includes(answer.action)) && s.server==='player','回球校验失败');
 return {hist,t,e,first,answer,measure,old,lim,accept,now:inherited};
}
function court(row){
 const shift=row.old.x;
 return '<div class="minitable" style="--p:'+shift*100+'%" role="img" aria-label="电脑起始站位在台宽的 '+(shift*100).toFixed(0)+'%，发球目标是 '+scene.zone+' 区">'+racket+'<div class="half">'+[1,2,3].map(z=>'<span>'+(scene.zone===z?'<i class="landing">'+z+'</i>':z)+'</span>').join('')+'</div></div>';
}
function renderRow(r,i){
 const {e,answer,measure,old,now,first}=r;
 const early=answer?(answer.hand==='forehand'?'正手':'反手')+labs[answer.action]:first.fault?'发球出界':'发球直接得分';
 const score=(e.winner==='player'?'我方得分':'电脑得分')+'　'+pairScore(e);
 const after=scene.read==='off'?'不保留历史':mem(now.playerServes);
 let clue='左右各占 50%';
 if(scene.read==='pattern')clue='前两次发右后，下一球都发'+(i?'右':'左');
 if(scene.read==='off')clue='不参考发球记录';
 const guard=sign(old.x-.5);
 const press=answer?'接发压力 '+f(measure.sentPressure):'没有第二板';
 return '<article class="scene '+(i?'alt':'')+'"><div class="line"><h3>'+String.fromCharCode(65+i)+'　'+names[i]+'</h3><div class="seq" aria-label="我方前六次有效发球">'+code([...r.hist].map(Number))+'</div></div>'+
 court(r)+'<div class="players"><strong>电脑'+guard+'</strong><span>'+clue+'</span></div>'+
 '<div class="action"><b>'+early+'</b><span>'+press+'</span></div>'+flow(e)+
 '<div class="bottom"><b>'+score+'</b><span>共 '+e.shots.length+' 板</span></div>'+
 '<div class="line small"><span>更新后　'+after+'</span><span>下次'+sign(now.offset)+'</span></div></article>';
}
function render(){
 revision++;
 $('replay').replaceChildren();$('reroll').disabled=false;$('reroll').textContent='两场各复算 4,096 对';$('rbar').hidden=true;
 pair=paths.map(play);announce();
 $('pair').innerHTML=pair.map(renderRow).join('');
 const [a,b]=pair;
 let msg=scene.read==='frequency'?'只看次数，两组都是三左三右。电脑都居中，接发方式和这一分的结果也相同。':scene.read==='off'?'关闭记忆后，两场都不偏站，也没有熟悉发球的加成。电脑仍能按来球选择动作。':
  a.first.fault||b.first.fault?'发球出界的那一场照常计分，六次有效发球的记录保持不变。':
  !a.answer||!b.answer?'出现发球直接得分时，这一分没有第二板。有效发球仍进入下一次预判。':
  scene.tempo==='rally'?'电脑仍然根据历史提前站位。改成稳打相持后，即使提前守对一侧，电脑也优先挡回这记上旋长球。':
  a.answer.action===b.answer.action?'预判让接发压力发生变化。两边的压力仍在同一条抢攻门槛之上，所以都选择挡回。':
  '接发压力低于 '+f(a.lim)+' 时，这名电脑会抢攻。A 的压力高，只挡回来。B 预判对了方向，有余地拉起。';
 if(a.answer&&b.answer&&a.answer.action!==b.answer.action&&a.e.winner===b.e.winner)msg+=' 这次两场得分方相同，接发选择不能决定整分输赢。';
 $('explain').textContent=msg;
 const reason=scene.read==='pattern'?'两组最后都是右。回看此前有后续记录的两次右发球，A 随后两次都发左，B 随后两次都发右。综合总次数后，各自偏向一侧的权重是 83.3%。这只是预判权重，不能当成得分率。':scene.read==='frequency'?'电脑只统计左、中、右各出现几次。两组都是三左三右，因此左右各占一半。':'本次没有保留发球历史。两边只依据当前的来球、球员能力和战术决定接发。';
 $('mechanism').innerHTML='<p><b>第二层先读历史。</b> '+reason+'</p>'+
 '<p><b>第一层计算接球难度。</b> 球拍标出发球前的站位，黄色数字是你瞄准的底线区。偏移按台宽计算。预判改变了起始站位，也按发球方向与旋转的熟悉程度减少接发压力。</p>'+
 (a.answer&&b.answer?'<p>这次 A、B 横向追球距离分别相当于台宽的 '+pct(a.measure.stretch)+'、'+pct(b.measure.stretch)+'。规则允许'+a.accept.map(x=>labs[x]).join('、')+'，不允许搓球。'+(scene.tempo==='early'?'当前抢攻门槛为 '+f(a.lim)+'，会随正反手和球员能力改变。':'在稳打相持预案下，电脑接这类发球时优先挡回。')+'压力值是游戏内部指标，越低越从容。</p>':'')+
 '<p><b>第一层再把真实结果交回第二层。</b> 每分结束时，若记忆开启且已满 6 次，新的有效发球挤掉最早的一条。电脑下次接发时使用更新后的判断。前六次发球都在两场比赛中按固定顺序实际跑过，后续回球均按预案打 5 区。</p>'+
 '<p>切到“只看次数”可隔离顺序的作用。切到“关闭记忆”还会关掉熟悉程度加成。随机样本是选出的教学案例，不用于估计胜率。</p>';
}
async function reroll(){
 const id=++revision;
 const btn=$('reroll'),barEl=$('rbar'),n=4096;
 btn.disabled=true;barEl.hidden=false;barEl.firstElementChild.style.width='0%';$('replay').replaceChildren();
 const data=pair.map(r=>{
  const seed=6173+71*r.e.index+r.first.number;
  return {r,trial:PingPaired.batch(r.first,{target:4-scene.zone,spinId:r.first.spinId},{seed,follow:'center'}),before:JSON.stringify(r.t.s)};
 });
 for(let i=0;i<n;i+=128){
  await pause();if(id!==revision)return;
  for(const c of data)c.trial.take(128);
  barEl.firstElementChild.style.width=((i+128)/n*100)+'%';
  btn.textContent='每场已试 '+(i+128).toLocaleString('en-US')+' 对';
 }
 if(id!==revision)return;
 const html=data.map(({r,trial,before},i)=>{
   requireTrue(before===JSON.stringify(r.t.s),'重打影响了主局');
   const a=trial.snapshot(),L=scene.zone===1?a.a:a.b,R=scene.zone===3?a.a:a.b;
   const ref=grid.find(v=>v.hist===r.hist&&v.mode===scene.read&&v.tempo===scene.tempo);requireTrue(ref.left===L.won&&ref.right===R.won,'复算与预计算不符'); const point=(R.won-L.won)*100/n;
   const direction=point>0?'发右':point<0?'发左':'两边';
   const diff=point===0?'相同':direction+'多赢 '+Math.abs(R.won-L.won)+' 分，约高 '+Math.abs(point).toFixed(2)+' 个百分点';
   return '<div><h3>'+String.fromCharCode(65+i)+'　'+names[i]+'</h3>'+bar('发左 1 区',L.won/n,point<0)+bar('发右 3 区',R.won/n,point>0)+'<b>'+diff+'</b><div class="more">左 '+L.won.toLocaleString('en-US')+' 分，右 '+R.won.toLocaleString('en-US')+' 分 · 主局仍为 '+pairScore(r.e)+'</div></div>';
 }).join('');
 $('replay').innerHTML='<div class="result-grid">'+html+'</div><p>每场 4,096 对，每对两次。已检查两场主局的比分、发球记录和比赛状态均未改变。结果只适用于当前设置。相同条件会复用随机起点。</p>';
 barEl.hidden=true;btn.textContent='再次复算 4,096 对 / 场';btn.disabled=false;
}
function fresh(auto=true){
 rememberPilot();
 ++proposalRev;battleSeed=6;
 choice=PrepTest.prepare({position:scene.guard,serveSeed:9,target:scene.aim});
 choice.originGuard=scene.guard;const {live,options}=choice;
 requireTrue(!live.game.chooseShot('push')&&!live.game.chooseShot('finish'),'限制动作失效');
 $('legals').innerHTML='<p>来球是你的 9 区底线弱上旋。将回 '+scene.aim+' 区，接发压力为 '+f(live.decision.pressure)+'，当前预案是'+labs[live.decision.action]+'。</p><div class="tags">'+options.map(a=>'<span class="chip">'+labs[a]+'</span>').join('')+'<span class="chip bad">搓球不可用</span><span class="chip bad">冲杀不可用</span></div>';
 for(const n of ['estimates','suggest','played'])$(n).replaceChildren();
 $('evaluate').disabled=false;$('evaluate').textContent='每种试打 2,048 次';$('tbar').hidden=true;
 $('playone').disabled=true;$('playone').textContent='执行这一分';
 showPreview();if(auto)rank().catch(fail);
}
async function rank(){
 const id=++proposalRev,x=choice,stamp=JSON.stringify(x.live.s),p=$('tbar'),btn=$('evaluate');
 btn.disabled=true;p.hidden=false;p.firstElementChild.style.width='0%';
 for(let i=0;i<2048;i+=128){
   await pause();if(id!==proposalRev)return;
   x.take(128);p.firstElementChild.style.width=(i+128)/2048*100+'%';
   btn.textContent='每种已试 '+(i+128).toLocaleString('en-US')+' 次';
 }
 requireTrue(JSON.stringify(x.live.s)===stamp,'试打改变了主局');
 p.hidden=true;btn.textContent='已完成 6,144 次';
 const z=x.pick(); verifyPilot(x,z); btn.disabled=false;btn.textContent='再次复算 6,144 次';
 $('estimates').innerHTML='<table><thead><tr><th>动作</th><th>赢分次数</th><th>单分得分率</th><th>本板失误率</th></tr></thead><tbody>'+x.stats.map(v=>'<tr class="'+(v.action===z.best?'best':'')+'"><td>'+labs[v.action]+'</td><td>'+v.won.toLocaleString('en-US')+'</td><td>'+pct(v.won/z.count)+'</td><td>'+pct((v.net+v.out)/z.count)+'</td></tr>').join('')+'</tbody></table><p>浅绿行的模拟得分率最高。本板失误包括触网和出界。试打结束时，主局仍在等待第二板。</p>';
 const [defend,,attack]=x.stats;
 const direct=(row)=>'直接拿下 '+row.instant+' 分，后续回合又赢 '+(row.won-row.instant)+' 分';
 $('estimates').insertAdjacentHTML('beforeend','<details><summary>如果只看这一板直接得分呢？</summary><div class="details"><p>挡回'+direct(defend)+'。拉球'+direct(attack)+'。两部分相加，才是各自最终赢下的分数。</p><p>挡回触网或出界 '+(defend.net+defend.out)+' 次，拉球 '+(attack.net+attack.out)+' 次。</p></div></details>');
 $('suggest').innerHTML='<div class="advice"><b>'+(z.revised?'改用':'保留')+labs[z.action]+'。</b> '+(z.best===z.fallback?'原预案的模拟得分率已经最高。':labs[z.best]+'比原预案高 '+(100*z.gap).toFixed(2)+' 个百分点，'+(z.revised?'达到了':'还没达到')+'换招门槛。')+'</div>';
 const check=__CHECKS__.find(o=>o.position===scene.guard&&o.target===scene.aim);
 const again=check.newRule, consistent=again.action===z.action;
 const gains=(again.gap*100).toFixed(2);
 $('suggest').insertAdjacentHTML('beforeend','<details><summary>换一批随机数，换招的决定还一样吗？</summary><div class="details"><p>我用另一批随机数预先复核了这个局面，每个动作各试 16,384 次。'+labs[again.best]+'的得分率最高，比原预案高 '+gains+' 个百分点。按相同的门槛，程序会选'+labs[again.action]+'。'+(consistent?'两批的执行选择一致。':'两批选择不同，说明这次比较靠近门槛。')+'这批结果只用于复核，不参与当前出手。</p></div></details>');
 $('playone').disabled=false;
}
function playOne(){
 const seed=battleSeed++;const at=seed===6?choice.live:PrepTest.incoming({position:scene.guard,serveSeed:9});
 const z=choice.pick();
 requireTrue(at.s.phase==='player'&&at.game.playerTurn().options.includes(z.action),'击球状态已改变');
 const e=seed===6?choice.execute(seed):at.finish(z.action,scene.aim,seed);
 requireTrue(e?.index===3&&e.shots[1].action===z.action&&at.s.events.length===3,'未能按提议出手');
 $('played').innerHTML='<div class="event"><h3>样本 '+(seed-5)+'　'+(e.winner==='player'?'我方得分':'电脑得分')+'　'+pairScore(e)+'</h3>'+flow(e)+'<p>主局只增加一分。再次点击会回到同一个 1 平局面，用另一组随机数实打。模拟得分率较高也可能输掉这一分。</p></div>';
 $('playone').textContent='换一组随机数再打';
}
function show(tab){
 if(tab==='pilot'&&!choice)fresh();
 for(const id of ['example','pilot'])$(id).hidden=id!==tab;
 for(const b of document.querySelectorAll('[data-page]'))b.setAttribute('aria-pressed',String(b.dataset.page===tab));
}
function setup(){
 for(const b of document.querySelectorAll('[data-page],[data-goto]'))b.addEventListener('click',()=>{show(b.dataset.page||b.dataset.goto);if(b.dataset.goto){document.querySelector('[data-page="'+b.dataset.goto+'"]').focus();window.scrollTo(0,0)}});
 for(const id of ['read','zone','tempo','guard','aim']){
  const area=$(id);for(const b of area.querySelectorAll('button'))b.addEventListener('click',()=>{
   if(b.getAttribute('aria-pressed')==='true'){const idText=['guard','aim'].includes(id)?'pilotFeedback':'feedback'; $(idText).querySelector('.why').textContent='当前已选“'+b.textContent+'”。请选择另一项，或用下方按钮复算同一局面。';return;}
   for(const p of area.children)p.setAttribute('aria-pressed',String(p===b));
   scene[id]=id==='read'||id==='tempo'?b.dataset.v:Number(b.dataset.v);
   if(id==='read'||id==='zone'||id==='tempo')render();else fresh();
  });
 }
 $('sample').addEventListener('change',()=>{scene.sample=Number($('sample').value);render()});
 $('reroll').addEventListener('click',()=>reroll().catch(fail));
 $('evaluate').addEventListener('click',()=>fresh());
 $('playone').addEventListener('click',playOne);
 render();$('startup').hidden=true;
}
window.addEventListener('error',e=>fail(e.error));setup();
})();
