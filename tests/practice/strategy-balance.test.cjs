// Compare fixed tactical instructions with paired match and placement seeds.
// These robots choose zones uniformly. This does not estimate a human win rate.
const test = require("node:test");
const assert = require("node:assert/strict");
for (const file of ["players", "exchange", "playbook", "opponent", "game"]) {
  require("../../src/practice/" + file + ".js");
}

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function openingAttackRate(start, count) {
  const attacks = new Set(["flick", "loop", "finish", "counter"]);
  let attacking = 0, contacts = 0;
  for (let index = 0; index < count; index++) {
    const zone = randomFrom(1030405 + 3511 * index);
    const game = PingGame.create({ storage: null, random: randomFrom(45240 + 229 * index) });
    const state = game.getState();
    assert.ok(game.configureOpponent({ ...state.cpuSettings, start, review: 0 }));
    let steps = 0;
    while (state.phase !== "over") {
      assert.ok(++steps < 1400, "match failed to finish");
      const target = 1 + Math.floor(9 * zone());
      if (game.playerTurn()) game.setTarget(target);
      game.act();
      game.advance(6000);
      if (!state.pointWinner) continue;
      for (const shot of state.pointLog.slice(1, 3)) {
        if (shot.side === "cpu") {
          contacts++;
          if (attacks.has(shot.action)) attacking++;
        }
      }
    }
    assert.equal(state.scouting.tempo, start);
    assert.equal(state.scouting.totalChanges, 0);
    assert.equal(state.scouting.points, state.playerScore + state.cpuScore);
    for (const [side, score] of [["player", state.playerScore], ["cpu", state.cpuScore]]) {
      assert.equal(state.scouting.shortPoints[side] + state.scouting.longPoints[side], score);
    }
  }
  return attacking / contacts;
}

test("the two opening styles produce different actual decisions across paired matches", t => {
  const fast = openingAttackRate("early", 500);
  const steady = openingAttackRate("rally", 500);
  const pct = value => (value * 100).toFixed(1) + "%";
  t.diagnostic(`各模拟 500 局，电脑在第二、三板的进攻占比。抢前三板 ${pct(fast)}，稳打相持 ${pct(steady)}。`);
  assert.ok(fast > steady);
  assert.ok(fast < 1, "attack-first players should still defend against difficult returns");
  assert.ok(steady > 0, "rally players should still take opportunities to attack");
});
