'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const examples = require('../src/lab/all.json');
const proposals = require('../src/lab/proposal.json');
const holdout = require('../src/lab/confirm.json');
for (const f of ['players','spin','exchange','playbook','opponent','game','paired']) {
  require('../src/practice/' + f + '.js');
}
require('../src/lab/engine.js');
require('../src/lab/proposal.js');

test('check 72 lab continuations, including the 12 homepage examples, against the playable engine', () => {
  assert.equal(examples.length, 12);
  for (const row of examples) {
    const {mode, tempo, hist, x0} = row;
    const states = new Set();
    for (const item of row.cases) {
      const {zone, seed, action, press, winner} = item;
      const loop = TableLoop.start({key: 20, mode: mode === 'off' ? 'pattern' : mode,
                                   memory: mode === 'off' ? 0 : 6, tempo});
      assert(loop.prepare(hist));
      assert.equal(loop.s.aiX, x0);
      const point = loop.step(zone, seed);
      const [serve, ret] = point.shots;
      assert.equal(ret?.action || serve.fault || 'ace', action);
      assert.equal(serve.metrics.sentPressure, press);
      assert.equal(point.winner, winner);
      states.add([zone,seed].join('/'));
    }
    assert.equal(states.size, 6);
    assert(states.has('3/7'));
  }
});

test('paired history replays agree with the 4096-pair comparison and preserve the original state', () => {
  for (const {mode,tempo,hist,left,right} of examples) {
    const loop = TableLoop.start({key: 20, mode: mode === 'off' ? 'pattern' : mode,
                                 memory: mode === 'off' ? 0 : 6, tempo});
    assert(loop.prepare(hist));
    const shot = loop.step(3, 7).shots[0];
    const before = JSON.stringify(loop.s);
    const batches = PingPaired.batch(shot, {target:1,spinId:'weak-top'}, {seed:7097,follow:'center'});
    batches.take(4096);
    const result = batches.snapshot();
    assert.deepEqual([result.b.won,result.a.won], [left,right]);
    assert.equal(JSON.stringify(loop.s), before);
  }
});

test('all six tactical decisions agree with stored simulations, independent check and one-shot guard', () => {
  assert.equal(holdout.rows.length, 6);
  for (const row of holdout.rows) {
    const {position, target} = row;
    const settings = {position, target, serveSeed: proposals.seed};
    const ref = proposals.a.find(p => p.position === position && p.target === target);
    const session = PrepTest.prepare(settings);
    const before = JSON.stringify(session.live.s);
    session.take(2048);
    assert.deepEqual(session.pick(), ref.p);
    assert.deepEqual(session.stats, ref.stats);
    assert.equal(JSON.stringify(session.live.s),before);
    const control = PrepTest.prepare({...settings, sample:holdout.seed});
    control.take(holdout.n);
    assert.deepEqual(control.stats, row.otherStats);
    assert.deepEqual(control.pick(), row.newRule);
    assert.equal(session.execute(7).shots[1].action, ref.p.action);
    assert.equal(session.execute(7), false);
  }
});
