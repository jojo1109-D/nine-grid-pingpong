const test = require("node:test");
const assert = require("node:assert/strict");
for (const moduleName of ["players", "exchange", "playbook", "opponent", "game"]) {
  require("../../src/practice/" + moduleName + ".js");
}

const right = PingPlayers.classics.ML001;
const left = PingPlayers.classics.MsS001;
const profiles = PingGame.create({ storage: null }).getState().profiles;
const options = PingOpponent.defaults(profiles.cpu);
const createOpponent = patch => PingOpponent.createMatch({ ...options, ...patch }, profiles.player);
const serve = (zone, side = "player") => ({ side, zone, action: "serveBack" });
const hit = game => { game.act(); game.advance(6000); };
function memoryStore() {
  const entries = new Map();
  return {
    entries, getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key)
  };
}

test("adjustments are applied to the chosen CPU only and survive reload", () => {
  const storage = memoryStore();
  const game = PingGame.create({ storage });
  const original = game.cpuPreset("MsS001").original;
  const settings = { memory: 12, review: 1, start: "rally", ratings: { ...original, forehand: 95 } };
  assert.ok(game.configureOpponent(settings, "MsS001"));
  settings.ratings.forehand = 66;
  assert.equal(game.getState().profiles.cpu.forehand, 95);
  assert.equal(game.getState().scouting.tempo, "rally");
  assert.equal(left.ratings.forehand, 73);
  assert.ok(game.setCompetitor("player", "MsS001"));
  assert.deepEqual(game.getState().profiles.player, left.ratings);
  assert.ok(game.setCompetitor("cpu", "ML001"));
  assert.deepEqual(game.getState().cpuSettings, PingOpponent.defaults(right.ratings));
  const restored = PingGame.create({ storage });
  assert.equal(restored.getState().competitors.cpu.id, "ML001");
  assert.ok(restored.setCompetitor("cpu", "MsS001"));
  // Legacy settings gain the two practice controls, both off by default.
  assert.deepEqual(restored.getState().cpuSettings, { ...settings, readMode:"frequency", servePool:"classic", ratings: { ...original, forehand: 95 } });
  assert.ok(restored.configureOpponent(PingOpponent.defaults(original)));
  assert.equal(restored.getState().matchAdjusted, false);
});

test("invalid settings, damaged saves and read-only storage cannot corrupt the lineup", () => {
  const storage = memoryStore();
  storage.setItem("pingpong-singles:opponent:v1:standard", "{invalid");
  const game = PingGame.create({ storage });
  assert.deepEqual(game.getState().cpuSettings, options);
  for (const patch of [{ memory: -1 }, { memory: "6" }, { review: 99 }, { start: "bad" },
    { ratings: null }, { ratings: { ...options.ratings, backhand: 96 } },
    { ratings: { ...options.ratings, forehand: 53.1 } }]) {
    assert.equal(game.configureOpponent({ ...options, ...patch }, "ML001"), false);
  }
  assert.equal(game.configureOpponent(options, "custom"), false);
  assert.equal(game.getState().competitors.cpu.id, "standard");
  assert.deepEqual(game.getState().cpuSettings, options);
  storage.setItem = () => { throw Error("unavailable"); };
  const session = PingGame.create({ storage });
  assert.equal(session.getState().tuningSaved, false);
  assert.ok(session.configureOpponent({ ...options, memory: 0, review: 1 }));
  session.reset();
  assert.equal(session.getState().cpuSettings.memory, 0);
  assert.equal(session.getState().cpuSettings.review, 1);
});

