(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const { skills, classics } = window.PingPlayers;
  const { tempoNames, handNames, memoryChoices, reviewChoices, assess, defaults } = window.PingOpponent;
  const shotNames = window.PingExchange.shortLabels;
  const shotNotes = {
    serveBack: "发近网短球，可选 7–9 区。", serveTop: "想偷袭底线，可选 1–3 区。",
    push: "放慢节奏，等下一板机会。", flick: "台内抢先上手，注意失误风险。",
    loop: "主动拉起，给下一拍创造空间。", block: "借力挡回，优先保证上台。",
    counter: "抢在对手还原前反击，风险较高。", drive: "借力快带，衔接下一板。",
    reloop: "有空间时加转反攻，受压强行反拉容易失误。",
    finish: "来球较弱，冲杀更快，触网风险也更高。"
  };

  function mountTurn(game) {
    const picker = byId("turn-picker");
    const name = byId("turn-name");
    const mode = byId("turn-mode");
    const options = picker.querySelector(".turn-options");
    const detail = byId("turn-detail");
    const panel = byId("spin-panel"), power=byId("spin-power"),vertical=byId("spin-vertical"),
      lateral=byId("spin-lateral"), pin=byId("pin-serve");
    let lastGroup;

    for (const select of [power,vertical,lateral]) select.addEventListener("change",()=>{
      if (vertical.value==="side" && lateral.value==="none") lateral.value="left";
      const choice=PingSpin.make(power.value,vertical.value,lateral.value);
      if (choice) game.setServeSpin(choice.id);
    });
    pin.addEventListener("click",()=>{
      const turn=game.playerTurn();
      if (turn?.number===1) game.pinServeSpin(turn.spinId===game.getState().pinnedSpin ? null : turn.spinId);
    });
    function drawServe(state,turn) {
      const pick=PingSpin.get(turn.spinId);
      power.value=pick.power;
      if (pick.power!=="none") {
        vertical.value=pick.vertical;
        lateral.value=pick.lateral;
      }
      lateral.querySelector('[value="none"]').disabled=vertical.value==="side";
      vertical.disabled=lateral.disabled=state.paused || pick.power==="none";
      power.disabled=state.paused;
      const saved=turn.spinId===state.pinnedSpin;
      pin.disabled=!state.canPlan || state.paused;
      pin.textContent=pin.disabled?"预案锁定":saved?"取消固定":"设为预案";
      pin.title=pin.disabled?"调整时机限制预案修改，仍可临时改发":"仅在本局保留";
      byId("spin-name").textContent=pick.label+" · "+PingSpin.preview(pick,state.target);
      detail.textContent=pick.power==="none" ? "中段也能留短。留意对手抢挑。"
        : pick.power==="strong" ? "转得更强，自己也更容易发出界。"
          : pick.side ? "侧旋改变弹起后的横向线路。" : "可叠加侧旋，或改发不转。";
    }

    function showOptions(items, selected, disabled, receive) {
      const key = items.join("/");
      if (key !== lastGroup) {
        lastGroup = key;
        options.replaceChildren(...items.map(item => {
          const button = document.createElement("button");
          button.type = "button";
          button.value = String(item);
          if (receive) {
            button.textContent = ["靠左", "居中", "靠右"][item + 1];
            button.addEventListener("click", () => game.setReceivePosition(item));
          } else {
            button.textContent = shotNames[item];
            button.title = window.PingExchange.labels[item] + " · " + shotNotes[item];
            button.addEventListener("click", () => game.chooseShot(item));
          }
          return button;
        }));
      }
      for (const button of options.children) {
        button.disabled = disabled;
        button.setAttribute("aria-pressed", String(button.value === String(selected)));
      }
    }

    return state => {
      const turn = game.playerTurn();
      const serving = turn?.number===1;
      panel.hidden=!serving;
      options.hidden=serving;
      picker.classList.toggle("is-serving",serving);
      if (turn) {
        name.textContent = turn.number === 1 ? "发球旋转" : "本板打法";
        const level=turn.pressure<.32?"从容":turn.pressure<.53?"受压":"被动";
        const method=turn.manual ? "仅本板" : turn.usedFallback ? "专项应对" : "按预案";
        mode.textContent = serving ? method : level+" · "+method;
        if (serving) drawServe(state,turn);
        else {
          detail.textContent = turn.reason.startsWith("这球未出台") ? turn.reason : shotNotes[turn.action];
          showOptions(turn.options, turn.action, state.paused, false);
        }
      } else if (state.phase === "between" && state.server === "cpu") {
        name.textContent = "接发站位";
        mode.textContent = "仅本分";
        detail.textContent = state.receivePosition === 0 ? "参考电脑的发球记录，预判方向。" : "提前护住一侧，另一侧空当会变大。";
        showOptions([-1, 0, 1], state.receivePosition, state.paused, true);
      } else if (state.phase === "over") {
        name.textContent = "本局结束";
        mode.textContent = state.playerScore > state.cpuScore ? "你获胜" : "电脑获胜";
        detail.textContent = state.scouting.totalChanges
          ? "电脑变阵 " + state.scouting.totalChanges + " 次，点对局观察查看原因。"
          : "点对局观察，查看接发预判和得分分布。";
        showOptions([], null, true, false);
      } else {
        name.textContent="回合进行中";
        showOptions([],null,true,false);
        detail.textContent="等球落台，下一板有足够时间做决定。";
        for (const button of options.children) button.disabled = true;
        mode.textContent = state.paused ? "已暂停" : "击球中";
      }
    };
  }

  function mountOpponent(game) {
    const dialog = byId("opponent-dialog");
    const form = byId("opponent-form");
    const model = byId("tune-model");
    const start = byId("cpu-start");
    const memory = byId("cpu-memory");
    const review = byId("cpu-review");
    const mode = byId("cpu-read-mode"),pool=byId("cpu-serve-pool");
    for (const item of Object.values(PingSpin.catalogue)) pool.add(new Option("专项 · "+item.label,item.id));
    const note = byId("tune-note");
    const templates = [...form.querySelectorAll("[data-modifier]")];
    let preset, locked, resumeAfterClose;

    model.add(new Option("标准电脑", "standard"));
    for (const actor of Object.values(classics)) model.add(new Option(actor.name + " · " + actor.id, actor.id));
    for (const count of memoryChoices) memory.add(new Option(count ? "最近 " + count + " 次" : "关闭", count));
    for (const count of reviewChoices) {
      const name = count > 1 ? "每 " + count + " 分" : count === 1 ? "每分" : "整局固定";
      review.add(new Option(name, count));
    }

    const controls = skills.map(([key, name]) => {
      const row = document.createElement("label");
      row.className = "cpu-rating";
      const label = document.createElement("span");
      label.textContent = name;
      const input = document.createElement("input");
      input.type = "range";
      input.min = 50;
      input.max = 95;
      input.name = key;
      input.id = "cpu-" + key;
      const output = document.createElement("output");
      output.htmlFor.add(input.id);
      row.append(label, input, output);
      byId("cpu-ratings").append(row);
      return { key, input, output };
    });

    function draft() {
      const ratings = Object.fromEntries(controls.map(({ key, input }) => [key, input.valueAsNumber]));
      return { ratings, memory: Number(memory.value), review: Number(review.value), start: start.value,
        readMode:mode.value,servePool:pool.value };
    }

    function ratingFor(key, offset) {
      return Math.max(50, Math.min(95, preset.original[key] + offset));
    }

    function preview() {
      const options = draft();
      const stats = assess(options.ratings, preset.rival, classics[model.value]?.plan);
      for (const { input, output } of controls) {
        output.value = input.value;
        input.style.setProperty("--progress", (input.valueAsNumber - 50) / 45 * 100 + "%");
      }
      for (const button of templates) {
        const offset = Number(button.dataset.modifier);
        const chosen = controls.every(({ key, input }) => input.valueAsNumber === ratingFor(key, offset));
        button.setAttribute("aria-pressed", String(chosen));
      }
      const tempo = options.start === "auto" ? stats.tempo : options.start;
      const total = Object.values(options.ratings).reduce((sum, value) => sum + value, 0);
      const actor = classics[model.value];
      byId("tune-identity").textContent = (actor?.handedness === "left" ? "左手" : "右手") +
        " · " + (stats.balanced ? "正反手均衡" : handNames[stats.strong] + "见长");
      byId("tune-total").textContent = "合计 " + total + " 点";
      byId("tune-style").textContent = "开局预计 · " + tempoNames[tempo] + " · 主压" + handNames[stats.wing];
      byId("tune-reason").textContent = window.PingOpponent.baselineReason(stats);
      mode.disabled = !options.memory;
      const learn = options.memory ? "回看最近 " + options.memory + " 次有效发球。" +
        (options.readMode==="pattern" ?
          options.memory<3 ? "样本不够跟踪顺序，只统计分布。" : "上次落点有两次后续记录时，参考下一球常去哪一侧。" : "只统计各侧频次，忽略先后。")
        : "接发时不参考之前的发球。";
      let adjust = "整局沿用开局策略。";
      if (options.review === 1) adjust = "逐分复盘，同一打法连丢两分才变阵。";
      if (options.review > 1) adjust = "每 " + options.review + " 分检查一次，失分过半才考虑变阵。";
      byId("tune-learning").textContent = learn + adjust;
    }

    function populate(options) {
      for (const { key, input } of controls) input.value = options.ratings[key];
      memory.value = options.memory;
      review.value = options.review;
      start.value = options.start;
      mode.value = options.readMode;
      pool.value = options.servePool;
      preview();
    }

    function load() {
      preset = game.cpuPreset(model.value);
      populate(locked ? game.getState().matchSettings : preset.settings);
    }

    for (const button of templates) {
      button.addEventListener("click", () => {
        for (const { key, input } of controls) input.value = ratingFor(key, Number(button.dataset.modifier));
        preview();
      });
    }
    model.addEventListener("change", load);
    form.addEventListener("input", event => { if (event.target !== model) preview(); });
    form.querySelector(".restore-tune").addEventListener("click", () => populate(defaults(preset.original)));
    form.querySelector(".close-tune").addEventListener("click", () => dialog.close());
    byId("tune-cancel").addEventListener("click", () => dialog.close());
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!locked && !game.configureOpponent(draft(), model.value)) {
        note.textContent = "请检查配点，开局前可保存设置。";
        return;
      }
      dialog.close();
    });
    byId("opponent-settings").addEventListener("click", () => {
      const state = game.getState();
      locked = !state.builder.editable;
      resumeAfterClose = locked && !state.paused;
      if (resumeAfterClose) game.setPaused(true);
      model.value = state.builder.cpuMode;
      form.querySelector("fieldset").disabled = locked;
      form.querySelector(".restore-tune").hidden = locked;
      byId("tune-cancel").hidden = locked;
      byId("tune-apply").textContent = locked ? "返回比赛" : state.phase === "over" ? "下局使用" : "保存并使用";
      note.textContent = locked ? "本局已锁定。下一局开始前可调整。" :
        state.tuningSaved ? "单项 50–95 点。配点与策略按电脑球员分别保存在此浏览器。" : "单项 50–95 点。设置仅在本次游戏中保留。";
      load();
      dialog.showModal();
      dialog.scrollTop = 0;
    });
    dialog.addEventListener("close", () => {
      if (resumeAfterClose) game.setPaused(false);
      resumeAfterClose = false;
    });
  }

  function mountScouting() {
    const strip = byId("scout-strip");
    const history = strip.querySelector(".track-history");
    const label = strip.querySelector(".track-label");
    const reading = strip.querySelector(".track-reading");
    const panel = byId("match-insights");
    const title = panel.querySelector(".match-approach");
    const summary = panel.querySelector(".match-summary");
    const review = panel.querySelector(".review-list");
    const hints = panel.querySelector(".match-basis");
    const splits = panel.querySelectorAll("[data-split]");
    const reads = panel.querySelector(".match-reads");
    let lastScout;

    strip.addEventListener("click", () => {
      panel.closest("details").open = true;
      panel.focus({preventScroll: true});
      panel.scrollIntoView({block: "start"});
    });

    function makeRecord(target, zones) {
      const cells = zones.map(zone => {
        const sample = document.createElement("span");
        sample.textContent = ["左", "中", "右"][(zone - 1) % 3];
        sample.title = "第 " + zone + " 区";
        sample.dataset.lane = (zone - 1) % 3;
        return sample;
      });
      target.replaceChildren(...cells);
    }

    function renderReading(state) {
      const { scouting: scout, matchSettings: { memory } } = state;
      const playerServes = state.server === "player";
      const zones = playerServes ? scout.playerServes : scout.cpuServes;
      const position = scout.offset < 0 ? "偏左" : scout.offset > 0 ? "偏右" : "居中";
      const last = scout.reports[0];
      const change = last?.points === scout.points && last.changed ? "电脑" + last.change : "";
      if (lastScout !== scout) {
        label.textContent = playerServes ? "你的发球" : "电脑发球";
        makeRecord(history, zones.slice(-6));
        history.title = zones.length > 6 ? "这里只显示最后 6 次，点击查看完整记忆" : "从左到右由旧到新";
      }
      if (state.phase === "over") {
        label.textContent = "全局 " + scout.points + " 分";
        history.replaceChildren();
        reading.textContent = "电脑终局 · " + tempoNames[scout.tempo] + " · 主压" + handNames[scout.wing];
      } else if (state.phase === "cpu" || state.phase === "player") {
        const guard = playerServes ? Math.sign(scout.offset) : state.receivePosition;
        const receiver = playerServes ? "电脑" : "你";
        const zone = state.pointLog[0]?.zone;
        const lane = zone ? (zone - 1) % 3 - 1 : null;
        const stance = ["守左", "居中", "守右"][guard + 1];
        const result = !zone ? "等待落点" : lane === 0 ? "发到中路" : !guard ? (lane < 0 ? "发到左侧" : "发到右侧")
          : lane === guard ? "守对方向" : "球发向另一侧";
        reading.textContent = receiver + stance + " · " + result;
      } else if (playerServes) {
        if (change) reading.textContent = change;
        else if (!memory) reading.textContent = "电脑未开启发球记忆";
        else if (!zones.length) reading.textContent = "电脑会记住最近 " + memory + " 次发球";
        else if (zones.length === 1) reading.textContent = "再发一次，电脑开始预判";
        else if (scout.forecast.conditional) reading.textContent = "按顺序预判 · 电脑"+position;
        else if (!scout.offset) reading.textContent = "左右两侧次数相同";
        else {
          const lane = scout.offset < 0 ? 0 : 2;
          const count = zones.filter(zone => (zone - 1) % 3 === lane).length;
          reading.textContent = (count === zones.length ? "连续 " + count + " 次" : "近 " + zones.length + " 次有 " + count + " 次") + position;
        }
      } else {
        reading.textContent = change || (zones.length ? "可提前选接发站位" : "尚无发球记录");
      }
    }

    return state => {
      const scout = state.scouting;
      renderReading(state);
      if (lastScout === scout) return;
      lastScout = scout;
      const { memory, review: frequency } = state.matchSettings;
      title.textContent = "电脑 · " + tempoNames[scout.tempo] + " · 主压你的" + handNames[scout.wing];
      hints.textContent = "开局判断 · " + window.PingOpponent.baselineReason(scout.assessment);
      const record = ({ right, wrong }) => right + " / " + (right + wrong);
      const { player, cpu } = scout.reads;
      reads.textContent = player.right + player.wrong + cpu.right + cpu.wrong
        ? "预判正确 · 你 " + record(player) + "　电脑 " + record(cpu)
        : "提前靠边接发，看看能否守对方向。";
      reads.title = "只统计接发时提前靠边、且发球落在两侧的次数。";
      const seen = memory ? "发球记忆 " + memory + " 次 · "+(state.matchSettings.readMode==="pattern"?"也看顺序":"看分布") : "发球记忆关闭";
      let timing = "主战术整局固定";
      if (frequency) {
        timing = state.phase === "over" ? (frequency === 1 ? "逐分复盘" : "每 " + frequency + " 分复盘")
          : "再打 " + scout.untilReview + " 分复盘";
      }
      const changes = frequency && scout.points ? " · 变阵 " + scout.totalChanges + " 次" : "";
      summary.textContent = seen + " · " + timing + changes;
      makeRecord(panel.querySelector(".our-serves"), scout.playerServes);
      makeRecord(panel.querySelector(".their-serves"), scout.cpuServes);
      for (const split of splits) {
        const { player, cpu } = scout[split.dataset.split];
        const total = player + cpu;
        split.querySelector("strong").textContent = player + " ∶ " + cpu;
        split.querySelector("i").style.setProperty("--share", total ? player / total * 100 + "%" : "0%");
        split.querySelector("i").classList.toggle("empty", !total);
      }
      const rows = scout.reports.map(report => {
        const li = document.createElement("li");
        li.dataset.changed = report.changed;
        const record = document.createElement("span");
        record.textContent = "第 " + report.first + "–" + report.points + " 分 · 电脑得 " + report.wins + " 分，丢 " + report.losses + " 分";
        const change = document.createElement("strong");
        const { previous, next } = report;
        change.textContent = !report.changed ? report.change : previous.wing !== next.wing
          ? "压" + handNames[previous.wing] + " → 压" + handNames[next.wing]
          : tempoNames[previous.tempo] + " → " + tempoNames[next.tempo];
        const evidence = document.createElement("span");
        evidence.textContent = report.evidence;
        li.append(record, evidence, change);
        return li;
      });
      review.replaceChildren(...rows);
    };
  }

  function mount(game) {
    mountOpponent(game);
    const renderTurn = mountTurn(game);
    const renderScouting = mountScouting();
    return state => {
      renderTurn(state);
      renderScouting(state);
    };
  }

  window.PingMatchUI = { mount };
})();
