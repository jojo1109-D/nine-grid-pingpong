(() => {
  "use strict";

  // Names follow the server's point of view. Vertical and lateral axes coexist.
  // 8 directions × 2 strengths + exactly one no-spin state. This is a game rule,
  // not a measured trajectory, probability or rpm estimate.
  const catalogue = Object.create(null);
  const verticals = {back:"下旋", top:"上旋", side:"侧旋"};
  const laterals = {none:0, left:-1, right:1};
  const directions = {none:"", left:"左侧", right:"右侧"};
  const freeze = Object.freeze;
  catalogue.none = freeze({id:"none", label:"不转", power:"none", vertical:"flat", lateral:"none",
    spin:"neutral", action:"serveFlat", side:0});
  for (const power of ["weak","strong"]) {
    for (const vertical of Object.keys(verticals)) {
      for (const lateral of Object.keys(laterals)) {
        if (vertical === "side" && lateral === "none") continue;
        const id = power + "-" + vertical + (lateral === "none" ? "" : "-" + lateral);
        const direction = directions[lateral] + (vertical === "side" ? "旋" : verticals[vertical]);
        catalogue[id] = freeze({id, label:(power === "strong" ? "强" : "弱") + direction,
          power, vertical, lateral, side:laterals[lateral], spin:vertical === "side" ? "neutral" : vertical+"spin",
          action:vertical === "side" ? "serveFlat" : vertical === "top" ? "serveTop" : "serveBack"});
      }
    }
  }
  freeze(catalogue);
  function get(id) { return typeof id === "string" && Object.hasOwn(catalogue,id) ? catalogue[id] : null; }
  function make(power,vertical,lateral) {
    if (power === "none") return catalogue.none;
    return get(power+"-"+vertical+(lateral === "none" ? "" : "-"+lateral));
  }
  function base(action) {
    return get(action === "serveTop" ? "weak-top" : action === "serveBack" ? "weak-back" : "none");
  }

  // Distance from first landing on the opposite half to the projected second bounce.
  // Slower no-spin serves can be kept short from the middle band. A deep target
  // cannot acquire short-ball effects just by selecting a spin type.
  function secondDistance(spin) {
    if (spin.power === "none") return 0.234;
    if (spin.vertical === "back") return spin.power === "strong" ? 0.225 : 0.293;
    if (spin.vertical === "side") return spin.power === "strong" ? 0.275 : 0.286;
    return spin.power === "strong" ? 0.427 : 0.367;
  }
  function secondBounce(spin, depth, player) {
    const d = secondDistance(spin);
    const fromEnd = player ? depth : 1-depth;
    return {short:fromEnd >= d, projection:player ? depth-d : depth+d};
  }
  function preview(spin,zone) {
    const row = Math.floor((zone-1)/3);
    const center = (row+.5)/6 + (spin.spin === "backspin" ? .034 : 0);
    const diff = center-secondDistance(spin);
    return diff > .0115 ? "二跳留台" : diff < -.0115 ? "二跳出台" : "半出台边缘";
  }
  function turn(spin,player) {
    return (player ? 1 : -1) * spin.side * (spin.power === "strong" ? .086 : .046);
  }
  // Opponent pool is chosen before seeing the human's receive position.
  function pick(pool,planned,random) {
    if (get(pool)) return get(pool);
    if (pool !== "mixed") return base(planned);
    const r = random();
    if (r < .15) return catalogue.none;
    const direction = r < .28 ? "side" : planned === "serveBack" ? "back" : "top";
    const side = random();
    return make(random() < .42 ? "strong" : "weak",direction,
      direction === "side" ? (side < .5 ? "left" : "right") : side < .28 ? "left" : side < .56 ? "right" : "none");
  }

  globalThis.PingSpin = freeze({catalogue,get,make,base,pick,secondDistance,secondBounce,preview,turn});
})();