test("memory is bounded by human serves, independent of point reviews and CPU serves", () => {
  for (const memory of PingOpponent.memoryChoices) {
    const opponent = createOpponent({ memory, review: 0 });
    const played = [];
    for (const zone of [1, 7, 3, 9, 4, 6, 8, 7, 3, 9, 6, 1, 7, 5]) {
      opponent.finishPoint("player", 1, serve(zone), false, false);
      opponent.finishPoint("cpu", 3, serve(2, "cpu"), true, false);
      played.push(zone);
      const view = opponent.snapshot();
      assert.deepEqual(view.playerServes, memory ? played.slice(-memory) : []);
      assert.equal(view.cpuServes.length, Math.min(6, played.length));
      assert.ok(Math.abs(view.offset) <= 0.09);
      if (!memory || played.length < 2) {
        assert.equal(view.offset, 0);
        assert.equal(opponent.readBonus("short", 0), 0);
      }
      assert.equal(view.reports.length, 0);
    }
  }
  const opponent = createOpponent({ memory: 2 });
  for (const [zone, expected] of [[1, 0], [7, -1], [3, 0], [9, 1]]) {
    opponent.finishPoint("cpu", 5, serve(zone), false, false);
    const offset = opponent.snapshot().offset;
    assert.equal(Math.sign(offset), expected);
  }
  assert.ok(opponent.readBonus("short", 2) > opponent.readBonus("long", 0));
});

test("the opponent stages its return before the player chooses and never learns from an aborted serve", () => {
  const game = PingGame.create({ storage: null, random: () => 0 });
  const state = game.getState();
  game.setTarget(1);
  hit(game);
  game.setTarget(7);
  hit(game);
  assert.deepEqual(state.scouting.playerServes, [1, 7]);
  assert.equal(state.server, "cpu");
  hit(game);
  hit(game);
  assert.equal(state.server, "player");
  const before = state.aiX;
  assert.ok(before < 0.5);
  game.setTarget(9);
  game.chooseShot("serveTop");
  assert.equal(state.aiX, before);
  assert.deepEqual(state.scouting.playerServes, [1, 7]);
  game.act();
  game.advance(600);
  assert.deepEqual(state.scouting.playerServes, [1, 7]);
  game.reset();
  assert.deepEqual(game.getState().scouting.playerServes, []);
  assert.equal(game.getState().aiX, 0.5);
  assert.equal(game.getState().playbook.history.length, 4);
});

test("receiving stance changes reach but cannot change which serve the CPU has committed to", () => {
  const placements = [];
  for (const guard of [-1, 0, 1]) {
    let roll = 0;
    const game = PingGame.create({ storage: null, random: () => roll });
    const state = game.getState();
    assert.equal(game.setReceivePosition(guard), false);
    hit(game);
    hit(game);
    assert.equal(game.setReceivePosition(99), false);
    assert.ok(game.setReceivePosition(guard));
    assert.equal(state.playerX, 0.5 + guard * 0.125);
    roll = 0.99;
    game.act();
    assert.equal(game.setReceivePosition(-guard), false);
    game.advance(6000);
    assert.equal(state.phase, "player");
    placements.push(state.pointLog[0]);
    roll = 0;
    hit(game);
    assert.equal(state.playbook.history[0].guard, guard);
    assert.equal(state.receivePosition, 0);
    const { right, wrong } = state.scouting.reads.player;
    const actual = (placements[0].zone - 1) % 3 - 1;
    assert.equal(right + wrong, guard && actual ? 1 : 0);
    assert.equal(right, guard && guard === actual ? 1 : 0);
  }
  assert.deepEqual(placements[0], placements[1]);
  assert.deepEqual(placements[1], placements[2]);
});

test("a single-stroke choice overrides the plan while in-flight and paused inputs stay locked", () => {
  const game = PingGame.create({ storage: null, random: () => 0 });
  const state = game.getState();
  assert.equal(game.playerTurn().action, "serveBack");
  assert.equal(game.chooseShot("finish"), false);
  assert.ok(game.chooseShot("serveTop"));
  assert.equal(game.playerTurn().manual, true);
  game.act();
  assert.equal(state.stroke.action, "serveTop");
  assert.equal(game.chooseShot("serveBack"), false);
  assert.equal(game.configureOpponent(options), false);
  game.setPaused(true);
  game.advance(6000);
  assert.equal(state.rally, 0);
  game.setPaused(false);
  game.advance(6000);
  assert.equal(state.playbook.history[0].shots[0].action, "serveTop");
  assert.equal(game.playerTurn().action, "serveBack");
  assert.equal(game.playerTurn().manual, false);
  assert.equal(state.plan.opening, "short");
  game.setPaused(true);
  assert.equal(game.chooseShot("serveTop"), false);
  assert.equal(game.setPlan({ opening: "long" }), false);
  assert.equal(game.setFallback("attacked", "block"), false);
});

