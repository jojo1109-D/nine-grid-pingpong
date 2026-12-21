const test = require("node:test");
const assert = require("node:assert/strict");
require("../../src/practice/players.js");
require("../../src/practice/exchange.js");
require("../../src/practice/playbook.js");
require("../../src/practice/opponent.js");
require("../../src/practice/game.js");

function playUntilInput(game) {
  game.act();
  game.advance(6000);
}

test("a long topspin serve can be blocked, driven or looped on the receiver's second stroke", () => {
  for (const [receive, override, expected] of [
    ["control", null, "block"], ["attack", null, "loop"], ["control", "drive", "drive"]
  ]) {
    let roll = 0;
    const game = PingGame.create({ storage: null, random: () => roll });
    const state = game.getState();
    game.setCompetitor("cpu", "MsS001");
    game.setPlan({ receive });
    if (override) assert.ok(game.setFallback("longTop", override));

    // Two aces by the human hand the serve to the computer at 2–0.
    playUntilInput(game);
    playUntilInput(game);
    assert.equal(state.server, "cpu");
    roll = 0.99;
    playUntilInput(game);
    assert.deepEqual([state.lastStroke.number, state.lastStroke.side, state.lastStroke.action], [1, "cpu", "serveTop"]);
    const preview = state.decision;
    assert.deepEqual([preview.number, preview.side, preview.context, preview.action, preview.phase],
      [2, "player", "longTop", expected, "rally"]);
    assert.equal(preview.usedFallback, Boolean(override));

    game.setTarget(9);
    game.act();
    game.advance(208);
    assert.equal(state.lastStroke.action, preview.action);
    assert.equal(state.lastStroke.reason, preview.reason);
    assert.equal(state.lastStroke.number, 2);
  }
});

test("an attacking receive sends the server into rally tactics on the third stroke", () => {
  const game = PingGame.create({ storage: null, random: () => 0.99 });
  const state = game.getState();
  game.setCompetitor("cpu", "MsS001");
  game.setPlan({ opening: "long", third: "attack", rally: "steady" });
  game.setTarget(2);
  playUntilInput(game);
  assert.deepEqual(state.pointLog.map(shot => [shot.number, shot.side, shot.action]),
    [[1, "player", "serveTop"], [2, "cpu", "loop"]]);
  assert.deepEqual([state.decision.number, state.decision.side, state.decision.context, state.decision.action],
    [3, "player", "attacked", "block"]);
  assert.equal(state.exchangePhase, "rally");
  assert.equal(game.setFallback("attacked", "counter"), false);
});

test("fourth-stroke short underspin stays in the opening until somebody attacks", () => {
  const game = PingGame.create({ storage: null, random: () => 0.6 });
  const state = game.getState();
  game.setCompetitor("cpu", "ML001");
  game.setPlan({ opening: "short", third: "control", rally: "attack" });
  game.setTarget(8);
  playUntilInput(game);
  assert.deepEqual([state.lastStroke.action, state.decision.number, state.decision.phase, state.decision.action],
    ["push", 3, "opening", "push"]);
  playUntilInput(game);
  assert.deepEqual([state.lastStroke.number, state.lastStroke.phase, state.lastStroke.action], [4, "opening", "push"]);
  assert.deepEqual([state.decision.number, state.decision.phase, state.decision.action], [5, "rally", "flick"]);
  // Even a subsequent short push cannot reopen a rally which is already under way.
  const settled = PingExchange.resolve({ number: 6, exchange: true, intent: "control",
    incoming: { action: "push", spin: "backspin", short: true, attacking: false } });
  assert.equal(settled.phase, "rally");
});

test("the playbook persists completed points and legal fallback rules separately for each player", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  let roll = 0.99;
  const game = PingGame.create({ storage, random: () => roll });
  const state = game.getState();
  game.setCompetitor("player", "ML001");
  const rules = { shortBack: "flick", attacked: "counter" };
  assert.ok(game.setFallbacks(rules));
  assert.equal(game.setFallbacks({ shortBack: "push", attacked: "flick" }), false);
  assert.deepEqual(state.playbook.rules, rules);
  game.setTarget(6);
  game.act();
  assert.equal(state.pointLog.length, 0);
  game.advance(208);
  assert.equal(state.pointLog[0].zone, null);
  game.advance(290); // The server's own bounce is not the recorded destination.
  assert.equal(state.pointLog[0].zone, null);
  game.advance(6000);
  assert.equal(state.pointLog[0].zone, 6);
  assert.equal(state.playbook.history.length, 0);
  roll = 0; // A real third contact followed by a net error.
  playUntilInput(game);
  const [point] = state.playbook.history;
  assert.deepEqual([point.server, point.winner, point.playerId], ["player", "cpu", "ML001"]);
  assert.deepEqual(point.shots, state.pointLog);
  assert.equal(point.shots[2].zone, null);
  assert.equal(state.decision, null);

  game.act();
  game.advance(208);
  game.reset();
  const restored = PingGame.create({ storage });
  assert.deepEqual(restored.getState().playbook.history, [point]);
  assert.deepEqual(restored.getState().playbook.rules, rules);
  restored.setCompetitor("player", "MsS001");
  assert.deepEqual(restored.getState().playbook.rules, {});
  assert.deepEqual(restored.getState().playbook.history, []);
});
