(() => {
  "use strict";

  const settings = [
    { key: "opening", label: "第一板 · 发球", options: { short: "下旋控制", long: "上旋抢先" } },
    { key: "receive", label: "接发偏好 · 来球合适时", options: { control: "控制接发", attack: "主动抢攻" } },
    { key: "third", label: "发球后第三板偏好", options: { attack: "第三板抢攻", control: "控制过渡", finish: "弱球冲杀" } },
    { key: "rally", label: "进入相持后的偏好", options: { steady: "稳健相持", attack: "持续进攻" } },
    { key: "cadence", label: "战术调整时机", options: { point: "每分之间", serve: "发球权交换时", fixed: "整局固定" } }
  ];

  const { skills } = window.PingPlayers;

  const canEdit = state => Boolean(state.canPlan && !state.paused && state.phase !== "over");

  function readServe(point) {
    const zone = point?.shots[0]?.zone;
    if (!zone || point.guard == null) return "";
    const lane = (zone - 1) % 3 - 1;
    const receiver = point.server === "player" ? "电脑" : "你";
    const position = ["靠左", "居中", "靠右"][point.guard + 1];
    const side = ["左路", "中路", "右路"][lane + 1];
    let result = "";
    if (point.guard && lane) result = lane === point.guard ? "，守对了方向" : "，发球落在了另一侧";
    return receiver + position + "接发，球发向" + side + result + "。";
  }

  function mountPlaybook(board, game) {
    const { branches, labels } = window.PingExchange;
    const get = selector => board.querySelector(selector);
    const decision = get(".tactics-decision");
    const decisionTitle = decision.querySelector("strong");
    const decisionReason = get(".decision-reason");
    const feedback = get(".playbook-feedback");
    const live = get(".live-strokes");
    const liveLane = live.querySelector("ol");
    const picker = get(".history-picker");
    const selectPoint = picker.querySelector("select");
    const historyLane = get(".history-strokes");
    const historyScope = get(".history-scope");
    const note = get(".history-note");
    const serveNote = get(".history-serve");
    const combo = get(".reuse-combo");
    const comboPreview = get(".combo-preview");
    const reusePoint = get(".reuse-point");
    const selectors = new Map();
    let currentPlayer, pinnedId = null, shownId = null, menuIds = null, liveKey;
    let replies = [], combination = {};

    function message(text) {
      feedback.hidden = !text;
      feedback.textContent = text;
    }

    function formatRule(context, action) {
      return `${branches[context].label} → ${labels[action]}`;
    }

    function commitOne(context, action) {
      const state = game.getState();
      if (!canEdit(state)) return;
      if (game.setFallback(context, action) === false) {
        message("当前应对未能更新。");
      } else {
        message(action ? `已采用：${formatRule(context, action)}` : `${branches[context].label}已恢复自动选择。`);
      }
      render(game.getState());
    }

    for (const [context, branch] of Object.entries(branches)) {
      const field = document.createElement("label");
      field.className = "tactics-field";
      const name = document.createElement("span");
      name.textContent = branch.label;
      const select = document.createElement("select");
      select.name = "fallback-" + context;
      select.dataset.context = context;
      select.add(new Option("自动选择", ""));
      for (const action of branch.actions) select.add(new Option(labels[action], action));
      select.addEventListener("change", () => commitOne(context, select.value || null));
      field.append(name, select);
      get(".fallback-fields").append(field);
      selectors.set(context, select);
    }

    selectPoint.addEventListener("change", () => {
      pinnedId = selectPoint.value;
      message("");
      render(game.getState());
    });
    reusePoint.addEventListener("click", () => {
      if (!canEdit(game.getState()) || !Object.keys(combination).length) return;
      const saved = game.setFallbacks({ ...combination });
      message(saved === false ? "当前应对未能更新。" : `已采用本分的 ${Object.keys(combination).length} 项应对。`);
      render(game.getState());
    });

    function shotRow(shot) {
      const row = document.createElement("li");
      row.dataset.side = shot.side;
      const number = document.createElement("span");
      number.className = "stroke-number";
      number.textContent = `第${shot.number}板`;
      const description = document.createElement("span");
      description.className = "stroke-description";
      const who = shot.side === "player" ? "你" : "电脑";
      const zone = shot.zone == null ? "" : ` · ${shot.zone} 区`;
      const spin=window.PingSpin.get(shot.spinId);
      description.textContent = `${who} · ${spin ? "发"+spin.label : labels[shot.action] ?? "击球"}${zone}`;
      row.append(number, description);
      return row;
    }

    function showPoint(point) {
      shownId = point?.id ?? null;
      serveNote.textContent = readServe(point);
      serveNote.hidden = !serveNote.textContent;
      replies = [];
      combination = {};
      const rows = (point?.shots ?? []).map(shot => {
        const row = shotRow(shot);
        if (shot.side !== "player" || !branches[shot.context]?.actions.includes(shot.action)) return row;
        const { context, action } = shot;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "reuse-shot";
        button.textContent = `复用：${formatRule(context, action)}`;
        button.addEventListener("click", () => commitOne(context, action));
        row.append(button);
        replies.push(button);
        combination[context] = action;
        return row;
      });
      historyLane.replaceChildren(...rows);
      const summary = Object.entries(combination).map(([context, action]) => formatRule(context, action));
      combo.hidden = !summary.length;
      comboPreview.textContent = summary.length ? `本分可采用：${summary.join("、")}` : "";
    }

    function render(state) {
      const editable = canEdit(state);
      const planBook = state.playbook;
      historyScope.textContent = `按你的球员保留最近 8 分，每分记录前 12 板。${planBook?.storageMode === "memory" ? "记录仅在本次游戏中保留。" : "规则和记录保存在此浏览器。"}`;
      const player = state.competitors.player.id;
      if (player !== currentPlayer) {
        currentPlayer = player;
        pinnedId = shownId = menuIds = null;
        showPoint(null);
        message("");
      }
      for (const [context, select] of selectors) {
        select.value = planBook?.rules?.[context] || "";
        select.disabled = !editable;
      }
      const next = state.decision;
      decision.hidden = !(state.phase === "player" && next?.side === "player");
      if (!decision.hidden) {
        const phase = next.phase === "rally" ? "相持" : next.phase === "serve" ? "发球" : "发接发衔接";
        decisionTitle.textContent = `轮到你 · 第 ${next.number} 板 · ${phase} · ${next.label || labels[next.action]}`;
        decision.dataset.fallback = String(Boolean(next.usedFallback));
        decisionReason.textContent = next.reason || (next.usedFallback ? "采用已保存的来球应对。" : "");
      }
      const shots = state.pointLog ?? [];
      live.hidden = !(shots.length && (state.phase === "cpu" || state.phase === "player"));
      if (!live.hidden) {
        const key = shots.map(s => [s.number, s.side, s.action, s.zone].join("/")).join("|");
        if (key !== liveKey) {
          liveLane.replaceChildren(...shots.map(shotRow));
          liveKey = key;
        }
      }

      const history = planBook?.history ?? [];
      const ids = history.map(p => p.id).join("|");
      if (ids !== menuIds) {
        menuIds = ids;
        selectPoint.replaceChildren(...history.map((point, i) => {
          const opponent = window.PingPlayers.classics[point.cpuId]?.name ?? "标准对手";
          const server = point.server === "player" ? "你发球" : "电脑发球";
          const winner = point.winner === "player" ? "你得分" : "电脑得分";
          return new Option(`${i ? `往前 ${i} 分` : "最近一分"} · 对${opponent} · ${server} · ${winner}`, point.id);
        }));
      }
      const point = history.find(p => p.id === pinnedId) ?? history[0];
      if (pinnedId && point?.id !== pinnedId) pinnedId = null;
      if ((point?.id ?? null) !== shownId) showPoint(point);
      selectPoint.value = point?.id ?? "";
      picker.hidden = !point;
      get(".history-empty").hidden = Boolean(point);
      for (const button of replies) button.disabled = !editable;
      reusePoint.disabled = !editable || !Object.keys(combination).length;
      note.hidden = !point;
      if (point) {
        note.textContent = !replies.length ? "这分没有可复用的本方应对。"
          : editable ? "可单独复用一板，也可一次采用本分的应对组合。" : "可回看逐板记录，到了战术调整时机即可采用。";
      }
    }
    return render;
  }

  function mount(container, game) {
    const board = document.createElement("details");
    board.className = "tactics-board";
    board.innerHTML = `
      <summary class="tactics-summary">
        <strong>战术板</strong>
        <span class="tactics-current"></span>
        <span class="tactics-lock"></span>
      </summary>
      <div class="tactics-body">
        <section id="match-insights" aria-labelledby="match-heading" tabindex="-1">
          <div class="insight-top"><h3 id="match-heading">对局观察</h3><span class="match-summary"></span></div>
          <div class="insight-layout">
            <div>
              <strong class="match-approach"></strong>
              <p class="match-basis"></p>
              <p class="match-reads"></p>
            </div>
            <div class="serve-records">
              <div><span>你的发球</span><div class="our-serves"></div></div>
              <div><span>电脑发球</span><div class="their-serves"></div></div>
              <p>从左到右由旧到新。上排是电脑记住的落点，下排是它最近 6 次发球。</p>
            </div>
          </div>
          <div class="point-splits" aria-label="按每分的击球板数统计得分">
            <span>本局得分 · 你在前</span>
            <div data-split="shortPoints"><span>前三板内</span><strong></strong><i></i></div>
            <div data-split="longPoints"><span>四板及以上</span><strong></strong><i></i></div>
          </div>
          <ol class="review-list"></ol>
        </section>
        <section class="tactics-plan">
          <h3>发接发与相持偏好</h3>
          <p>控制接发遇下旋多搓，遇长上旋会挡。对方先攻时转用相持偏好。指定旋转会覆盖基础发球，手动换招只影响一板。</p>
          <div class="tactics-fields"></div>
          <div class="plan-advice">
            <div>
              <strong class="suggestion-label"></strong>
              <p class="suggestion-text"></p>
              <p class="placement-results" hidden></p>
            </div>
            <button type="button" class="adopt-plan">按优势布置</button>
          </div>
        </section>
        <section class="tactics-skills">
          <table class="tactics-profiles">
            <caption>双方能力 <small>模拟值 · 本局固定</small></caption>
            <thead><tr><th scope="col">技术（满分 100）</th><th scope="col" data-actor="player">你</th><th scope="col" data-actor="cpu">电脑</th></tr></thead>
            <tbody></tbody>
            <tfoot><tr><th scope="row">合计</th><td data-total="player"></td><td data-total="cpu"></td></tr></tfoot>
          </table>
        </section>
        <section class="tactics-decision" aria-label="当前击球选择" hidden>
          <strong></strong><p class="decision-reason"></p>
        </section>
        <section class="live-strokes" hidden>
          <h3>本分已打出的球</h3>
          <ol class="stroke-lane"></ol>
        </section>
        <section class="fallback-settings">
          <h3>按来球设置应对</h3>
          <p>常用打法遇到这类来球时，改用你选好的应对。也可以保留自动选择。</p>
          <div class="fallback-fields tactics-fields"></div>
        </section>
        <section class="playbook-history">
          <h3>从实战复用</h3>
          <p class="history-scope"></p>
          <p class="history-empty">打完一分后，可在这里回看双方的逐板记录。</p>
          <label class="history-picker tactics-field" hidden><span>选择已打完的一分</span><select name="pointHistory"></select></label>
          <p class="history-serve" hidden></p>
          <ol class="stroke-lane history-strokes"></ol>
          <div class="reuse-combo" hidden>
            <p class="combo-preview"></p>
            <button type="button" class="reuse-point">采用本分应对组合</button>
            <p>同类来球采用本分最后一次应对，未出现的应对会保留。击球落点仍由你选择。</p>
          </div>
          <p class="history-note" hidden></p>
        </section>
        <p class="playbook-feedback" role="status" hidden></p>
        <p class="tactics-reason" hidden></p>
        <p class="tactics-read" hidden></p>
        <details class="model-draft">
          <summary>经典模型与设计依据</summary>
          <div class="model-grid"></div>
          <h3>待测试的能力指标</h3>
          <dl class="model-metrics">
            <dt>摆速</dt><dd>上一拍收拍后，需要多久能准备好下一拍，尤其是正反手切换时。</dd>
            <dt>连续性</dt><dd>来球难度相近、准备时间充足时，连续几板能否维持落点和旋转质量。</dd>
            <dt>单板质量</dt><dd>用一板实际打出的速度、旋转和落点衡量它给对方造成的压力。</dd>
            <dt>关键分表现</dt><dd>心理素质先保留为研究问题。比较相近来球下，关键分时的战术选择和执行波动。</dd>
          </dl>
          <p>每个编号对应一版固定参数。首版两套模型各有 465 点，分配是游戏平衡设定。</p>
        </details>
      </div>`;

    const current = board.querySelector(".tactics-current");
    const lock = board.querySelector(".tactics-lock");
    const reason = board.querySelector(".tactics-reason");
    const hint = board.querySelector(".tactics-read");
    const adviceName = board.querySelector(".suggestion-label");
    const adviceText = board.querySelector(".suggestion-text");
    const results = board.querySelector(".placement-results");
    const adopt = board.querySelector(".adopt-plan");
    const computer = window.PingOpponent;
    adopt.addEventListener("click", () => {
      const state = game.getState();
      if (canEdit(state)) { game.pinServeSpin(null); game.setPlan(computer.suggestedPlan(state.advice)); }
    });
    const fields = board.querySelector(".tactics-fields");
    const renderPlaybook = mountPlaybook(board, game);
    const modelGrid = board.querySelector(".model-grid");
    for (const model of Object.values(window.PingPlayers.classics)) {
      const card = document.createElement("article");
      const title = document.createElement("h4");
      title.textContent = model.name + " · " + model.id + " · " + (model.handedness === "left" ? "左手" : "右手") + "横板";
      const tip = document.createElement("p");
      tip.textContent = model.tip;
      const source = document.createElement("a");
      source.href = model.sourceUrl;
      source.textContent = model.sourceLabel;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      card.append(title, tip, source);
      modelGrid.append(card);
    }
    const controls = new Map();
    for (const { key, label, options } of settings) {
      const field = document.createElement("label");
      field.className = "tactics-field";
      const name = document.createElement("span");
      name.textContent = label;
      const select = document.createElement("select");
      select.name = key;
      for (const [value, text] of Object.entries(options)) select.add(new Option(text, value));
      select.addEventListener("change", () => {
        const state = game.getState();
        if (canEdit(state)) game.setPlan({ ...state.plan, [key]: select.value });
        render(game.getState());
      });
      field.append(name, select);
      fields.append(field);
      controls.set(key, select);
    }
    const spinField = document.createElement("label");
    spinField.className="tactics-field";
    spinField.textContent="指定发球旋转";
    const recipe = document.createElement("select");
    recipe.name="serveRecipe";
    recipe.add(new Option("跟随基础发球",""));
    for (const spec of Object.values(window.PingSpin.catalogue)) recipe.add(new Option(spec.label,spec.id));
    recipe.addEventListener("change",()=>game.pinServeSpin(recipe.value||null));
    spinField.append(recipe);
    fields.append(spinField);

    const tableBody = board.querySelector("tbody");
    const skillRows = skills.map(([key, name]) => {
      const row = tableBody.insertRow();
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = name;
      row.append(heading);
      return { key, player: row.insertCell(), cpu: row.insertCell() };
    });

    function render(state) {
      const editable = canEdit(state);
      const plan = state.plan || {};
      const suggested = computer.suggestedPlan(state.advice);
      const selected = !state.pinnedSpin && Object.entries(suggested).every(([key, value]) => plan[key] === value);
      const target = computer.handNames[state.advice.wing];
      const onLeft = (state.advice.wing === "forehand") === (state.competitors.cpu.handedness === "right");
      const lanes = onLeft ? "左侧 1、4、7 区" : "右侧 3、6、9 区";
      adviceName.textContent = "按能力建议 · " + computer.tempoNames[state.advice.tempo] + " · 试压对方" + target + "（" + lanes + "）";
      adviceText.textContent = computer.baselineReason(state.advice) +
        (state.advice.tempo === "early" ? "争取先上手，弱球冲杀。" : "简化前三板，把球带入相持。");
      const { forehand, middle, backhand } = state.firstPlacements;
      const fraction = lane => lane.played ? lane.won + "/" + lane.played : "—";
      results.hidden = !forehand.played && !middle.played && !backhand.played;
      results.textContent = "你的首拍落点（得分/次数）　对方正手位 " + fraction(forehand) +
        "　中路 " + fraction(middle) + "　反手位 " + fraction(backhand);
      adopt.textContent = selected ? "已匹配" : "按优势布置";
      adopt.disabled = !editable || selected;
      const highlights = [];
      for (const { key, options } of settings) {
        const select = controls.get(key);
        select.value = plan[key] ?? "";
        select.disabled = !editable;
        if (key !== "cadence" && options[plan[key]]) highlights.push(options[plan[key]]);
      }
      recipe.value=state.pinnedSpin||"";
      recipe.disabled=!editable;
      if (state.pinnedSpin) highlights[0]="发"+window.PingSpin.get(state.pinnedSpin).label;
      current.textContent = highlights.join(" · ");
      lock.textContent = editable ? "可调整" : state.phase === "over" ? "本局结束" : state.paused ? "已暂停" : "战术锁定";
      board.dataset.editable = String(editable);
      for (const side of ["player", "cpu"]) {
        const actor = state.competitors[side];
        const role = side === "player" ? "你" : "电脑";
        board.querySelector('[data-actor="' + side + '"]').textContent =
          role + (window.PingPlayers.classics[actor.id] ? " · " + actor.name : actor.id === "custom" ? " · 自建" : "") +
          (side === "cpu" && state.matchAdjusted ? "（调校）" : "");
        board.querySelector('[data-total="' + side + '"]').textContent =
          skills.reduce((sum, [key]) => sum + state.profiles[side][key], 0);
      }
      for (const { key, player, cpu } of skillRows) {
        for (const [side, cell] of [["player", player], ["cpu", cpu]]) {
          const value = state.profiles?.[side]?.[key];
          cell.textContent = Number.isFinite(value) ? String(value) : "—";
        }
      }
      reason.hidden = !state.lastReason;
      reason.textContent = state.lastReason ? `上一分 · ${state.lastReason}` : "";
      hint.hidden = !state.readHint;
      hint.textContent = state.readHint || "";
      renderPlaybook(state);
    }

    container.replaceChildren(board);
    render(game.getState());
    return { render };
  }

  window.PingTactics = { mount };
})();
