(() => {
'use strict';
const {generator,seedFor}=PingPaired;
const check=(v,t)=>{if(!v)throw Error(t)};
function incoming({position=0,serveSeed=9,plan='attack'}={}){
 let stream=generator(14);
 const game=PingGame.create({storage:null,random:()=>stream()});
 const s=game.getState();
 check(game.configureOpponent({...game.cpuPreset('standard').settings,servePool:'weak-top',review:0,readMode:'pattern'}),'对手设置');
 function advance(){
  let n=0;
  do{
   if(s.phase==='player'){game.setTarget(5);game.act()}
   game.advance(100000);
   check(++n<1000,'过长');
  }while(!['between','over'].includes(s.phase));
 }
 for(let i=0;i<2;i++){
   stream=generator(seedFor(14,i));game.setTarget(i===0?1:3);
   check(game.setServeSpin('weak-top'),'发球');game.act();advance();
 }
 check(game.setPlan({receive:plan}),'改变接发意图');
 check(s.server==='cpu','发球权');check(game.setReceivePosition(position),'接发位');
 stream=generator(serveSeed);game.act();game.advance(100000);
 const decision=game.playerTurn(),shot=s.currentSequence[0];
 function hit(action,target,seed){
   if(s.phase!=='player'||s.decision?.number!==2||!game.chooseShot(action))return false;
   game.setTarget(target);stream=generator(seed);game.act();return s.stroke;
 }
 function finish(action,target,seed){
   const played=hit(action,target,seed);if(!played)return false;
   advance();return s.events.at(-1);
 }
 return {s,game,decision,shot,hit,finish};
}
function prepare(opts={}){
 const live=incoming(opts),copy=incoming(opts);
 check(live.decision?.context==='longTop','不是上旋长球');
 const {action:fallback,options}=live.decision;
 const target=opts.target??3;
 check(JSON.stringify(copy.decision)===JSON.stringify(live.decision),'复制局面');
 const reference=copy.hit(fallback,target,912563);
 check(reference&&JSON.stringify(PingGame.alternatives(reference))===JSON.stringify(options),'复制候选');
 const streamBase=opts.sample??20743;
 const stats=options.map(action=>({action,won:0,net:0,out:0,instant:0}));
 let count=0;
 function take(n){
  for(let i=0;i<n;i++,count++){
   const common=seedFor(streamBase,count);
   for(const row of stats){
    const r=PingGame.tryPoint(reference,{random:generator(common),action:row.action,target,follow:'center'});
    row.won+=+r.won;row.instant+=+r.direct;row.net+=+(r.fault==='net');row.out+=+(r.fault==='out');
   }
  }
 }
 function pick(){
  const base=stats.find(q=>q.action===fallback);
  const best=stats.reduce((p,q)=>q.won>p.won?q:p,base);
  const gap=count?(best.won-base.won)/count:0;
  const revised=count>=2048&&gap>=.02;
  return {fallback,action:revised?best.action:fallback,best:best.action,gap,revised,count};
 }
 function execute(seed){
  const o=pick();
  if(live.s.phase!=='player'||live.s.decision?.number!==2||!live.game.playerTurn().options.includes(o.action))return false;
  return live.finish(o.action,target,seed);
 }
 return {live,take,pick,execute,stats,options,target};
}
globalThis.PrepTest={incoming,prepare};
})();