test("a high-risk finish is legal only on a loose long return and can override a fallback once", () => {
  const incoming = { action: "push", attacking: false, short: false, spin: "backspin", pressure: 0.25 };
  assert.ok(PingExchange.canFinish(3, incoming));
  assert.equal(PingExchange.canFinish(2, incoming), false);
  for (const patch of [{ attacking: true }, { short: true }, { pressure: 0.6 }, { action: "serveTop" }]) {
    assert.ok(!PingExchange.canFinish(3, { ...incoming, ...patch }));
  }
  for (const choice of ["loop", "finish"]) {
    let roll = 0.7;
    const game = PingGame.create({ storage: null, random: () => roll });
    const state = game.getState();
    game.setCompetitor("cpu", "ML001");
    game.setTarget(8);
    assert.ok(game.setFallback("looseBack", "push"));
    hit(game);
    assert.equal(state.decision.number, 3);
    assert.equal(state.decision.context, "looseBack");
    assert.equal(state.decision.usedFallback, true);
    assert.ok(game.chooseShot(choice));
    assert.equal(state.decision.manual, true);
    game.setTarget(3);
    roll = 0.13;
    hit(game);
    assert.equal(state.pointLog[2].action, choice);
    assert.equal(state.pointLog[2].zone, choice === "finish" ? null : 3);
    assert.equal(state.pointWinner, choice === "finish" ? "cpu" : "player");
    assert.deepEqual(state.playbook.rules, { looseBack: "push" });
  }
});

test("tactical priorities follow strengths and can exploit a relative advantage with the weaker wing", () => {
  const own = { forehand: 85, backhand: 73, topspin: 74, backspin: 91, overTable: 92, closeTable: 71 };
  const rival = { ...own, forehand: 92, backhand: 62 };
  const early = PingOpponent.assess(own, rival);
  assert.deepEqual([early.strong, early.strongEdge, early.wing, early.weakEdge], ["forehand", -7, "backhand", 11]);
  assert.equal(early.tempo, "early");
  assert.equal(PingOpponent.suggestedPlan(early).third, "finish");
  assert.equal(PingOpponent.assess(own, { ...rival, forehand: 80 }).wing, "forehand");
  const balanced = { ...own, overTable: 64, backspin: 67, backhand: 82, topspin: 89, closeTable: 94 };
  const steady = PingOpponent.assess(balanced, rival);
  assert.equal(steady.tempo, "rally");
  assert.equal(PingOpponent.suggestedPlan(steady).third, "control");
  const model = id => {
    const game = PingGame.create({ storage: null });
    game.setCompetitor("cpu", id);
    return game.getState().scouting.tempo;
  };
  assert.equal(model("ML001"), "rally");
  assert.equal(model("MsS001"), "early");
});

test("the opening changes the attack threshold without forcing an attack against pressure", () => {
  const opener = createOpponent({ start: "early" });
  const steady = createOpponent({ start: "rally" });
  const shot = { number: 2, incoming: { action: "serveBack", spin: "backspin", short: true },
    pressure: 0.2, hand: "backhand" };
  assert.equal(opener.intent(shot), "attack");
  assert.equal(steady.intent(shot), "control");
  assert.equal(opener.intent({ ...shot, pressure: 0.93 }), "control");
  const loose = { ...shot, number: 3, incoming: { action: "push", short: false, pressure: 0.2 } };
  assert.equal(opener.intent(loose), "finish");
  assert.notEqual(steady.intent(loose), "finish");
  assert.equal(steady.intent({ ...shot, number: 6 }), "attack");
  const rightTarget = opener.placement("long", 0.5, "right", true, () => 0.25);
  const leftTarget = opener.placement("long", 0.5, "left", true, () => 0.25);
  assert.ok(rightTarget[0] < 1 / 3 && leftTarget[0] > 2 / 3);
});

