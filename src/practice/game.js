(() => {
  "use strict";

  if (!globalThis.PingSpin && typeof require === "function") require("./spin.js");
  const Spin = globalThis.PingSpin;
  // Live decisions are keys, not persistent data. Frames disappear with the
  // point log. A practice fork cannot write the score or browser storage.
  const practiceFrames=new WeakMap();
  const forkKey=Symbol("practice");

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const mix = (a, b, fraction) => a + (b - a) * fraction;
  const swingDuration = 520;
  const contactTime = swingDuration * 0.4;
  const profiles = Object.freeze({
    player: Object.freeze({ forehand: 88, backhand: 72, topspin: 86, backspin: 71, overTable: 66, closeTable: 82 }),
    cpu: Object.freeze({ forehand: 73, backhand: 86, topspin: 72, backspin: 85, overTable: 88, closeTable: 71 })
  });
  const characterRules = Object.freeze({ baseBudget: 420, cap: 465, gain: 3, min: 50, max: 95 });
  const traits = Object.keys(profiles.player);
  const starterRatings = Object.freeze(Object.fromEntries(traits.map(key => [key, 70])));
  const legacyKey = "pingpong-singles:character:v1";
  const buildKey = "pingpong-singles:character:v2";
  const matchKey = legacyKey + ":matches";
  const shardPrefix = matchKey + ":";
  const budgetFor = completed => Math.min(characterRules.cap, characterRules.baseBudget + completed * characterRules.gain);
  const ratingTotal = ratings => traits.reduce((sum, key) => sum + ratings[key], 0);
  const validRating = value => Number.isInteger(value) && value >= characterRules.min && value <= characterRules.max;
  const classics = globalThis.PingPlayers?.classics ?? {};
  const isClassic = id => typeof id === "string" && Object.hasOwn(classics, id);

  function validChoice(side, id) {
    return (side === "player" || side === "cpu") &&
      (id === "standard" || (side === "player" && id === "custom") || isClassic(id));
  }

  function competitor(side, id) {
    const model = isClassic(id) ? classics[id] : null;
    const name = model?.name ?? (id === "custom" ? "自建球员" : side === "cpu" ? "标准对手" : "标准球员");
    return Object.freeze({ id, name, handedness: model?.handedness ?? "right" });
  }

  function playerRatings(builder) {
    if (isClassic(builder.mode)) return classics[builder.mode].ratings;
    return builder.mode === "custom" ? builder.ratings : profiles.player;
  }

  function browserStorage() {
    // This practice copy never reads, migrates or updates the original saves.
    try {
      const db=globalThis.localStorage, keyPrefix="ninecourt.practice.";
      if (!db) return null;
      return {
        getItem:key=>db.getItem(keyPrefix+key),
        setItem:(key,value)=>db.setItem(keyPrefix+key,value),
        removeItem:key=>db.removeItem(keyPrefix+key),
        get length() { return db.length; },
        key(i) { const k=db.key(i); return k?.startsWith(keyPrefix) ? k.slice(keyPrefix.length) : null; }
      };
    } catch { return null; }
  }

  function createCharacter(storage) {
    let mode = "standard", cpuMode = "standard", ratings = starterRatings, completed = 0;
    const writer = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
    const writerKey = shardPrefix + writer;

    function count(raw) {
      const n = Number(raw);
      return Number.isSafeInteger(n) && n >= 0 ? n : 0;
    }

    function indexed() {
      return typeof storage.key === "function" && Number.isInteger(storage.length);
    }

    function loadProgress() {
      // Full Web Storage uses one counter per writer so simultaneous matches never
      // overwrite each other's rewards. Basic getItem/setItem adapters use a shared total.
      let total = count(storage.getItem(matchKey));
      if (indexed()) {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key?.startsWith(shardPrefix)) total += count(storage.getItem(key));
        }
      }
      completed = Math.max(completed, Math.min(Number.MAX_SAFE_INTEGER, total));
    }

    function refresh() {
      if (!storage) return;
      try {
        loadProgress();
        const current = storage.getItem(buildKey);
        const raw = current ?? storage.getItem(legacyKey);
        if (raw === null) return;
        let data;
        try { data = JSON.parse(raw); } catch { return; }
        const legacy = current == null;
        if (data?.version !== (legacy ? 1 : 2)) return;
        mode = validChoice("player", data.mode) ? data.mode : "standard";
        cpuMode = !legacy && validChoice("cpu", data.cpuMode) ? data.cpuMode : "standard";
        ratings = traits.every(key => validRating(data.ratings?.[key])) && ratingTotal(data.ratings) <= budgetFor(completed)
          ? Object.freeze(Object.fromEntries(traits.map(key => [key, data.ratings[key]]))) : starterRatings;
        if (legacy) saveBuild();
      } catch { storage = null; }
    }

    function saveBuild() {
      if (!storage) return;
      try { storage.setItem(buildKey, JSON.stringify({ version: 2, mode, cpuMode, ratings })); }
      catch { storage = null; }
    }

    function award() {
      refresh();
      const previous = completed;
      if (storage) {
        try {
          if (indexed()) storage.setItem(writerKey, String(count(storage.getItem(writerKey)) + 1));
          else storage.setItem(matchKey, String(previous + 1));
        } catch { storage = null; }
      }
      completed = Math.min(Number.MAX_SAFE_INTEGER, previous + 1);
      return budgetFor(completed) - budgetFor(previous);
    }

    function edit(side, key, value) {
      refresh();
      if (side === "player") mode = key;
      else if (side === "cpu") cpuMode = key;
      else {
        if (mode !== "custom" || !traits.includes(key) || !validRating(value) ||
            ratingTotal(ratings) - ratings[key] + value > budgetFor(completed)) return false;
        ratings = Object.freeze({ ...ratings, [key]: value });
      }
      saveBuild();
      return true;
    }

    function snapshot(editable, lastAward) {
      const budget = budgetFor(completed);
      return Object.freeze({ ...characterRules, mode, cpuMode, ratings, budget, free: budget - ratingTotal(ratings),
        completed, editable, saveStatus: storage ? "local" : "memory", lastAward });
    }

    refresh();
    // Reading localStorage can succeed in a read-only or quota-limited browser.
    // Probe with a private disposable key without writing over a valid saved build.
    if (storage && typeof storage.removeItem === "function") {
      try {
        const probe = buildKey + ":probe:" + writer;
        storage.setItem(probe, "1");
        storage.removeItem(probe);
      } catch { storage = null; }
    }
    return { snapshot, refresh, edit, award };
  }
  const planChoices = {
    opening: ["short", "long"], receive: ["control", "attack"], third: ["attack", "control", "finish"],
    rally: ["steady", "attack"], cadence: ["point", "serve", "fixed"]
  };
  const defaultPlan = Object.freeze({ opening: "short", receive: "control", third: "attack", rally: "steady", cadence: "point" });
  // Outgoing pace, pressure and error margins are determined by the executed stroke.
  const strokes = {
    serveBack: { spin: "backspin", pace: 1.1, pressure: 0.04, risk: 0, finish: 0 },
    serveTop:  { spin: "topspin", pace: 0.85, pressure: 0.13, risk: 0, finish: 0.05 },
    serveFlat: { spin: "neutral", pace: 1.05, pressure: 0.055, risk: 0, finish: 0.008 },
    push:      { spin: "backspin", pace: 1.12, pressure: 0.025, risk: 0.015, finish: 0 },
    flick:     { spin: "topspin", pace: 0.86, pressure: 0.15, risk: 0.068, finish: 0.055 },
    loop:      { spin: "topspin", pace: 0.84, pressure: 0.18, risk: 0.057, finish: 0.075 },
    block:     { spin: "topspin", pace: 0.98, pressure: 0.045, risk: 0.012, finish: -0.01 },
    counter:   { spin: "topspin", pace: 0.78, pressure: 0.21, risk: 0.075, finish: 0.08 },
    reloop:    { spin: "topspin", pace: 0.81, pressure: 0.29, risk: 0.079, finish: 0.15 },
    finish:    { spin: "topspin", pace: 0.68, pressure: 0.29, risk: 0.14, finish: 0.19 },
    drive:     { spin: "topspin", pace: 0.94, pressure: 0.085, risk: 0.03, finish: 0.025 }
  };

  function naturalHand(side, handedness, u) {
    const racketToRight = (side === "player") === (handedness === "right");
    return (u >= 0.5) === racketToRight ? "forehand" : "backhand";
  }

  function skill(p, hand, shortBall, spin) {
    const rotation = spin === "neutral" ? (p.topspin+p.backspin)/2 : p[spin];
    return p[hand] * 0.4 + rotation * 0.33 + (shortBall ? p.overTable : p.closeTable) * 0.27;
  }

  function zoneAt(x, v) {
    const near = v >= 0.5;
    const row = clamp(Math.floor((v - (near ? 0.5 : 0)) * 6), 0, 2);
    return { side: near ? "player" : "cpu", zone: row * 3 + clamp(Math.floor(x * 3), 0, 2) + 1 };
  }

  // All numbers below are tunable game parameters. Direct success is conditional
  // on the shot landing. Gross point value must also include what happens next.
  function evaluate({action, serve, spinSpec, band, lane, stretch, pressure, attackSkill,
    defenseSkill, signature, read, shortBall, playerHits, restricted=0}) {
    const impact=strokes[action];
    const attack = ["flick","loop","counter","reloop","finish"].includes(action);
    const deep=band===0, mid=band===1, shortTarget=band===2;
    const margin=lane===1 ? .65 : 1;
    const edge=(attackSkill-defenseSkill)*.003;
    const strong=spinSpec?.power==="strong";
    const side=Boolean(spinSpec?.side);
    const spinThreat = (strong ? .039 : 0) + (side ? .009 : 0);
    const counter=signature==="counter";
    const reloop=action==="reloop";
    const rush=reloop ? Math.max(0,pressure-.38) : 0;
    const comfort=clamp((attackSkill-65)/30,0,1);
    const attackPenalty = reloop ? .15*rush : 0;
    // Taking the ball early deprives a displaced opponent of recovery time.
    // Re-looping needs more space. A fast ball into a centred receiver can
    // jam the crossover between their two sides.
    const timing = action==="counter" ? clamp(1-Math.abs(pressure-.435)/.235,0,1) * clamp(stretch*2.4,0,1) : 0;
    const windup = reloop ? clamp((.42-pressure)/.16,0,1) : 0;
    const touch = action==="push" && shortTarget && shortBall;
    const jam = !serve && lane===1 && (!shortTarget || touch) ? clamp(1-stretch/.18,0,1) : 0;
    const angle = !serve && lane!==1 ? Math.max(0,pressure-.50) : 0;
    // A middle lane only crowds the receiver when it actually meets their
    // current position. Deep fast balls and short touch shots leave less room.
    // The *next* hitter can avoid the angle penalty by playing down the centre.
    const overlap=lane===1 ? clamp((.17-stretch)/.12,0,1) : 0;
    const cramped=overlap*(shortTarget && shortBall ? (touch || spinSpec?.power==="none" ? .98 : .16) :
      deep ? (action==="push" ? 0 : .95) : .48);
    const angleCost=lane!==1 ? restricted*(attack ? .165 : .108) : 0;
    const positional=(playerHits ? .10 : .09)+stretch*(playerHits ? .35 : .315)+(deep ? (serve ? .039 : .057) : 0);
    const direct=clamp(positional+edge+impact.finish+(counter ? .035 : 0)-(serve ? .02 : 0)-read+
      spinThreat-attackPenalty + timing*.092+windup*.037+jam*.054+(touch ? .012 : 0), .035, .64);
    // Under pressure, keeping a short attack low costs clearance. The middle band
    // has a safer trajectory and allows either side to regain balance earlier.
    const soft = action==="block" || action==="push";
    const rawNet=(impact.risk+pressure*(attack ? .24 : soft ? .07 : .115)+(counter ? .035 : 0)+
      (80-attackSkill)*.002 + (shortTarget && attack ? .039+pressure*.05 : 0) +
      (reloop ? .35*rush-.021*comfort : 0)-timing*.036-(touch ? .008 : 0)+angle*(.20+.55*angle)+angleCost);
    const net = serve ? 0 : clamp(rawNet*margin*(mid ? .94-pressure*.16 : 1),.009,.40);
    // The far edge has little margin for depth. Strong spin adds execution cost.
    const out = serve ? clamp((deep ? .019 : .002)+(strong ? .026 : 0)+(side ? .005 : 0) +
      (strong ? Math.max(0,80-attackSkill)*.001 : 0),0,.08)
      : clamp((deep ? .005+Math.max(0,pressure-.26)*(attack ? .175 : .115) : 0) +
        (reloop ? .008+rush*.15 : 0),0,.22);
    const recovery = mid ? .50 : shortTarget && shortBall ? .39 : .32;
    const sentPressure=clamp(stretch*1.15+edge+impact.pressure-read+spinThreat*1.45+
      (deep ? .045 : shortTarget && shortBall ? .04 : 0)-attackPenalty+
      timing*.05+jam*.14+(touch ? .032 : 0),0,1);
    return {band, lane, net, out, direct, recovery, sentPressure, pressure, stretch, shortBall,
      edge, read, spinThreat, timing, windup, jam, cramped, restricted, attackSkill, defenseSkill};
  }

  function nextServer(playerScore, cpuScore) {
    const played = playerScore + cpuScore;
    const turns = played < 20 ? Math.floor(played / 2) : played - 20;
    return turns % 2 === 0 ? "player" : "cpu";
  }

  function initialState() {
    return {
      target: 5, phase: "ready", server: "player", paused: false,
      playerScore: 0, cpuScore: 0, rally: 0, pointWinner: null,
      playerX: 0.5, aiX: 0.5, ball: [0.5, 0.98], flight: null, stroke: null, lastStroke: null,
      status: "选择落点，准备发球", lastReason: "", lastLanding: null, readHint: "",
      profiles, plan: defaultPlan, canPlan: true, decision: null, exchangePhase: "serve", pointLog: [],
      firstPlacements: { forehand: { played: 0, won: 0 }, middle: { played: 0, won: 0 }, backhand: { played: 0, won: 0 } },
      serveAction: null, serveSpin:null, pinnedSpin:null, receivePosition: 0, events:[], currentSequence:[]
    };
  }

  function create({ onChange = () => {}, onSound = () => {}, random = Math.random, storage = browserStorage(), trace = true, [forkKey]:fork = null } = {}) {
    const character = createCharacter(storage);
    const library = globalThis.PingPlaybook.create(storage);
    const computer = globalThis.PingOpponent;
    const tuning = computer.createSettings(storage);
    let state = initialState();
    let activeMode, lastAward = 0;
    let segments = [];
    let motion = null;
    let swingElapsed = 0;
    let afterShot = null;
    let incomingPressure = 0;
    let incoming = null;
    let openExchange = false;
    let opponent;
    let targeted = false;
    let serverChanged = false;
    let pointTape=[];
    if (trace) {
      const source=random;
      random=()=>{const n=source();pointTape.push(n);return n;};
    }

    function cpuPreset(id) {
      if (!validChoice("cpu", id)) return null;
      const original = isClassic(id) ? classics[id].ratings : profiles.cpu;
      return { original, settings: tuning.get(id, original), rival: playerRatings(state.builder) };
    }

    function configureOpponent(options, id = state.builder.cpuMode) {
      if (!state.builder.editable || !validChoice("cpu", id)) return false;
      const { original } = cpuPreset(id);
      if (!tuning.save(id, original, options)) return false;
      character.edit("cpu", id);
      syncCharacter();
      notify();
      return true;
    }

    function syncCharacter() {
      const editable = !state.paused && (state.phase === "ready" || state.phase === "over");
      state.builder = character.snapshot(editable, lastAward);
      if (state.phase === "ready" || state.phase === "over") {
        state.playbook = library.get(state.builder.mode);
        const { settings, original } = cpuPreset(state.builder.cpuMode);
        state.cpuSettings = settings;
        state.cpuAdjusted = traits.some(key => settings.ratings[key] !== original[key]);
        state.tuningSaved = tuning.persistent && state.builder.saveStatus === "local";
      }
      if (state.phase === "ready") {
        const { mode, cpuMode } = state.builder;
        if (state.competitors?.player.id !== mode) {
          const preset = isClassic(mode) ? classics[mode].plan : defaultPlan;
          state.plan = Object.freeze({ ...preset, cadence: state.plan.cadence });
          state.serveAction = null;
          state.serveSpin = null;
          state.pinnedSpin = null;
        }
        activeMode = mode;
        state.competitors = Object.freeze({ player: competitor("player", mode), cpu: competitor("cpu", cpuMode) });
        state.profiles = Object.freeze({
          player: playerRatings(state.builder),
          cpu: state.cpuSettings.ratings
        });
        state.matchSettings = state.cpuSettings;
        state.matchAdjusted = state.cpuAdjusted;
        opponent = computer.createMatch(state.matchSettings, state.profiles.player, classics[cpuMode]?.plan);
        state.scouting = opponent.snapshot();
        state.advice = computer.assess(state.profiles.player, state.profiles.cpu, classics[mode]?.plan);
      }
    }

    function editCharacter(side, key, value) {
      if (!state.builder.editable) return false;
      const valid = character.edit(side, key, value);
      syncCharacter();
      notify();
      return valid;
    }

    function setCompetitor(side, id) {
      return validChoice(side, id) && editCharacter(side, id);
    }

    if (!fork) syncCharacter();
    else {
      // Restore only things with an effect inside one point. Starting with 0–0
      // isolates this experiment from end-of-game rewards and match history.
      Object.assign(state,fork.view);
      state.ball=fork.view.ball.slice();
      state.pointLog=fork.view.pointLog.slice();
      activeMode=state.competitors.player.id;
      opponent=computer.createMatch(state.matchSettings,state.profiles.player,
        classics[state.competitors.cpu.id]?.plan,fork.other);
      state.scouting=opponent.snapshot();
      incoming=fork.incoming;
      incomingPressure=fork.pressure;
      openExchange=fork.open;
      state.builder=character.snapshot(false,0);
      if (state.phase==="player") state.decision=resolveStroke("player",state.rally+1);
    }

    function planningWindow() {
      return state.phase === "ready" || (state.phase === "between" &&
        (state.plan.cadence === "point" || (state.plan.cadence === "serve" && serverChanged)));
    }

    function setPlan(patch) {
      if (state.paused || !state.canPlan || !patch || typeof patch !== "object" || Array.isArray(patch)) return false;
      const entries = Object.entries(patch);
      if (!entries.every(([key, value]) => Object.hasOwn(planChoices, key) && planChoices[key].includes(value))) return false;
      if (entries.some(([key, value]) => state.plan[key] !== value)) {
        if (patch.opening && patch.opening !== state.plan.opening) {
          state.serveAction = state.serveSpin = state.pinnedSpin = null;
        }
        state.plan = Object.freeze({ ...state.plan, ...patch });
        state.canPlan = planningWindow();
        notify();
      }
      return true;
    }

    function setFallbacks(patch) {
      if (state.paused || !state.canPlan || !library.setRules(activeMode, patch)) return false;
      state.playbook = library.get(activeMode);
      notify();
      return true;
    }

    function setFallback(context, action) {
      return typeof context === "string" && setFallbacks({ [context]: action });
    }

    function notify() {
      onChange(state);
    }

    function finishPoint(winner, reason) {
      const guard = state.server === "player" ? Math.sign(state.scouting.offset) : state.receivePosition;
      // Count a point once, by the first actual human landing (serve or receive).
      // The opponent's handedness determines the corner, even if they pivot later.
      const first = state.pointLog.find(shot => shot.side === "player");
      if (first?.zone) {
        const lane = (first.zone - 1) % 3;
        const region = lane === 1 ? "middle" : naturalHand("cpu", state.competitors.cpu.handedness, lane / 2);
        const totals = state.firstPlacements[region];
        totals.played++;
        if (winner === "player") totals.won++;
      }
      library.record(activeMode, {
        playerId: activeMode, cpuId: state.competitors.cpu.id, server: state.server,
        guard,
        winner, shots: state.pointLog.map(shot => ({ ...shot }))
      });
      state.playbook = library.get(activeMode);
      state.decision = null;
      state[winner === "player" ? "playerScore" : "cpuScore"] += 1;
      if (trace) {
        state.events.push({
          index:state.playerScore+state.cpuScore, score:[state.playerScore,state.cpuScore], server:state.server,
          winner,reason,guard,forecast:state.server==="player" ? state.scouting.forecast : null,
          memory:state.scouting.playerServes, tempo:state.scouting.tempo, wing:state.scouting.wing,
          plan:state.plan,pinnedSpin:state.pinnedSpin,shots:state.currentSequence
        });
      }
      state.pointWinner = winner;
      const leadingScore = Math.max(state.playerScore, state.cpuScore);
      const margin = Math.abs(state.playerScore - state.cpuScore);
      const over = leadingScore >= 11 && margin >= 2;
      opponent.finishPoint(winner, state.rally, state.pointLog[0], targeted, over, guard);
      state.scouting = opponent.snapshot();
      state.phase = over ? "over" : "between";
      if (over) {
        if (activeMode === "custom") lastAward = character.award();
        else character.refresh();
        syncCharacter();
      }
      state.status = over
        ? (winner === "player" ? "比赛结束，你赢了！" : "比赛结束，电脑获胜")
        : reason;
      state.lastReason = reason;
      const upcoming = nextServer(state.playerScore, state.cpuScore);
      serverChanged = state.server !== upcoming;
      state.server = upcoming;
      state.receivePosition = 0;
      state.serveAction = null;
      state.serveSpin = null;
      if (!over) {
        state.aiX = 0.5 + (upcoming === "player" ? state.scouting.offset : 0);
        state.playerX = 0.5;
        state.ball = [0.5, upcoming === "player" ? 0.98 : 0.02];
      }
      state.canPlan = planningWindow();
      state.readHint = "";
      if (!over && upcoming === "player" && state.scouting.offset) {
        const side = state.scouting.offset < 0 ? "左" : "右";
        state.readHint = (state.scouting.forecast.conditional ? "电脑在看先后顺序" : "最近 " + state.scouting.playerServes.length + " 次发球") +
          " · 电脑偏" + side + "准备。";
      }
      onSound(over ? "match" : "point");
      notify();
    }

    // Each segment starts and ends at a contact. Serves include a bounce on both halves.
    function startSegment() {
      const segment = segments.shift();
      motion = {
        ...segment,
        elapsed: 0,
        initialAI: state.aiX,
        initialPlayer: state.playerX
      };
      state.flight = {
        from: [...state.ball], to: segment.to, progress: 0, kind: segment.kind, curve:segment.curve || 0
      };
    }

    function launch(path, status, stroke, done) {
      state.phase = "cpu";
      state.canPlan = false;
      state.status = status;
      segments = path;
      afterShot = done;
      swingElapsed = 0;
      const [contactX, contactV] = state.ball;
      state.stroke = {
        ...stroke, progress: 0, contactX, contactV
      };
      notify();
    }

    function resolveStroke(side, number, manual = null) {
      const playerHits = side === "player";
      let intent;
      if (playerHits) {
        if (number === 1) intent = state.plan.opening;
        else if (!openExchange && number === 2) intent = state.plan.receive;
        else if (!openExchange && number === 3 && !incoming?.attacking) intent = state.plan.third;
        else intent = state.plan.rally;
      } else {
        const hand = naturalHand("cpu", state.competitors.cpu.handedness, state.aiX);
        intent = opponent.intent({ number, incoming, pressure: incomingPressure, hand, random });
      }
      const resolved = globalThis.PingExchange.resolve({
        number, incoming, intent, exchange: openExchange, fallback: playerHits ? state.playbook.rules : {}, manual
      });
      if (number !== 1) {
        if (!playerHits && resolved.context === "attacked" && resolved.action === "counter" &&
            resolved.options.includes("reloop") && incomingPressure < 0.32 && state.profiles.cpu.topspin >= 78) {
          resolved.action="reloop"; resolved.label=globalThis.PingExchange.labels.reloop;
          resolved.reason="电脑来得及引拍，选择反拉。";
        }
        return Object.freeze({ side,number,...resolved,pressure:incomingPressure,restricted:incoming?.cramped||0,
          fromShort:Boolean(incoming?.short),fromSpin:incoming?.spinId || incoming?.spin });
      }
      const plannedSpin = Spin.get(state.pinnedSpin) || Spin.base(resolved.planned);
      const pick = playerHits ? Spin.get(state.serveSpin) || (manual ? Spin.base(resolved.action) : plannedSpin)
        : Spin.pick(state.matchSettings.servePool,resolved.planned,random);
      return Object.freeze({side, number,...resolved,action:pick.action, spinId:pick.id,
        label:"发"+pick.label+"球", style:pick.spin==="backspin"?"short":pick.spin==="topspin"?"long":"flat",
        planned:playerHits?plannedSpin.action:resolved.planned,manual:playerHits && pick.id!==plannedSpin.id});
    }

    function playerTurn() {
      if (state.phase === "player") return state.decision;
      if ((state.phase === "ready" || state.phase === "between") && state.server === "player") {
        return resolveStroke("player", 1, state.serveAction);
      }
      return null;
    }

    function chooseShot(action) {
      const turn = playerTurn();
      if (state.paused || !turn || !turn.options.includes(action)) return false;
      if (turn.number === 1) {
        state.serveAction = action;
        state.serveSpin = Spin.base(action).id;
      } else {
        state.decision = resolveStroke("player", turn.number, action);
        state.exchangePhase = state.decision.phase;
        state.status = receiveStatus();
      }
      notify();
      return true;
    }

    function setServeSpin(id) {
      const pick=Spin.get(id);
      if (!pick || state.paused || playerTurn()?.number!==1) return false;
      state.serveAction=pick.action;
      state.serveSpin=pick.id;
      notify();
      return true;
    }

    function pinServeSpin(id) {
      if (!state.canPlan || state.paused || (id!==null && !Spin.get(id))) return false;
      state.pinnedSpin=id;
      state.serveAction=state.serveSpin=null;
      notify();
      return true;
    }

    function receiveStatus() {
      const length = incoming.short ? "台内" : "出台";
      const spin = Spin.get(incoming.spinId)?.label || (incoming.spin === "backspin" ? "下旋" : "上旋");
      return length + spin + " · 准备" + state.decision.label;
    }

    function setReceivePosition(position) {
      if (state.phase !== "between" || state.server !== "cpu" || state.paused ||
        ![-1, 0, 1].includes(position)) return false;
      state.receivePosition = position;
      state.playerX = 0.5 + position * 0.125;
      notify();
      return true;
    }

    function playStroke(hitter, serve) {
      const playerHits = hitter === "player";
      const receiver = playerHits ? "cpu" : "player";
      const actor = playerHits ? "你" : "电脑";
      const number = state.rally + 1;
      const decision = state.decision?.side === hitter && state.decision.number === number
        ? state.decision : resolveStroke(hitter, number, playerHits && serve ? state.serveAction : null);
      const offset=pointTape.length;
      state.decision = decision;
      state.exchangePhase = decision.phase;
      const { action, style } = decision;
      const impact = strokes[action];
      const attack = style === "attack";
      const spinSpec = serve ? Spin.get(decision.spinId) : null;
      const spin = spinSpec?.spin || impact.spin;
      const lateral = serve ? Spin.turn(spinSpec, playerHits) : 0;
      const control = spin === "backspin";
      const col = (state.target - 1) % 3;
      const row = Math.floor((state.target - 1) / 3);
      const read = playerHits && serve ? opponent.readBonus(spinSpec.id, col) : 0;
      const senderX = playerHits ? state.playerX : state.aiX;
      const receiverX = playerHits ? state.aiX : state.playerX;
      // The chosen sector is authoritative. Style adjusts length within that sector.
      const [x, depth] = playerHits ? [
        (col + 0.5) / 3 + (random() - 0.5) * 0.055,
        (row + 0.5) / 6 + (control ? 0.034 : attack ? -0.034 : 0) + (random() - 0.5) * 0.023
      ] : opponent.placement(style, state.playerX, state.competitors.player.handedness, serve, random,
        senderX, incomingPressure, incoming?.cramped||0);
      const band = playerHits ? row : clamp(Math.floor((1-depth)*6),0,2);
      const lane = clamp(Math.floor(x*3),0,2);
      const stretch = Math.abs(clamp(x+lateral,.04,.96) - receiverX);
      const bounce = serve ? Spin.secondBounce(spinSpec,depth,playerHits) : null;
      const shortBall = serve ? bounce.short : Math.abs(depth - 0.5) < 1 / 6;
      const model = state.competitors[hitter];
      const stroke = { ...decision, serve, handedness: model.handedness,
        hand: naturalHand(hitter, model.handedness, senderX), signature: null };
      const specialty = isClassic(model.id) ? classics[model.id].signature : null;
      if (stroke.hand === "backhand" && attack && action !== "flick") {
        if (specialty === "pivot" && !incoming?.short && Math.abs(senderX - 0.5) <= 0.37 && incomingPressure < 0.78) {
          stroke.hand = "forehand";
          stroke.signature = "pivot";
        } else if (specialty === "counter" && action !== "finish" && (incoming?.attacking || !incoming?.short) && incomingPressure < 0.85) {
          stroke.signature = "counter";
        }
      }
      const attackSkill = skill(state.profiles[hitter], stroke.hand, serve ? shortBall : incoming?.short, spin);
      const defenseHand = naturalHand(receiver, state.competitors[receiver].handedness, x);
      const defenseSkill = skill(state.profiles[receiver], defenseHand, shortBall, spin);
      const counter = stroke.signature === "counter";
      const metrics=evaluate({action,serve,spinSpec,band,lane,stretch,pressure:incomingPressure,attackSkill,
        defenseSkill,signature:stroke.signature,read,shortBall,playerHits,restricted:incoming?.cramped||0});
      const hitRoll = random();
      // Keep the original number of random draws. For serves the same uniform
      // variate partitions ace / fault / return into disjoint intervals.
      const missed = hitRoll < metrics.direct * (serve ? 1-metrics.out : 1);
      const errorRoll = serve ? 0 : random();
      const netError = !serve && errorRoll < metrics.net;
      const outError = serve ? !missed && hitRoll < metrics.direct*(1-metrics.out)+metrics.out
        : !netError && errorRoll < metrics.net + metrics.out;
      stroke.metrics=metrics;
      stroke.projected=bounce?.projection ?? null;
      stroke.fault=netError ? "net" : outError ? "out" : null;
      stroke.target=playerHits ? state.target : zoneAt(x,depth).zone;
      if (trace && playerHits) {
        const {target,server,rally,profiles,competitors,matchSettings,plan,pinnedSpin,playerX,aiX}=state;
        practiceFrames.set(metrics,{
          view:{phase:serve?"ready":"player", target,server,rally,profiles,competitors,matchSettings,plan,
            pinnedSpin,playerX,aiX,playbook:{rules:{...state.playbook.rules}},pointLog:state.pointLog.slice(),ball:state.ball.slice()},
          other:opponent.saveForPractice(),incoming,pressure:incomingPressure,open:openExchange,
          tape:pointTape,offset,options:decision.options.slice()
        });
      }
      const hand = stroke.hand === "forehand" ? "正手" : "反手";
      const label = actor + (stroke.signature === "pivot" ? "侧身正手" + decision.label :
        counter && action!=="reloop" ? "反手快撕" : hand + decision.label);
      const path = [];
      const positionAt = (receiver, sender) =>
        playerHits ? { ai: receiver, player: sender } : { ai: sender, player: receiver };
      if (serve) {
        path.push({
          to: [mix(senderX, x, 0.3), playerHits ? (shortBall ? 0.64 : 0.82) : (shortBall ? 0.36 : 0.18)],
          duration: 290, kind: "serve-first", bounce: true,
          ...positionAt(receiverX, senderX)
        });
      }
      if (outError) {
        path.push({to:[clamp(x+lateral,0,1),playerHits?-.055:1.055], kind:"long-miss",duration:620,
          curve:-lateral*.4,...positionAt(mix(receiverX,x,.52),senderX)});
        launch(path,label,stroke,()=>finishPoint(receiver,label+"出界"+(playerHits?"，电脑得分":"，你得分")));
        return;
      }
      if (netError) {
        path.push({
          to: [mix(senderX, x, 0.64), playerHits ? 0.515 : 0.485], kind: "miss", duration: 465,
          ...positionAt(mix(receiverX, x, 0.35), senderX)
        });
        const cause = action === "finish" ? "冲杀触网" : attack ? "抢攻触网" : "回球触网";
        launch(path, label, stroke, () => finishPoint(receiver, actor + hand + cause + (playerHits ? "，电脑得分" : "，你得分")));
        return;
      }

      // Both paddles drift back toward the middle after striking. A stretched
      // receiver arrives late and leaves more of the opposite corner exposed.
      const landing = [x, depth];
      const contactX = clamp(x + (x - senderX) * 0.11 + lateral, 0.04, 0.96);
      const reach = missed ? 0.56 : 1;
      // Stepping around the backhand to pivot delays recovery toward the open forehand side.
      const guard = stroke.signature === "pivot" ? clamp(senderX + (senderX < 0.5 ? -0.07 : 0.07), 0.04, 0.96)
                                                 : mix(senderX, 0.5, metrics.recovery);
      path.push({
        to: landing, duration: (serve ? 515 : 575) * (counter ? 0.69 : impact.pace), kind: serve ? "serve" : "rally",
        bounce: true, opponentBounce: true,curve:-lateral*.52, ...positionAt(mix(receiverX, contactX, reach * 0.66), guard)
      });
      path.push({
        to: [contactX, serve && shortBall ? mix(depth,bounce.projection,.76) : playerHits ? .015 : .985],
        duration: 170 + (playerHits ? depth : 1 - depth) * 370,
        kind: "rebound", ...positionAt(mix(receiverX, contactX, reach), guard)
      });

      const targetName = playerHits ? state.target : zoneAt(x, depth).zone;
      const status = label + " · " + targetName + " 区";
      launch(path, status, stroke, () => {
        if (missed) {
          if (serve) {
            const lane = ["左侧", "中路", "右侧"][Math.floor(x * 3)];
            const length = shortBall ? "台内" : (playerHits ? depth < 1/6 : depth >= 5/6) ? "底线" : "出台";
            finishPoint(hitter, actor + "发球直接得分 · " + lane + length);
            return;
          }
          const cause = stretch > 0.43 ? "打向空当" : shortBall ? "落在近网" : "压住" + targetName + "区";
          finishPoint(hitter, label + "，" + cause + (playerHits ? "，你得分" : "，电脑得分"));
        } else {
          incomingPressure = metrics.sentPressure;
          incoming = { spin, spinId:spinSpec?.id, short: shortBall, pressure: incomingPressure, cramped:metrics.cramped,
            attacking: attack || (action === "drive" && stretch > 0.38), action };
          state.decision = resolveStroke(receiver, state.rally + 1);
          state.exchangePhase = state.decision.phase;
          if (playerHits) playStroke("cpu", false);
          else {
            state.phase = "player";
            state.status = receiveStatus();
            notify();
          }
        }
      });
    }

    function act() {
      if (state.paused) return;
      if (state.phase === "ready" || state.phase === "between") {
        if (state.phase === "ready") state.builder = character.snapshot(false, 0);
        state.rally = 0;
        targeted = false;
        state.pointWinner = null;
        state.lastLanding = null;
        state.readHint = "";
        state.aiX = 0.5 + (state.server === "player" ? state.scouting.offset : 0);
        state.playerX = 0.5 + state.receivePosition * 0.125;
        incomingPressure = 0;
        incoming = null;
        openExchange = false;
        state.pointLog = [];
        state.currentSequence = [];
        pointTape=[];
        state.lastStroke = null;
        state.decision = null;
        state.exchangePhase = "serve";
        state.ball = [0.5, state.server === "player" ? 0.98 : 0.02];
        playStroke(state.server, true);
      } else if (state.phase === "player") {
        playStroke("player", false);
      }
    }

    function advance(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || state.paused) return;
      let remaining = ms;
      while ((motion || state.stroke) && remaining > 0 && !state.paused) {
        if (!motion) {
          const step = Math.min(remaining, contactTime - swingElapsed);
          remaining -= step;
          swingElapsed += step;
          state.stroke.progress = swingElapsed / swingDuration;
          if (swingElapsed < contactTime) break;
          state.lastStroke = Object.freeze({ ...state.stroke });
          state.rally += 1;
          if (state.stroke.phase === "rally") openExchange = true;
          if (state.pointLog.length < 12) {
            const { number, side, context, action } = state.lastStroke;
            const entry = { number, side, context, action, zone: null };
            if (state.lastStroke.spinId) entry.spinId=state.lastStroke.spinId;
            state.pointLog.push(entry);
          }
          if (trace) {
            const x=state.lastStroke;
            state.currentSequence.push({number:x.number,side:x.side,context:x.context,action:x.action,
              spinId:x.spinId||null,planned:x.planned,manual:x.manual,usedFallback:x.usedFallback,
              target:x.target, zone:null, fault:x.fault, metrics:x.metrics, projected:x.projected, hand:x.hand});
          }
          startSegment();
          onSound("hit");
          notify();
          continue;
        }
        const step = Math.min(remaining, motion.duration - motion.elapsed);
        remaining -= step;
        if (state.stroke) {
          swingElapsed += step;
          if (swingElapsed >= swingDuration) state.stroke = null;
          else state.stroke.progress = swingElapsed / swingDuration;
        }
        motion.elapsed += step;
        const p = motion.elapsed / motion.duration;
        const eased = p * (2 - p);
        state.flight.progress = p;
        state.aiX = mix(motion.initialAI, motion.ai, eased);
        state.playerX = mix(motion.initialPlayer, motion.player, eased);
        if (p < 1) break;
        state.ball = motion.to;
        if (motion.bounce) {
          state.lastLanding = zoneAt(...motion.to);
          if (motion.opponentBounce && state.lastStroke.side === "cpu" && (state.lastLanding.zone - 1) % 3 !== 1) {
            const hand = naturalHand("player", state.competitors.player.handedness, motion.to[0]);
            if (hand === state.scouting.wing) targeted = true;
          }
          if (motion.opponentBounce && state.rally <= state.pointLog.length) {
            state.pointLog[state.rally - 1].zone = state.lastLanding.zone;
          }
          if (trace && motion.opponentBounce) state.currentSequence[state.rally-1].zone=state.lastLanding.zone;
          onSound("bounce");
          notify();
        }
        state.flight = null;
        motion = null;
        if (segments.length) {
          startSegment();
        } else {
          const done = afterShot;
          afterShot = null;
          done();
        }
      }
    }

    function reset() {
      motion = null;
      swingElapsed = 0;
      afterShot = null;
      segments = [];
      incomingPressure = 0;
      incoming = null;
      openExchange = false;
      serverChanged = false;
      lastAward = 0;
      character.refresh();
      const cadence = state.plan.cadence;
      state = initialState();
      state.plan = Object.freeze({ ...defaultPlan, cadence });
      syncCharacter();
      notify();
    }

    return {
      getState: () => state, act, advance, reset, setPlan, setFallback, setFallbacks, setCompetitor,
      cpuPreset, configureOpponent, playerTurn, chooseShot, setReceivePosition, setServeSpin, pinServeSpin,
      setCharacterMode(mode) {
        return setCompetitor("player", mode);
      },
      setRating(key, value) {
        return editCharacter(null, key, value);
      },
      setTarget(n) {
        if (!Number.isInteger(n) || n < 1 || n > 9 || state.target === n ||
            state.paused || state.phase === "over") return;
        state.target = n;
        notify();
      },
      setPaused(value) {
        if (state.phase === "over" || state.paused === Boolean(value)) return;
        state.paused = Boolean(value);
        syncCharacter();
        notify();
      }
    };
  }

  // A replay starts immediately before the chosen contact. Subsequent decisions
  // use the plan and legal overrides, not the recorded opponent's response.
  function tryPoint(shot,{random, target=shot.target, action=shot.action, spinId=shot.spinId, follow="center",
    recorded=null}={}) {
    const frame=practiceFrames.get(shot.metrics);
    if (!frame || !Number.isInteger(target) || target<1 || target>9) throw Error("无可用的击球快照");
    if (recorded) {
      let i=frame.offset;
      random=()=>{if (i>=frame.tape.length) throw Error("回放随机序列不足");return frame.tape[i++];};
    }
    if (typeof random!=="function") throw Error("请提供模拟随机源");
    const branch=create({[forkKey]:frame, storage:null,trace:false,random});
    const s=branch.getState();
    branch.setTarget(target);
    const ok=shot.number===1 ? branch.setServeSpin(spinId) : branch.chooseShot(action);
    if (!ok) throw Error("这板不能使用所选打法");
    branch.act();
    const first=s.stroke;
    let steps=0;
    while (s.phase!=="between" && s.phase!=="over") {
      if (++steps>800) throw Error("模拟回合过长");
      if (s.phase==="player") {
        if (recorded) {
          const played=recorded[s.rally];
          if (!played || played.side!=="player" || !branch.chooseShot(played.action)) throw Error("回放决策不一致");
          branch.setTarget(played.target);
        } else {
          const wide=s.aiX>.5?1:3;
          branch.setTarget(follow==="vacant" ? wide : follow==="midWide" ? wide+3 : 5);
        }
        branch.act();
      } else branch.advance(100000);
    }
    const won=s.pointWinner==="player";
    return {won, direct:won && s.rally===shot.number, fault:first.fault, rally:s.rally,
      reply:s.pointLog[shot.number]?.action || null, final:s.lastReason, metrics:first.metrics};
  }

  function alternatives(shot) {
    return practiceFrames.get(shot?.metrics)?.options.slice() || [];
  }
  globalThis.PingGame = { create, evaluate, tryPoint, alternatives };
})();
