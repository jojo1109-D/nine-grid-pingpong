(() => {
  "use strict";

  // A released ID identifies one fixed simulation profile. Add a new ID for a revised model.
  const classics = {
    ML001: {
      id: "ML001", name: "马龙", handedness: "right", signature: "pivot",
      description: "短球控制，第三板寻找侧身正手进攻；侧身后要保护正手大角。",
      tip: "试试第三板抢攻。反手位出台球给了侧身机会，也给对手留下变线空间。",
      sourceLabel: "国际乒联比赛观察", sourceUrl: "https://www.ittf.com/2019/12/14/dragon-roars-masterclass-secures-final-place/",
      ratings: { forehand: 90, backhand: 69, topspin: 85, backspin: 74, overTable: 77, closeTable: 70 },
      plan: { opening: "short", receive: "control", third: "attack", rally: "steady" }
    },
    MsS001: {
      id: "MsS001", name: "松岛辉空", handedness: "left", signature: "counter",
      description: "近台反手抢早反击，缩短对手还原时间；提早出手也会增加失误风险。",
      tip: "试试接发抢攻或持续进攻。观察反手位遇到长球时，抢早变线能给对手留下多少准备时间。",
      sourceLabel: "松岛辉空自述", sourceUrl: "https://www.butterfly.co.jp/takurepo/interview/detail/027791.html",
      ratings: { forehand: 73, backhand: 90, topspin: 79, backspin: 65, overTable: 72, closeTable: 86 },
      plan: { opening: "long", receive: "attack", third: "attack", rally: "attack" }
    }
  };
  for (const model of Object.values(classics)) {
    Object.freeze(model.ratings);
    Object.freeze(model.plan);
    Object.freeze(model);
  }
  const skills = Object.freeze([
    ["forehand", "正手"], ["backhand", "反手"], ["topspin", "上旋球"],
    ["backspin", "下旋球"], ["overTable", "台内球"], ["closeTable", "近台球"]
  ]);
  globalThis.PingPlayers = Object.freeze({ classics: Object.freeze(classics), skills });
})();
