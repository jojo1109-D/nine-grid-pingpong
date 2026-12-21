(() => {
  "use strict";

  const labels = Object.freeze({
    serveBack: "发下旋球", serveTop: "发上旋球", serveFlat: "发不转球", push: "搓球控制", flick: "台内挑打",
    reloop: "反拉弧圈",
    loop: "拉球起板", block: "借力挡回", counter: "迎前反带", drive: "快带衔接", finish: "发力冲杀"
  });
  const shortLabels = Object.freeze({
    serveBack: "下旋", serveTop: "上旋", serveFlat: "不转", push: "搓控", flick: "挑打", loop: "拉起", reloop: "反拉",
    block: "挡回", counter: "反带", drive: "快带", finish: "冲杀"
  });
  const branches = {
    longTop: { label: "接到上旋长发球", actions: ["block", "drive", "loop"] },
    attacked: { label: "对方已上手（反拉需出台）", actions: ["block", "counter", "reloop"] },
    shortBack: { label: "接到台内下旋球", actions: ["push", "flick"] },
    shortFlat: { label: "不转或纯侧旋留台", actions: ["push", "flick", "drive"] },
    longFlat: { label: "不转或纯侧旋出台", actions: ["drive", "loop"] },
    looseBack: { label: "下旋出台，来球较弱", actions: ["push", "loop", "finish"] },
    looseTop: { label: "上旋出台，来球较弱", actions: ["drive", "loop", "finish"] }
  };
  for (const branch of Object.values(branches)) {
    Object.freeze(branch.actions);
    Object.freeze(branch);
  }
  Object.freeze(branches);

  // These style keys are shared with flight speed, spin and risk in the match engine.
  const styles = Object.freeze({
    serveBack: "short", serveTop: "long", serveFlat: "flat", push: "control", flick: "attack", reloop: "attack",
    loop: "attack", block: "steady", counter: "attack", drive: "steady", finish: "attack"
  });

  function canFinish(number, incoming) {
    return number >= 3 && incoming && !incoming.short && !incoming.attacking &&
      incoming.pressure <= 0.42 && ["push", "block", "drive"].includes(incoming.action);
  }

  function resolve({number, incoming, exchange = false, intent, fallback = {}, manual = null}) {
    if (number === 1 || !incoming) {
      const planned = intent === "long" ? "serveTop" : "serveBack";
      const options = ["serveBack", "serveTop", "serveFlat"];
      const action = options.includes(manual) ? manual : planned;
      return {phase:"serve", action, label:labels[action], style:styles[action], context:null,
        planned, options, manual: action !== planned,
        usedFallback:false, reason:"落点决定长短，发球旋转可以单独选择。"};
    }
    const aggressive = intent === "attack" || intent === "finish";
    let context = null;
    let options;
    let action;
    let reason;
    if (number === 2 && !incoming.short && incoming.spin === "topspin") {
      context = "longTop";
      action = aggressive ? "loop" : "block";
      reason = "上旋长球出台，可以借力挡、快带或迎球拉起。";
    } else if (incoming.attacking) {
      context = "attacked";
      action = aggressive ? "counter" : "block";
      reason = incoming.short ? "对方在台内抢攻，空间有限，可挡回或反带。"
        : "对方已上手。挡回稳，反带抢时间，反拉需要更好的站位。";
    } else if (incoming.spin === "neutral") {
      context = incoming.short ? "shortFlat" : "longFlat";
      action = incoming.short ? (aggressive ? "flick" : "push") : (aggressive ? "loop" : "drive");
      reason = incoming.short ? "来球没有上下旋，二跳留台。可搓控、挑打或快带。" : "没有上下旋，球已出台。可快带或拉起。";
    } else if (incoming.short && incoming.spin === "backspin") {
      context = "shortBack";
      action = aggressive ? "flick" : "push";
      reason = "台内下旋，可继续搓控，也可挑打抢先上手。";
    } else if (canFinish(number, incoming)) {
      const backspin = incoming.spin === "backspin";
      context = backspin ? "looseBack" : "looseTop";
      action = aggressive ? "loop" : (backspin ? "push" : "drive");
      if (intent === "finish") action = "finish";
      reason = "来球出台且压力小，可以发力冲杀。球速更快，触网风险也更高。";
    } else if (incoming.spin === "backspin") {
      action = aggressive ? "loop" : "push";
      options = ["push", "loop"];
      reason = "下旋出台，可以拉起，也可以搓回去等下一板。";
    } else {
      action = aggressive ? (incoming.short ? "flick" : "loop") : "drive";
      options = incoming.short ? ["drive", "flick"] : ["drive", "loop"];
      reason = incoming.short ? "上旋落在近网，可向前拨带或挑打。" : "根据回球节奏快带衔接，或加力拉球。";
    }

    if (context) options = branches[context].actions;
    if (context === "attacked" && incoming.short) options = ["block","counter"];
    const requested = context && fallback?.[context];
    const planned = options.includes(requested) ? requested : action;
    action = options.includes(manual) ? manual : planned;
    const usedFallback = requested === action;
    if (usedFallback) reason = "专项预案生效。" + branches[context].label + "，" + labels[action] + "。";
    if (requested === "reloop" && incoming.short) reason = "这球未出台，反拉空间不足，改用" + labels[action] + "。";
    if (action !== planned) reason = "本板从" + labels[planned] + "改为" + labels[action] + "。下一板继续按预案判断。";
    // Even a fourth or fifth consecutive push can still be part of the opening.
    const open = exchange || context === "longTop" || context === "attacked" || action !== "push";
    return {phase:open ? "rally" : "opening", action, label:labels[action], style:styles[action],
      context, usedFallback, reason, planned, options, manual: action !== planned};
  }

  globalThis.PingExchange = Object.freeze({resolve, labels, shortLabels, branches, canFinish});
})();