test("placing the first shot can set up the next one without guaranteeing the diagonal", () => {
  const opponent = createOpponent({ start: "early" });
  const sample = (pressure, roll) => opponent.placement("steady", 0.5, "right", false, () => roll, 0.14, pressure)[0];
  assert.ok(sample(0.05, 0.5) < 1 / 3); // A comfortable ball follows the primary backhand plan.
  assert.ok(sample(0.75, 0.5) > 2 / 3); // More pressure tilts the return across court.
  assert.ok(sample(0.75, 0.12) < 1 / 3); // The down-the-line reply is still in play.
  for (const [target, returnLane] of [[1, 2], [3, 0]]) {
    const game = PingGame.create({ storage: null, random: () => 0.5 });
    game.setTarget(target);
    hit(game);
    const state = game.getState();
    assert.equal(state.phase, "player");
    assert.equal(state.decision.number, 3);
    assert.equal((state.pointLog[1].zone - 1) % 3, returnLane);
  }
});

test("reviews honor cadence, keep ties and never switch on the final point", () => {
  for (const review of [2, 4, 6]) {
    const opponent = createOpponent({ review, start: "early" });
    for (let i = 0; i < review; i++) {
      assert.equal(opponent.snapshot().untilReview, review - i);
      opponent.finishPoint(i % 2 ? "player" : "cpu", i % 2 ? 3 : 5, null, false, false);
    }
    assert.equal(opponent.snapshot().reports[0].changed, false);
    assert.equal(opponent.snapshot().tempo, "early");
    for (let i = 0; i < review; i++) opponent.finishPoint("player", 4, null, false, false);
    assert.equal(opponent.snapshot().reports[0].changed, true);
    assert.equal(opponent.snapshot().tempo, "rally");
    for (let i = 0; i < review; i++) opponent.finishPoint("player", 2, null, false, i === review - 1);
    const end = opponent.snapshot();
    assert.equal(end.tempo, "rally");
    assert.equal(end.reports[0].changed, false);
    assert.deepEqual(end.shortPoints, { player: review * 1.5, cpu: 0 });
    assert.deepEqual(end.longPoints, { player: review, cpu: review / 2 });
  }
});

test("the fastest review needs two losses on this plan and can distinguish a failed lane from tempo", () => {
  const opponent = createOpponent({ review: 1, start: "early" });
  const lose = () => opponent.finishPoint("player", 3, null, true, false);
  const win = () => opponent.finishPoint("cpu", 4, null, true, false);
  lose();
  assert.equal(opponent.snapshot().reports.length, 0);
  win();
  lose();
  assert.equal(opponent.snapshot().reports[0].changed, false);
  lose();
  const switched = opponent.snapshot();
  assert.equal(switched.reports[0].changed, true);
  assert.equal(switched.wing, "forehand");
  assert.equal(switched.tempo, "early");
  lose();
  assert.equal(opponent.snapshot().reports[0].points, 4);
  lose();
  assert.equal(opponent.snapshot().wing, "forehand");
  assert.equal(opponent.snapshot().tempo, "rally");
  for (let i = 0; i < 12; i++) win();
  const end = opponent.snapshot();
  assert.equal(end.totalChanges, 2);
  assert.deepEqual(end.reports.map(report => report.points), [18, 6, 4]);
  assert.equal(end.reports[1].previous.tempo, "early");
  assert.equal(end.reports[2].previous.wing, "backhand");
  assert.equal(end.reports[2].first, 3);
});

test("the read history excludes middle serves and neutral reception, independently of who won", () => {
  const opponent = createOpponent({});
  opponent.finishPoint("player", 1, serve(1), false, false, -1);
  opponent.finishPoint("cpu", 3, serve(1), false, false, 1);
  opponent.finishPoint("player", 3, serve(2), false, false, -1);
  opponent.finishPoint("cpu", 1, serve(9, "cpu"), true, false, 1);
  opponent.finishPoint("cpu", 5, serve(7, "cpu"), true, false, 0);
  assert.deepEqual(opponent.snapshot().reads, { player: { right: 1, wrong: 0 }, cpu: { right: 1, wrong: 1 } });
});

