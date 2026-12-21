const test = require("node:test");
const assert = require("node:assert/strict");
require("../../src/practice/players.js");
require("../../src/practice/exchange.js");
require("../../src/practice/playbook.js");
require("../../src/practice/opponent.js");
require("../../src/practice/game.js");

const traits = ["forehand", "backhand", "topspin", "backspin", "overTable", "closeTable"];
const firstRelease = {
  ML001: { hand: "right", ratings: [90, 69, 85, 74, 77, 70] },
  MsS001: { hand: "left", ratings: [73, 90, 79, 65, 72, 86] }
};

test("released IDs retain their handedness and six rated abilities", () => {
  for (const [id, expected] of Object.entries(firstRelease)) {
    const model = PingPlayers.classics[id];
    assert.equal(model.id, id);
    assert.equal(model.handedness, expected.hand);
    assert.deepEqual(traits.map(key => model.ratings[key]), expected.ratings);
  }
});

test("classics can play on either end or against the same model", () => {
  for (const player of Object.keys(firstRelease)) {
    for (const cpu of Object.keys(firstRelease)) {
      const game = PingGame.create({ storage: null, random: () => 0.41 });
      assert.ok(game.setCompetitor("player", player));
      assert.ok(game.setCompetitor("cpu", cpu));
      const state = game.getState();
      for (const [side, id] of Object.entries({player, cpu})) {
        assert.equal(state.competitors[side].id, id);
        assert.equal(state.competitors[side].handedness, firstRelease[id].hand);
        assert.deepEqual(traits.map(key => state.profiles[side][key]), firstRelease[id].ratings);
      }
      game.act();
      assert.equal(state.stroke.handedness, firstRelease[player].hand);
      assert.equal(game.setCompetitor("cpu", "standard"), false);
    }
  }
});

test("choosing a CPU model preserves a returning player's custom build and tactics", () => {
  const ratings = { forehand: 74, backhand: 69, topspin: 70, backspin: 70, overTable: 70, closeTable: 70 };
  const legacy = "pingpong-singles:character:v1";
  const values = new Map([
    [legacy, JSON.stringify({version: 1, mode: "custom", ratings})],
    [legacy + ":matches", "1"]
  ]);
  const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
  const game = PingGame.create({storage});
  assert.ok(game.setPlan({rally: "attack", cadence: "serve"}));
  const oldPlan = {...game.getState().plan};
  assert.ok(game.setCompetitor("cpu", "MsS001"));
  assert.deepEqual(game.getState().plan, oldPlan);
  assert.equal(game.setCompetitor("cpu", "MSS001"), false);
  const restored = PingGame.create({storage}).getState();
  assert.equal(restored.competitors.cpu.id, "MsS001");
  assert.equal(restored.competitors.player.id, "custom");
  assert.equal(restored.builder.budget, 423);
  assert.deepEqual(restored.profiles.player, ratings);
});
