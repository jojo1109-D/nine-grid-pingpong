(() => {
  "use strict";
  const id=name=>document.getElementById(name);
  const el=(parent,tag,cls,text)=>{
    const e=document.createElement(tag);
    if (cls) e.className=cls;
    if (text!==undefined) e.textContent=text;
    parent.append(e);
    return e;
  };
  const lane=z=>(z-1)%3;
  const lanes=["左","中","右"];
  const stances=["偏左","居中","偏右"];
  const pct=(x,d=1)=>(100*x).toFixed(d)+"%";
  const pp=x=>(x>0?"+":"")+(x*100).toFixed(1);
  const label=shot=>shot.spinId?"发"+PingSpin.get(shot.spinId).label:PingExchange.labels[shot.action];
  const result=shot=>shot.fault==="out"?"出界":shot.fault==="net"?"触网":shot.zone+" 区";
  const displayPick=shot=>label(shot)+" → "+shot.target+" 区";
  const pressure=v=>v<.32?"从容":v<.53?"有压力":"被动";
  // Human predictions are optional observations. They live in the view layer
  // and are never passed into the opponent, the physics or the score keeper.
  const calls=new WeakMap();
  const key=(point,number)=>point+"/"+number;
  function guess(state) {
    const p=state.events.length+1, n=(state.phase==="player" ? state.rally : 0)+1;
    return calls.get(state)?.get(key(p,n)) ?? null;
  }
  function predict(state,value) {
    const p=state.events.length+1, n=(state.phase==="player" ? state.rally : 0)+1;
    if(!calls.has(state))calls.set(state,new Map());
    if(value===null)calls.get(state).delete(key(p,n));
    else if([0,1,2].includes(value))calls.get(state).set(key(p,n),value);
  }
  function outcomes(state) {
    const list=[],book=calls.get(state);
    if(!book)return list;
    for(const point of state.events)for(const shot of point.shots) {
      const called=book.get(key(point.index,shot.number));
      if(called===undefined || shot.side!=="player")continue;
      const returned=point.shots[shot.number];
      const actual=returned?.side==="cpu" && returned.zone ? lane(returned.zone) : null;
      list.push({point:point.index,stroke:shot.number,called:lanes[called],
        actual:actual===null?null:lanes[actual],correct:actual===null?null:actual===called,
        pointWon:point.winner==="player"});
    }
    return list;
  }
  const bookAvailable=state=>state.events.flatMap(p=>p.shots.filter(x=>x.side==="player").map(shot=>({p,shot})));

  function exportBook(state) {
    const baseline=state.events.map(p=>({index:p.index,score:p.score,winner:p.winner,server:p.server,
      guard:p.guard,readBeforeServe:p.forecast,priorLandings:p.memory,opponentTempo:p.tempo,
      opponentWing:p.wing,plan:p.plan,overrideSpin:p.pinnedSpin,reason:p.reason,shots:p.shots}));
    return {game:"九格球台",release:"v003",copy:"算球练习",unit:"point",complete:state.phase==="over",
      score:[state.playerScore,state.cpuScore],competitors:state.competitors,ratings:state.profiles,
      opponent:state.matchSettings,points:baseline,playerCalls:outcomes(state)};
  }

  function mount(game) {
    const dialog=id("notebook"),root=id("book-page"),trigger=id("open-book");
    const clue=id("court-clue"),last=id("last-clue");
    const call=id("call-return"),popup=id("prediction");
    function reflectCall(state) {
      const turn=game.playerTurn(), value=guess(state);
      call.hidden=!turn;
      call.disabled=state.paused;
      call.textContent=value===null?"猜回球":"我猜"+lanes[value];
    }
    call.addEventListener("click",()=>{
      const state=game.getState(),turn=game.playerTurn();
      if(!turn||state.paused)return;
      id("call-detail").textContent="你准备"+turn.label+"到 "+state.target+" 区。按你的视角猜对方下一板落点。选好后照常击球。";
      for(const btn of popup.querySelectorAll("[data-call]"))btn.setAttribute("aria-pressed",String(guess(state)===Number(btn.dataset.call)));
      popup.showModal();
    });
    function pickCall(v){
      const state=game.getState();
      if(game.playerTurn()&&!state.paused)predict(state,v);
      reflectCall(state);popup.close();
    }
    popup.querySelectorAll("[data-call]").forEach(btn=>btn.addEventListener("click",()=>pickCall(Number(btn.dataset.call))));
    id("call-clear").addEventListener("click",()=>pickCall(null));
    id("call-close").addEventListener("click",()=>popup.close());
    const nav=[...dialog.querySelectorAll("[data-page]")];
    let current="read",backToPlay=false,run=0;
    let sample=[7,9,7,9,7,9], selected=null, answered=null;
    function show(page) {
      ++run;
      current=page;
      for(const b of nav) b.setAttribute("aria-pressed",String(b.dataset.page===page));
      root.replaceChildren();
      if(page==="read") read();
      else if(page==="review") review();
      else experiment();
      root.scrollTop=0;
      dialog.scrollTop=0;
    }
    trigger.addEventListener("click",()=>{
      const state=game.getState();
      backToPlay=!state.paused && state.phase==="cpu";
      if(backToPlay)game.setPaused(true);
      selected=null;
      show(state.events.length?"review":"read");
      dialog.showModal();
      dialog.scrollTop=0;
    });
    nav.forEach(b=>b.addEventListener("click",()=>show(b.dataset.page)));
    id("book-close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>{
      ++run;
      if(backToPlay)game.setPaused(false);
      backToPlay=false;
      trigger.focus({preventScroll:true});
    });

    function read() {
      const s=game.getState();
      const recent=s.events.filter(p=>p.server==="player" && p.shots[0].zone).slice(-6).map(p=>p.shots[0].zone);
      root.innerHTML=`<h3>下一球，它防哪边？</h3>
        <p class="explain">试试同样三左三右，顺序一变，电脑还会站在原处吗？下面从早到晚排列。点一个球可以换方向。</p>
        <div class="book-presets">
          <button data-preset="alternate">左右交替</button><button data-preset="block">先左后右</button>
          <button data-preset="switch">连发后变线</button><button data-preset="recent">用我最近的发球</button>
        </div>
        <div id="quiz-history"></div>
        <p class="question">开启「也看顺序」的电脑会怎样准备？</p>
        <div class="guess-row"><button data-guess="-1">偏左</button><button data-guess="0">居中</button><button data-guess="1">偏右</button></div>
        <div id="guess-feedback" aria-live="polite"></div>
        <div class="read-compare"></div>
        <p class="fineprint">图里是电脑给左、中、右三条线路的预判权重。偏站由左右权重差决定，前两次有效发球结束前不会偏站。这些数不代表得分概率。</p>
        <div class="book-foot"><span id="book-setting"></span><button id="use-pattern">本局用顺序预判</button></div>`;
      const line=id("quiz-history"),cards=root.querySelector(".read-compare");
      const feedback=id("guess-feedback");
      const tips=root.querySelector('[data-preset="recent"]');
      tips.disabled=!recent.length;
      if(!recent.length)tips.title="完成一次有效发球即可使用";
      const pattern=id("use-pattern");
      pattern.disabled=!s.builder.editable || (s.cpuSettings.readMode==="pattern" && s.cpuSettings.memory>=4);
      pattern.textContent=!s.builder.editable?"开局前可调整":pattern.disabled?"已开启顺序预判":s.phase==="over"?"下局开启顺序预判":"开启顺序预判";
      function showSettings(){
        const c=game.getState().cpuSettings;
        id("book-setting").textContent=(s.phase==="over"?"下局":"对手")+" · "+
          (c.memory?((c.readMode==="pattern"?"也看顺序":"看分布")+" / 记 "+c.memory+" 次"):"发球记忆关闭");
      }
      pattern.addEventListener("click",()=>{
        const c=game.getState().cpuSettings;
        if(game.configureOpponent({...c,readMode:"pattern",memory:c.memory>=4?c.memory:6})){
          showSettings();pattern.disabled=true;pattern.textContent="已开启顺序预判";
        }
      });
      showSettings();
      function refresh(){
        line.replaceChildren();
        sample.forEach((zone,i)=>{
          const b=el(line,"button","hist-button");
          b.dataset.lane=String(lane(zone));
          b.setAttribute("aria-label",`第 ${i+1} 次发球，${lanes[lane(zone)]}，点击切换`);
          el(b,"small",null,String(i+1).padStart(2,"0"));el(b,"b",null,lanes[lane(zone)]);
          b.addEventListener("click",()=>{sample[i]=7+(lane(zone)+1)%3;answered=null;refresh();line.children[i].focus({preventScroll:true});});
        });
        const basic=PingOpponent.forecast(sample,"frequency");
        const richer=PingOpponent.forecast(sample,"pattern");
        const correct=Math.sign(richer.shift);
        cards.replaceChildren();
        for (const b of root.querySelectorAll("[data-guess]")) b.setAttribute("aria-pressed",String(answered===Number(b.dataset.guess)));
        if (answered===null) {
          feedback.className="muted-message";
          feedback.textContent="选一个站位，看看两种电脑为何会有不同判断。";
          return;
        }
        feedback.className="guess-message";
        const conclusion=correct===0?"它会居中，选边时请再看对方哪一面更弱。":"它会"+stances[correct+1]+"。你可以顺势多发一球，也可以趁它偏站突然变线。";
        feedback.textContent=(correct===answered?"猜中了。":"这一球有点反直觉。")+conclusion;
        for(const [title,f] of [["只看分布",basic],["也看顺序",richer]]){
          const card=el(cards,"section","forecast");
          const top=el(card,"div","forecast-title");
          el(top,"strong",null,title);
          el(top,"b",null,stances[Math.sign(f.shift)+1]);
          for(const [i,p] of f.probability.entries()){
            const row=el(card,"div","barline");
            el(row,"span",null,lanes[i]);const track=el(row,"i");el(track,"b").style.width=pct(p,3);
            el(row,"span",null,pct(p));
          }
          const detail=f.conditional?
            `上次发${lanes[f.last]}。此前 ${f.precedents} 次发${lanes[f.last]}后，下一次依次统计为左 ${f.next[0]}、中 ${f.next[1]}、右 ${f.next[2]}。再加一份整体分布，减少小样本误判。`:
            (f.mode==="pattern"?"类似的后续记录不足两次，暂看分布。":"")+`累计左 ${f.lanes[0]}、中 ${f.lanes[1]}、右 ${f.lanes[2]}。`;
          el(card,"p","fineprint",detail);
        }
      }
      for(const btn of root.querySelectorAll("[data-guess]")) btn.addEventListener("click",()=>{answered=Number(btn.dataset.guess);refresh();});
      for(const btn of root.querySelectorAll("[data-preset]")) btn.addEventListener("click",()=>{
        sample={alternate:[7,9,7,9,7,9],block:[7,7,7,9,9,9],switch:[7,7,7,7,7,9],recent}[btn.dataset.preset].slice();
        answered=null;refresh();
      });
      refresh();
    }

    function review() {
      const s=game.getState(),points=s.events,serves=points.filter(p=>p.server==="player");
      const predictions=outcomes(s),eligible=predictions.filter(v=>v.correct!==null),right=eligible.filter(v=>v.correct);
      const wins=serves.filter(p=>p.winner==="player");
      const stats=el(root,"div","book-stats");
      for(const [name,value] of [["本局比分",s.playerScore+" ∶ "+s.cpuScore],["我的发球分",wins.length+" / "+serves.length],
        ["发球直接得分",wins.filter(p=>p.shots.length===1).length+" 分"]]){
        const box=el(stats,"div");el(box,"small",null,name);el(box,"strong",null,value);
      }
      if (predictions.length) {
        const summary=el(root,"div","guess-summary");
        el(summary,"strong",null,"回球方向猜中 "+right.length+" / "+eligible.length+" 板");
        const hits=new Set(right.map(entry=>entry.point));
        const losses=new Set(right.filter(e=>!e.pointWon).map(entry=>entry.point));
        el(summary,"span",null,"无有效回球 "+(predictions.length-eligible.length)+" 板，不计入分母。");
        if(hits.size)el(summary,"span",null,"猜中过的 "+hits.size+" 分中，仍有 "+losses.size+" 分没拿下。");
      }
      const top=el(root,"div","book-foot");
      el(top,"span",null,"只统计已经结束的分。重开前可导出本局。");
      const download=el(top,"button",null,"导出 JSON");
      download.id="export-book";download.disabled=!points.length;
      download.addEventListener("click",()=>{
        const data=exportBook(s);
        const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
        a.href=url;a.download="九格球台-本局手记-"+s.playerScore+"比"+s.cpuScore+".json";
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      });
      if(!points.length) {el(root,"p","muted-message","先打一分。这里会记下发球前的预判、每一板选择和最后的得失分。");return;}
      const explanation=el(root,"p","fineprint","从最近一分往前看。展开后，点你打过的一板，试试换招或换落点。");
      explanation.id="review-note";
      for(const p of points.slice().reverse()){
        const won=p.winner==="player",first=p.shots[0];
        const item=el(root,"details","book-point");
        item.open=p.index===points.length;
        const summary=el(item,"summary");
        el(summary,"strong",won?"gain":"loss",(won?"得":"失")+" · "+p.score.join("∶"));
        el(summary,"span",null,`第 ${p.index} 分　${p.server==="player"?"我":"电脑"}${label(first)}`);
        el(summary,"small",null,p.shots.length+" 板");
        const content=el(item,"div","point-body");
        if(p.forecast){
          const f=p.forecast;
          const hist=p.memory.length?p.memory.map(z=>lanes[lane(z)]).join(" "):"无";
          const mode=!s.matchSettings.memory?"关闭记忆":f.conditional?"看先后顺序":"看分布";
          el(content,"p","point-meta",`发球前　${mode} · 已记 ${hist} · 电脑${stances[p.guard+1]}`);
        } else el(content,"p","point-meta","接发前　你的站位"+stances[p.guard+1]);
        for(const shot of p.shots){
          const row=el(content,"div","review-row");
          const mine=shot.side==="player";
          el(row,"span",null,shot.number+"　"+(mine?"你":"电脑"));
          const body=el(row,"div");
          el(body,"strong",null,label(shot)+" · "+result(shot));
          const note=shot.number===1?(shot.fault?"未上台":shot.metrics.shortBall?"预计二跳留台":"预计二跳出台"):
            (pressure(shot.metrics.pressure)+(shot.metrics.restricted>.55?" · 受挤":""));
          const method=mine?(shot.manual?"临时改招":shot.usedFallback?"专项应对":"按预案"):"";
          el(body,"small",null,[method,note,shot.fault?"目标 "+shot.target+" 区":""].filter(Boolean).join(" · "));
          const called=predictions.find(v=>v.point===p.index && v.stroke===shot.number);
          if(called)el(body,"small","guess-result","猜"+called.called+" · "+(called.correct===null?
            "无有效回球，不计":("回到"+called.actual+"侧"+(called.correct?"，猜中":"，未中"))).replace("中侧","中路"));
          if(mine){
            const b=el(row,"button","branch-link","换个选择");
            b.setAttribute("aria-label",`第 ${p.index} 分第 ${shot.number} 板换个选择`);
            b.addEventListener("click",()=>{selected=shot;show("try");});
          }
        }
        el(content,"p","point-end",p.reason);
      }
    }

    function experiment() {
      const candidates=bookAvailable(game.getState()).reverse();
      if(!candidates.length) {
        el(root,"h3",null,"如果刚才那一板换个落点呢？");
        el(root,"p","muted-message","先完成一分。这里能回到你击球前的局面，比较不同选择。试打不改比分、对手记忆或成长点。");
        return;
      }
      let index=candidates.findIndex(c=>c.shot===selected);
      if(index<0) index=0;
      function makeSelect(parent,name,key,pairs,val) {
        const field=el(parent,"label","book-field",name);const select=el(field,"select");
        select.id=key;
        for(const [k,v] of pairs)select.add(new Option(v,k));
        select.value=String(val);
        return select;
      }
      const choose=makeSelect(root,"选择打过的一板","branch-point",candidates.map(({p,shot},i)=>
        [i,`第 ${p.index} 分 · 第 ${shot.number} 板 · ${displayPick(shot)}`]),index);
      choose.addEventListener("change",()=>{selected=candidates[Number(choose.value)].shot;show("try");});
      const {p,shot}=candidates[index];
      const explain=el(root,"p","muted-message");
      const scene=shot.number===1 ? "电脑"+stances[p.guard+1] : "接球"+pressure(shot.metrics.pressure)+(shot.metrics.restricted>.55?"且受挤":"");
      explain.textContent=`当时${scene}。你选择${displayPick(shot)}，实战这一分${p.winner==="player"?"得分":"失分"}。下面只重算这一分，不改比分。`;
      const layout=el(root,"div","branch-layout");
      const grid=el(layout,"div","branch-grid");
      grid.setAttribute("role","group");grid.setAttribute("aria-label","改打哪个落点");
      let zone=shot.target<=3?shot.target+3:shot.target-3;
      const controls=el(layout,"div","branch-controls");
      const serve=shot.number===1;
      const names=serve?Object.values(PingSpin.catalogue).map(x=>[x.id,"发"+x.label]):
        PingGame.alternatives(shot).map(x=>[x,PingExchange.labels[x]]);
      const alternative=makeSelect(controls,"改用打法","branch-action",names,serve?shot.spinId:shot.action);
      const future=makeSelect(controls,"双方方案中，我后续都打","branch-follow",
        [["center","固定 5 区"],["vacant","底线空当 1 / 3"],["midWide","中段空当 4 / 6"]],"center");
      const samples=makeSelect(controls,"模拟次数","branch-samples",[[256,"256 对"],[1024,"1,024 对"],[4096,"4,096 对"]],1024);
      const start=el(root,"button","run-branch");
      start.id="branch-start";
      const out=el(root,"div","branch-result");out.setAttribute("role","status");
      el(root,"p","fineprint","两种方案共用每对随机种子。固定球员、来球、预案和电脑当时的记忆。后续按预案选招、按上面的选项选区。重算的是条件得分率，无法还原没发生的那一分。");
      function resetOutput(){
        ++run;out.replaceChildren();
        const same=zone===shot.target && alternative.value===(serve?shot.spinId:shot.action);
        start.disabled=same;
        start.textContent=same?"请改变落点或打法":`比较原选择与${alternative.selectedOptions[0].text} → ${zone} 区`;
        for(const b of grid.children)b.setAttribute("aria-pressed",String(Number(b.value)===zone));
      }
      for(let n=1;n<=9;n++){
        const b=el(grid,"button",n===shot.target?"original":null,String(n));b.value=String(n);
        b.setAttribute("aria-label",n+" 区"+(n===shot.target?"，原目标":""));
        if(n===shot.target)el(b,"small",null,"原");
        b.addEventListener("click",()=>{zone=n;resetOutput();});
      }
      for(const select of [alternative,future,samples])select.addEventListener("change",resetOutput);
      resetOutput();
      start.addEventListener("click",()=>{
        const trials=Number(samples.value),ticket=++run,alt={target:zone,[serve?"spinId":"action"]:alternative.value};
        const exp=PingPaired.batch(shot,alt,{follow:future.value,seed:6173+p.index*71+shot.number});
        start.disabled=true;out.replaceChildren();
        const buttonName=start.textContent;
        function tick(){
          if(ticket!==run || !dialog.open)return;
          const last=exp.snapshot();
          exp.take(Math.min(128,trials-last.n));
          const data=exp.snapshot();
          start.textContent=`模拟中　${data.n} / ${trials} 对`;
          if(data.n<trials) {requestAnimationFrame(tick);return;}
          start.disabled=false;start.textContent=buttonName;
          const {a,b,n,d,ci,leftOnly,rightOnly}=data;
          el(out,"h3",null,"模拟得分率变化 "+pp(d)+" 个百分点");
          const table=el(out,"table","branch-table");
          const thead=el(table,"thead"),header=el(thead,"tr");
          for(const h of ["统计口径","原选择","改选"])el(header,"th",null,h);
          const tbody=el(table,"tbody");
          for(const [metric,key] of [["最终得分","won"],["本板直接得分","direct"],["本板触网","net"],["本板出界","out"]]){
            const row=el(tbody,"tr");el(row,"th",null,metric);
            for(const arm of [a,b])el(row,"td",null,pct(arm[key]/n));
          }
          el(out,"p","fineprint",`共 ${n} 对。只有原选择得分 ${leftOnly} 对，只有改选得分 ${rightOnly} 对。`+
            (!ci?"结果不同的配对少于 20 对，暂不报告近似区间。":`差值的近似 95% 区间 [${pp(ci[0])}, ${pp(ci[1])}] 个百分点。`+
              (ci[0]<=0&&ci[1]>=0?"区间跨过零，这一组无法分出高下。":"仅针对当前局面和设定。")));
          el(out,"p","fineprint","重复点击复用同一批种子。只用于推演，不可当作真人胜率。");
          out.scrollIntoView({block:"nearest"});
        }
        requestAnimationFrame(tick);
      });
    }

    return state=>{
      reflectCall(state);
      const target=state.target;
      const turn=game.playerTurn();
      if(state.phase==="over") clue.textContent="本局结束。去手记里，换一板试试。";
      else if(state.phase==="cpu")clue.textContent="观察来球，再决定下一板。";
      else if(turn?.restricted>.55)clue.textContent="被挤住了，回大角度更难。";
      else if(turn?.context==="attacked"){
        clue.textContent=turn.options.includes("reloop")?
          (turn.pressure>=.53?"来球很顶，强行反拉容易失误。":"对方已上手，想抢时间还是加旋转？"):
          "球还在台内，反拉没有足够空间。";
      }
      else if(state.phase==="between" && state.server==="cpu")clue.textContent="先猜电脑的发球方向，再决定站位。";
      else if(turn && turn.number>1 && target%3===2 && target<7)
        clue.textContent="对手居中时，可用中路追身。";
      else if(target===8 && (turn?.action==="push" || turn?.spinId==="none"))clue.textContent="短摆中路，试着挤住对手。";
      else clue.textContent=target<=3?"压底线争主动，受压易打长。":
        target<=6?"打中段，留时间还原。":"近网限制起板，提防抢挑。";
      const prev=state.events.at(-1);
      last.textContent=prev?`第 ${prev.index} 分 · ${prev.winner==="player"?"得分":"失分"} · ${prev.shots.length} 板`:
        "第一次玩可先猜下一球。";
    };
  }
  globalThis.PingNotebook=Object.freeze({mount,exportBook});
})();