test("the first landed player shot is counted by the opponent's handedness, once per point", () => {
  for (const [opponent, first, reverse] of [["ML001", "forehand", "backhand"], ["MsS001", "backhand", "forehand"]]) {
    let draw = () => 0;
    const game = PingGame.create({ storage: null, random: () => draw() });
    game.setCompetitor("cpu", opponent);
    const totals = game.getState().firstPlacements;
    game.setTarget(1);
    hit(game);
    assert.deepEqual(totals[first], { played: 1, won: 1 });
    game.setTarget(5);
    hit(game);
    assert.deepEqual(totals.middle, { played: 1, won: 1 });
    hit(game); // no receive
    draw = () => 0.99;
    hit(game);
    game.setTarget(9);
    draw = () => 0;
    hit(game); // a netted receive has no landing
    assert.deepEqual(totals[reverse], { played: 0, won: 0 });
    draw = () => 0.99;
    hit(game);
    game.setTarget(1);
    draw = () => 0;
    hit(game); // the third stroke missed, the original serve still counts
    assert.deepEqual(totals[reverse], { played: 1, won: 0 });
    assert.deepEqual(totals[first], { played: 1, won: 1 });
    game.reset();
    assert.ok(Object.values(game.getState().firstPlacements).every(lane => lane.played === 0));
  }
});

test("legacy points have no inferred guard and remain usable alongside the new fallback choices", () => {
  const storage = memoryStore();
  const old = { id: "old", playerId: "standard", cpuId: "ML001", server: "cpu", winner: "player",
    shots: [{ number: 1, side: "cpu", zone: 7, action: "serveTop", context: null },
      { number: 2, side: "player", zone: 2, action: "drive", context: "longTop" }] };
  storage.setItem("rally-club.playbook.v1.standard", JSON.stringify({ version: 1,
    history: [old], rules: { attacked: "block" } }));
  const game = PingGame.create({ storage });
  assert.equal(game.getState().playbook.history[0].guard, null);
  assert.ok(game.setFallback("looseTop", "finish"));
  assert.equal(game.setFallback("attacked", "finish"), false);
  const restored = PingGame.create({ storage }).getState().playbook;
  assert.deepEqual(restored.history[0].shots, old.shots);
  assert.deepEqual(restored.rules, { attacked: "block", looseTop: "finish" });
});

test("at deuce service rotates every point and the player earns growth once per completed custom match", () => {
  let roll = () => 0;
  const game = PingGame.create({ storage: memoryStore(), random: () => roll() });
  game.setCharacterMode("custom");
  const state = game.getState();
  for (let i = 0; i < 20; i++) hit(game);
  assert.deepEqual([state.playerScore, state.cpuScore, state.server], [10, 10, "player"]);
  hit(game);
  assert.equal(state.server, "cpu");
  assert.equal(state.phase, "between");
  roll = () => 0.99;
  hit(game);
  assert.equal(state.phase, "player");
  // Force a return winner, not a net fault.
  let draw = 0;
  roll = () => ++draw === 3 ? 0 : 0.99;
  hit(game);
  assert.deepEqual([state.phase, state.playerScore, state.cpuScore], ["over", 12, 10]);
  assert.equal(state.builder.budget, 423);
  assert.equal(state.builder.lastAward, 3);
  const lastScout = state.scouting;
  assert.ok(game.configureOpponent({ ...options, memory: 8, start: "rally" }));
  assert.equal(state.matchSettings.memory, 6);
  assert.equal(state.scouting, lastScout);
  game.act();
  assert.equal(state.builder.budget, 423);
  game.reset();
  assert.equal(game.getState().matchSettings.memory, 8);
  assert.equal(game.getState().scouting.tempo, "rally");
  assert.equal(game.getState().scouting.points, 0);
  assert.equal(game.getState().builder.free, 3);
});
