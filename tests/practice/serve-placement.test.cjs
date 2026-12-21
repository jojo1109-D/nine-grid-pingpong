// Reproduce the v003 interview example with:
// node --test tests/serve-placement.test.cjs
//
// The percentages are an isolated model check. No player activity is collected.
// Both standard players, mirror the two wings, start at 2–2, serve backspin,
// land in the middle of a baseline zone. Count only immediate service winners.
const test = require("node:test");
const assert = require("node:assert/strict");
for (const file of ["players", "exchange", "playbook", "opponent", "game"]) {
  require("../../src/practice/" + file + ".js");
}

const samples = 1000;
function play(game) {
  game.act();
  game.advance(6000);
}

function countAces(memory, firstZone, changeDirection) {
  let aces = 0;
  for (let sample = 0; sample < samples; sample++) {
    // Four forced service winners give each side two points without a change of tactics.
    // On the test serve, freeze lateral/depth noise, then step through the quantiles
    // of the uniform random draw used by the game to decide whether the return is missed.
    let draws = null;
    const game = PingGame.create({ storage: null, random: () => draws ? (draws.shift() ?? 0.9) : 0 });
    const state = game.getState();
    assert.ok(game.configureOpponent({ ...state.cpuSettings, memory }));
    game.setTarget(firstZone);
    play(game);
    game.setTarget(firstZone + 6);
    play(game);
    play(game);
    play(game);
    assert.deepEqual([state.playerScore, state.cpuScore, state.server], [2, 2, "player"]);
    assert.equal(state.scouting.totalChanges, 0);
    assert.equal(game.playerTurn().action, "serveBack");
    game.setTarget(changeDirection ? 4 - firstZone : firstZone);
    draws = [0.5, 0.5, (sample + 0.5) / samples];
    play(game);
    if (state.rally === 1 && state.pointWinner === "player") aces++;
  }
  return aces;
}

test("a visible receiving bias creates a counterplay opportunity on the third human serve", t => {
  const percent = count => (count * 100 / (samples * 2)).toFixed(1) + "%";
  const outcomes = [];
  for (const memory of [0, 6]) {
    const repeat = countAces(memory, 1, false) + countAces(memory, 3, false);
    const switchSide = countAces(memory, 1, true) + countAces(memory, 3, true);
    t.diagnostic(`发球记忆 ${memory} 次，左右镜像各 ${samples} 次。继续同侧 ${percent(repeat)}，突然变线 ${percent(switchSide)}。`);
    outcomes.push({ repeat, switchSide });
  }
  const [off, on] = outcomes;
  assert.equal(off.repeat, off.switchSide);
  assert.ok(on.repeat < off.repeat);
  assert.ok(on.switchSide > off.switchSide);
  assert.ok(on.switchSide < samples * 2);
});
