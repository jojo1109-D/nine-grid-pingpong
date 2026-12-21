// Regenerate all nine choices from the practice engine, then compare every row
// with the supplied frequency-matched pairs. Nothing is written or uploaded.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {gunzipSync} = require('node:zlib');
const {Worker, isMainThread, workerData, parentPort} = require('node:worker_threads');
const {availableParallelism} = require('node:os');
const trials = 24, first = 910001, n = 36000;
const spins = ['none','strong-back','weak-top-left','weak-side-right','weak-back','strong-top'];

function observe(seed) {
  const {generator, seedFor} = PingPaired;
  const random = generator(seedFor(seed, 1)), choose = generator(seedFor(seed, 2));
  const game = PingGame.create({random, storage: null}), state = game.getState();
  const player = ['custom','standard','ML001','MsS001'][seed % 4];
  const cpu = ['standard','ML001','MsS001'][seed % 3];
  game.setCharacterMode(player);
  game.setCompetitor('cpu', cpu);
  const start = choose() < .5 ? 'early' : 'rally';
  game.configureOpponent({...state.cpuSettings, start, review: 0, memory: 6,
                          readMode: 'frequency', servePool: 'mixed'});
  game.setPlan({opening: 'short', receive: 'control', third: 'attack', rally: 'steady',
                cadence: 'fixed'});
  const wanted = 1 + Math.floor(choose() * 6);
  let seen = 0, focus = null;
  while (state.phase !== 'over') {
    if (state.phase === 'player' && ++seen === wanted) {
      focus = {point: state.events.length, shot: state.rally, pressure: state.decision.pressure,
               left: state.aiX > .57};
    }
    if (game.playerTurn()?.number === 1) game.setServeSpin(spins[Math.floor(choose() * spins.length)]);
    game.setTarget(1 + Math.floor(choose() * 9));
    game.act();
    game.advance(99999);
    if (focus && state.events.length > focus.point) break;
    assert(state.events.length < 400);
  }
  if (!focus) return null;
  const shot = state.events[focus.point].shots[focus.shot];
  assert.equal(shot.side, 'player');
  assert.equal(shot.metrics.pressure, focus.pressure);
  const pick = (focus.left ? 1 : 3) + (focus.pressure < .32 ? 0 : 3);
  const wins = Array(10).fill(0);
  for (let j = 0; j < trials; j++) {
    // Replay every target from the same starting stream, not a different draw per zone.
    const stream = seedFor(seed + 1700000, j);
    for (let z = 1; z <= 9; z++) {
      const replay = PingGame.tryPoint(shot, {target: z, random: generator(stream), follow: 'midWide'});
      if (replay.won) wins[z]++;
    }
  }
  return {seed, player, stratum: [player, cpu, start, shot.action].join('|'), pick, wins,
          rank: createHash('sha256').update('ninecourt/match-pairs/' + seed).digest('hex')};
}

function verify(samples) {
  // The example in the documentation should be reproducible without a separate dataset.
  for (const [seed, expected] of [[927742, [16,13]], [942622, [15,14]]]) {
    const row = samples.find(r => r.seed === seed);
    assert(row);
    const totals = [row.wins[4], row.wins[6]];
    assert.deepEqual(totals, expected);
    console.log('Example', seed, '- wins in zone 4 and zone 6:', totals.join(', '), 'out of', trials);
  }
  const groups = new Map();
  for (const r of samples) {
    if (!groups.has(r.stratum)) groups.set(r.stratum, []);
    groups.get(r.stratum).push(r);
  }
  const ref = gunzipSync(fs.readFileSync(path.join(__dirname, 'pairs.csv.gz'))).toString('utf8');
  const expected = new Map(ref.trim().split(/\r?\n/).slice(1).map(s => [s.split(',')[0],s]));
  assert.equal(expected.size, 17966);
  let count = 0, aligned = 0, swapped = 0;
  for (const group of groups.values()) {
    group.sort((a,b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);
    for (let i = 0; i + 1 < group.length; i += 2) {
      const a = group[i], b = group[i+1], x = a.pick, y = b.pick;
      const u = a.wins[x] + b.wins[y], v = a.wins[y] + b.wins[x];
      const row = [a.seed,b.seed,a.player,x,y,y,x,u,v,2*trials,u-v].join(',');
      assert.equal(row, expected.get(String(a.seed)), 'Pair differs at ' + a.seed);
      expected.delete(String(a.seed));
      count++; aligned += u; swapped += v;
    }
  }
  assert.deepEqual([samples.length, count, expected.size, aligned, swapped],
                   [35994, 17966, 0, 506047, 484424]);
  const denominator = count * 2 * trials;
  console.log(samples.length, 'decisions,', samples.length * 9 * trials, 'trials,', count, 'matched pairs verified');
  console.log(aligned, 'vs', swapped, '/', denominator,
              '| difference', ((aligned-swapped)*100/denominator).toFixed(4), 'pp');
}

if (!isMainThread) {
  for (const name of ['players','spin','exchange','playbook','opponent','game','paired']) {
    require('../src/practice/' + name + '.js');
  }
  const result = [];
  for (let i = workerData.from; i < workerData.to; i++) {
    const row = observe(first + i);
    if (row) result.push(row);
  }
  parentPort.postMessage(result);
} else {
  const threads = Math.min(4, Math.max(1, availableParallelism() - 1));
  console.log('Replaying', n, 'seeded matches with', threads, 'worker(s). This may take several minutes.');
  const jobs = Array.from({length: threads}, (_,i) => new Promise((resolve,reject) => {
    const worker = new Worker(__filename, {workerData: {
      from: Math.floor(n*i/threads), to: Math.floor(n*(i+1)/threads)
    }});
    worker.once('message', resolve).once('error', reject);
    worker.once('exit', code => { if (code !== 0) reject(Error('Worker exit ' + code)); });
  }));
  Promise.all(jobs).then(groups => verify(groups.flat())).catch(err => {
    console.error(err); process.exitCode = 1;
  });
}
