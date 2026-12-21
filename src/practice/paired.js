(() => {
  "use strict";
  function generator(a) {
    return () => {
      a=(a+0x6d2b79f5)|0;
      let t=Math.imul(a^(a>>>15),1|a);
      t=(t+Math.imul(t^(t>>>7),61|t))^t;
      return ((t^(t>>>14))>>>0)/4294967296;
    };
  }
  function seedFor(seed,index) {
    return (Math.imul(seed,0x9e3779b1)+Math.imul(index,0x85ebca77))|0;
  }
  function accum() {return {won:0,direct:0,net:0,out:0,replies:{},rally:0};}
  function count(acc,item) {
    if (item.won) acc.won++;
    if(item.direct)acc.direct++;
    if(item.fault)acc[item.fault]++;
    if(item.reply) acc.replies[item.reply]=(acc.replies[item.reply]||0)+1;
    acc.rally+=item.rally;
  }
  // Compare the exact same live player decision and hold the future policy fixed.
  // Every row is an independent reroll of a point. No synthetic games or rewards.
  function batch(shot,alt,{follow="center",seed=6173}={}) {
    const a=accum(),b=accum();
    let leftOnly=0,rightOnly=0,n=0;
    function take(k) {
      if(!Number.isSafeInteger(k)||k<0||k>50000) throw Error("无效模拟次数");
      for(let i=0;i<k;i++,n++) {
        const paired=seedFor(seed,n);
        const left=PingGame.tryPoint(shot,{random:generator(paired),follow});
        const right=PingGame.tryPoint(shot,{...alt,random:generator(paired),follow});
        count(a,left);count(b,right);
        if(left.won && !right.won) leftOnly++;
        if(right.won && !left.won) rightOnly++;
      }
    }
    function snapshot() {
      const d=n?(rightOnly-leftOnly)/n:0;
      const se=n>1?Math.sqrt(Math.max(0,(leftOnly+rightOnly-n*d*d)/(n*(n-1)))):null;
      const ci=leftOnly+rightOnly>=20 && se!==null ?
        [Math.max(-1,d-1.96*se),Math.min(1,d+1.96*se)] : null;
      return {n,seed,follow,a:{...a,replies:{...a.replies}},b:{...b,replies:{...b.replies}},leftOnly,rightOnly,d,ci};
    }
    return {take,snapshot};
  }

  globalThis.PingPaired = Object.freeze({batch,generator,seedFor});
})();
