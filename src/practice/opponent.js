(() => {
  "use strict";

  const memoryChoices = Object.freeze([0, 2, 4, 6, 8, 12]);
  const reviewChoices = Object.freeze([0, 1, 2, 4, 6]);
  const tempoNames = Object.freeze({ early: "抢前三板", rally: "稳打相持" });
  const handNames = Object.freeze({ forehand: "正手", backhand: "反手" });
  const otherHand = hand => hand === "forehand" ? "backhand" : "forehand";
  const defaultOptions = { memory: 6, review: 4, start: "auto", readMode: "frequency", servePool:"classic" };
  const storagePrefix = "pingpong-singles:opponent:v1:";

  function defaults(ratings) {
    return Object.freeze({ ...defaultOptions, ratings });
  }

  function validate(options, original) {
    if (!options || !memoryChoices.includes(options.memory) || !reviewChoices.includes(options.review)
      || !["auto", "early", "rally"].includes(options.start)) return null;
    const readMode = options.readMode ?? defaultOptions.readMode;
    const servePool = options.servePool ?? defaultOptions.servePool;
    if (!["frequency","pattern"].includes(readMode) ||
        !(["classic","mixed"].includes(servePool) || globalThis.PingSpin?.get(servePool))) return null;
    const ratings = {};
    for (const key of Object.keys(original)) {
      const value = options.ratings?.[key];
      if (!Number.isInteger(value) || value < 50 || value > 95) return null;
      ratings[key] = value;
    }
    return Object.freeze({ memory: options.memory, review: options.review, start: options.start,readMode,servePool,
      ratings: Object.freeze(ratings) });
  }

  // Each CPU profile has its own practice settings. The published player ratings stay immutable.
  function createSettings(storage) {
    const local = new Map();
    if (typeof storage?.getItem !== "function" || typeof storage?.setItem !== "function") storage = null;
    function get(id, original) {
      if (storage) {
        let stored;
        try { stored = storage.getItem(storagePrefix + id); } catch { storage = null; }
        if (storage) {
          let data;
          try { data = JSON.parse(stored); } catch { data = null; }
          const valid = validate(data, original);
          local.set(id, valid || defaults(original));
        }
      }
      return local.get(id) || defaults(original);
    }

    function save(id, original, options) {
      const next = validate(options, original);
      if (!next) return false;
      local.set(id, next);
      if (storage) {
        try { storage.setItem(storagePrefix + id, JSON.stringify(next)); } catch { storage = null; }
      }
      return true;
    }

    return { get, save, get persistent() { return Boolean(storage); } };
  }

  // Opening strength rewards the serve, over-table touch and a finishing wing.
  // Staying in a rally also requires a dependable weaker wing and close-table transitions.
  function assess(own, rival, preset) {
    const strong = own.forehand >= own.backhand ? "forehand" : "backhand";
    const weak = otherHand(strong);
    const opening = 0.42 * own.overTable + 0.26 * own.backspin + 0.2 * own[strong] + 0.12 * own.topspin;
    const sustained = 0.35 * own[weak] + 0.32 * own.closeTable + 0.33 * own.topspin;
    const tendency = preset ? (preset.receive === "attack" ? 7 : -7) : 0;
    const tempo = opening + tendency > sustained + 1 ? "early" : "rally";
    const strongEdge = own[strong] - rival[strong];
    const weakEdge = own[weak] - rival[weak];
    // Prefer the player's strength unless the other wing gives a genuine relative advantage.
    const wing = strongEdge < 0 && weakEdge >= strongEdge + 4 ? weak : strong;
    return Object.freeze({ tempo, strong, wing, strongEdge, weakEdge,
      balanced: own.forehand === own.backhand });
  }

  function suggestedPlan(assessment) {
    if (assessment.tempo === "early") {
      return { opening: "long", receive: "attack", third: "finish", rally: "attack" };
    }
    return { opening: "short", receive: "control", third: "control", rally: "steady" };
  }

  function baselineReason(assessment) {
    const strong = handNames[assessment.strong];
    const wing = handNames[assessment.wing];
    const difference = edge => edge === 0 ? "持平" : (edge > 0 ? "领先" : "落后") + Math.abs(edge) + "点";
    if (assessment.balanced) {
      return "自身正反手均衡，先试探对方" + wing + "。";
    }
    if (assessment.strong !== assessment.wing) {
      return strong + "虽是强项，对拼却" + difference(assessment.strongEdge) + "。" +
        "换成" + wing + "对" + wing + "，" + difference(assessment.weakEdge) + "。";
    }
    return strong + "是强项，先争取打成" + strong + "对" + strong + "。";
  }

  // Only completed legal human serves can enter this window. Count transitions
  // out of the most recent lane, excluding it as an origin. Two precedents are
  // required. One pseudo-observation uses the marginal distribution as a prior.
  function readServes(serves, mode = "frequency") {
    const lanes = [0, 0, 0];
    const next = [0,0,0], styles = Object.create(null);
    const last = serves.length ? (serves[serves.length-1].zone-1)%3 : -1;
    for (let i=0;i<serves.length;i++) {
      const serve=serves[i], col=(serve.zone-1)%3;
      lanes[col]++;
      if (i && (serves[i-1].zone-1)%3 === last) next[col]++;
      styles[serve.style] = (styles[serve.style] || 0) + 1;
    }
    const count = serves.length;
    const confidence = count < 2 ? 0 : Math.min(1, count / 4);
    const precedents = next[0]+next[1]+next[2];
    const conditional = mode === "pattern" && precedents >= 2;
    const marginal = lanes.map(n=>count ? n/count : 1/3);
    const probability = conditional ? next.map((n,i)=>(n+marginal[i])/(precedents+1)) : marginal;
    const shift = confidence ? (probability[2] - probability[0]) * 0.09 * confidence : 0;
    const forecast = Object.freeze({mode, count, last, confidence, precedents, conditional,
      lanes:Object.freeze(lanes), next:Object.freeze(next), probability:Object.freeze(probability), shift});
    return {confidence, count, shift, styles, forecast};
  }

  function createMatch(options, rival, preset, checkpoint = null) {
    const assessment = assess(options.ratings, rival, preset);
    const playerServes = checkpoint ? checkpoint.serves.slice() : [];
    const cpuServes = [];
    let reading = readServes(playerServes,options.readMode);
    let tempo = checkpoint?.tempo || (options.start === "auto" ? assessment.tempo : options.start);
    let wing = checkpoint?.wing || assessment.wing;
    let points = 0;
    const block = [];
    const shortPoints = { player: 0, cpu: 0 };
    const longPoints = { player: 0, cpu: 0 };
    const reads = { player: { right: 0, wrong: 0 }, cpu: { right: 0, wrong: 0 } };
    let lastChange = null;
    let totalChanges = 0;
    const reports = [];

    function review(matchOver) {
      // A per-point review compares the last two results under this plan.
      // A single miss should never be enough to abandon it.
      if (block.length < 2) return;
      const wins = block.filter(point => point.won).length;
      const losses = block.length - wins;
      const earlyLosses = block.filter(point => !point.won && point.early).length;
      const tried = block.filter(point => point.targeted);
      const effective = tried.filter(point => point.won).length;
      const changed = !matchOver && losses > wins;
      const previous = { tempo, wing };
      let change = matchOver ? "本局结束" : "维持当前打法";
      let evidence = !losses ? "这段没有失分" : !earlyLosses ? "失分都在第 4 板及以后"
        : earlyLosses === losses ? "失分都在前三板内" : "前三板内丢了 " + earlyLosses + " 分";
      if (changed && tried.length >= 2 && effective * 2 < tried.length && lastChange !== "wing") {
        evidence = "压到你" + handNames[wing] + "的 " + tried.length + " 分里只拿下 " + effective + " 分";
        wing = otherHand(wing);
        change = "改压" + handNames[wing];
        lastChange = "wing";
      } else if (changed) {
        tempo = tempo === "early" ? "rally" : "early";
        change = "转为" + tempoNames[tempo];
        lastChange = "tempo";
      } else {
        lastChange = null;
      }
      // Preserve actual changes. Routine checks should not bury an earlier tactical decision.
      if (changed) totalChanges++;
      if (reports.length && !reports[0].changed) reports.shift();
      const first = points - block.length + 1;
      reports.unshift(Object.freeze({ first, points, wins, losses, change, evidence, changed,
        previous: Object.freeze(previous), next: Object.freeze({ tempo, wing }) }));
      if (reports.length > 12) reports.pop();
      if (options.review === 1 && !changed) block.shift();
      else block.length = 0;
    }

    function finishPoint(winner, number, serve, targeted, matchOver, guard = 0) {
      if (serve?.zone) {
        const lane = (serve.zone - 1) % 3 - 1;
        if (guard && lane) {
          const receiver = serve.side === "player" ? "cpu" : "player";
          reads[receiver][guard === lane ? "right" : "wrong"]++;
        }
        if (serve.side === "player" && options.memory) {
          const style = serve.spinId || (serve.action === "serveBack" ? "short" : serve.action === "serveTop" ? "long" : "flat");
          playerServes.push({ zone: serve.zone, style });
          if (playerServes.length > options.memory) playerServes.shift();
          reading = readServes(playerServes,options.readMode);
        } else if (serve.side === "cpu") {
          cpuServes.push(serve.zone);
          if (cpuServes.length > 6) cpuServes.shift();
        }
      }
      points++;
      const totals = number <= 3 ? shortPoints : longPoints;
      totals[winner]++;
      if (options.review) {
        block.push({ won: winner === "cpu", early: number <= 3, targeted });
        if (points % options.review === 0) review(matchOver);
      }
    }

    function readBonus(style, col) {
      if (!reading.confidence) return 0;
      return reading.confidence * (0.022 * (reading.styles[style] || 0)/reading.count +
        0.035 * reading.forecast.probability[col]);
    }

    function intent({ number, incoming, pressure, hand, random }) {
      const early = tempo === "early";
      if (number === 1) {
        const favorsTouch = options.ratings.overTable >= 82 && options.ratings.backspin >= 80;
        const shortChance = early ? (favorsTouch ? 0.58 : 0.24) : 0.79;
        return random() < shortChance ? "short" : "long";
      }
      const favored = hand === wing;
      const touch = incoming.short ? options.ratings.overTable : options.ratings.closeTable;
      const skill = (options.ratings[hand] + touch - 150) / 220;
      const ready = pressure < 0.4 + skill + (favored ? 0.07 : -0.05) + (early ? 0.045 : 0);
      const opportunity = globalThis.PingExchange.canFinish(number, incoming);
      if (ready && opportunity && (early && number <= 3 || favored && number >= 5)) return "finish";
      if (incoming.attacking) return ready && (early || favored) ? "attack" : "steady";
      if (number <= 3) {
        if (early && ready) return "attack";
        if (number === 3 && favored && ready && !incoming.short) return "attack";
        return "control";
      }
      if (incoming.short && !early && number < 6) return "control";
      return ready && (early || favored || number >= 6) ? "attack" : "steady";
    }

    function placement(style, playerX, playerHand, serve, random, contactX = 0.5, pressure = 0, cramped = 0) {
      // A serve is committed independently of the player's preselected receive position.
      const targetRight = (wing === "forehand") === (playerHand === "right");
      const openRight = playerX < 0.5;
      const pulledWide = !serve && Math.abs(playerX - 0.5) > 0.14;
      // A pressured wide return is likelier to travel diagonally. The sender can
      // set up the next ball, but a change down the line is always possible.
      const wideContact = !serve && Math.abs(contactX - 0.5) > 0.19;
      const crossWeight = wideContact ? Math.min(0.65, 0.12 + 0.55 * pressure +
        (80 - options.ratings.closeTable) * 0.0025 + (tempo === "rally" ? 0.05 : 0)) : 0;
      const diagonalMatchesPlan = (contactX < 0.5) === targetRight;
      const followPlan = 0.78 * (1 - crossWeight) + (diagonalMatchesPlan ? crossWeight : 0);
      const right = pulledWide && random() < 0.6 ? openRight : random() < followPlan ? targetRight : !targetRight;
      // When the forehand/backhand crossover is jammed, use a safer angle more often.
      const wide = random() < (tempo === "early" ? 0.82 : 0.69) * (1-.58*cramped);
      const x = wide ? (right ? 0.77 + random() * 0.15 : 0.08 + random() * 0.15) : 0.25 + random() * 0.5;
      const short = style === "short" || (style === "flat" && random() < .70) || (style === "control" && random() < 0.65);
      return [x, short ? 0.54 + random() * 0.1 : 0.68 + random() * 0.25];
    }

    function snapshot() {
      return Object.freeze({
        assessment, tempo, wing, points, totalChanges,
        shortPoints: Object.freeze({ ...shortPoints }), longPoints: Object.freeze({ ...longPoints }),
        reads: Object.freeze({ player: Object.freeze({ ...reads.player }), cpu: Object.freeze({ ...reads.cpu }) }),
        untilReview: options.review ? Math.max(2, options.review) - block.length : 0,
        reports: Object.freeze([...reports]), offset: reading.shift, forecast:reading.forecast,
        playerServes: Object.freeze(playerServes.map(serve => serve.zone)),
        cpuServes: Object.freeze([...cpuServes])
      });
    }

    function saveForPractice() {
      return {tempo,wing,serves:playerServes.slice()};
    }
    return { snapshot, readBonus, finishPoint, intent, placement,saveForPractice };
  }

  globalThis.PingOpponent = Object.freeze({
    memoryChoices, reviewChoices, tempoNames, handNames, defaults, createSettings, createMatch,
    assess, suggestedPlan, baselineReason,
    forecast(zones,mode="frequency") {
      if (!Array.isArray(zones) || zones.length>12 || !["frequency","pattern"].includes(mode) ||
          !zones.every(zone=>Number.isInteger(zone)&&zone>=1&&zone<=9)) return null;
      return readServes(zones.map(zone=>({zone,style:"demo"})),mode).forecast;
    }
  });
})();
