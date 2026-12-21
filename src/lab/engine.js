(() => {
'use strict';
const {generator,seedFor}=PingPaired;
function insist(v,why){if(!v)throw Error(why)}
function start({key,mode='pattern',review=0,memory=6,tempo='auto',side='weak-top',follow=5}){
  let stream=generator(key);
  const game=PingGame.create({storage:null,random:()=>stream()});
  const s=game.getState();
  insist(game.configureOpponent({...game.cpuPreset('standard').settings,readMode:mode,review,memory,start:tempo}),"对手设置");
  function step(zone,seed,spin=side){
    insist(s.phase==='ready'||s.phase==='between','尚未到分间');
    stream=generator(seed);
    const isMine=s.server==='player';
    if(isMine){insist(game.setServeSpin(spin),'发球设置');game.setTarget(zone)}
    else game.setTarget(follow);
    game.act();
    let guard=0;
    while(!['between','over'].includes(s.phase)){
      insist(++guard<=1000,'回合超时');
      if(s.phase==='player'){ game.setTarget(follow);game.act() }
      else game.advance(100000);
    }
    return s.events.at(-1);
  }
  function prepare(hist){
    let serve=0;
    for(let i=0;i<12;i++){
      if(s.phase==='over') return false;
      const ev=step(s.server==='player'?Number(hist[serve++]):null,seedFor(key,i));
      if(ev.server==='player'&&!ev.shots[0].zone)return false;
    }
    return s.playerScore===6&&s.cpuScore===6&&s.server==='player'&&s.phase==='between';
  }
  return {game,s,step,prepare};
}
globalThis.TableLoop={start};
})();
