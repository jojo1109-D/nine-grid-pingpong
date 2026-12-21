(() => {
  "use strict";

  const { skills } = window.PingPlayers;

  function mount(container, game) {
    const board = document.createElement("details");
    board.className = "tactics-board character-board";
    board.innerHTML = `
      <summary class="tactics-summary character-summary">
        <strong>球员与成长</strong>
        <span class="tactics-current character-current"></span>
        <span class="tactics-lock character-lock"></span>
      </summary>
      <div class="character-body">
        <div class="competitor-picks"></div>
        <p class="character-rules"></p>
        <div class="character-custom" hidden>
          <div class="character-budget">
            <div><b data-total></b><span>总点数</span></div>
            <div><b data-assigned></b><span>已分配</span></div>
            <div><b data-free></b><span>可分配</span></div>
          </div>
          <p class="character-hint"></p>
          <div class="character-ratings"></div>
        </div>
        <p class="character-feedback" role="status" hidden></p>
        <p class="character-meta"></p>
      </div>`;

    const get = selector => board.querySelector(selector);
    const classics = window.PingPlayers.classics;
    const choices = get(".competitor-picks");
    const customPanel = get(".character-custom");
    const feedback = get(".character-feedback");
    const current = get(".character-current");
    const lock = get(".character-lock");
    const rules = get(".character-rules");
    const hint = get(".character-hint");
    const meta = get(".character-meta");
    const total = get("[data-total]"), assigned = get("[data-assigned]"), free = get("[data-free]");
    const ratings = get(".character-ratings");
    let entryHint = "";

    const pickers = ["player", "cpu"].map(side => {
      const card = document.createElement("div");
      card.className = "competitor-pick";
      card.innerHTML = `
        <label for="competitor-${side}">${side === "player" ? "你的球员" : "电脑球员"}</label>
        <select id="competitor-${side}" data-side="${side}" aria-describedby="competitor-style-${side} competitor-description-${side}"></select>
        <p class="competitor-style" id="competitor-style-${side}"></p>
        <p class="competitor-description" id="competitor-description-${side}"></p>
        <p class="competitor-preview" hidden></p>`;
      const select = card.querySelector("select");
      select.add(new Option(side === "player" ? "标准球员" : "标准电脑", "standard"));
      if (side === "player") select.add(new Option("自建球员", "custom"));
      for (const model of Object.values(classics)) {
        select.add(new Option(model.name + " · " + model.id, model.id));
      }
      select.addEventListener("change", () => {
        entryHint = "";
        game.setCompetitor(side, select.value);
        render(game.getState());
      });
      choices.append(card);
      return { side, select, style: card.querySelector(".competitor-style"),
        description: card.querySelector(".competitor-description"), preview: card.querySelector(".competitor-preview") };
    });

    const fields = skills.map(([key, label]) => {
      const row = document.createElement("div");
      row.className = "character-row";
      row.innerHTML = `
        <label for="rating-${key}">${label}</label>
        <div class="character-stepper">
          <button type="button" data-delta="-1" aria-label="降低${label}">−</button>
          <input type="number" inputmode="numeric" step="1" id="rating-${key}" data-rating="${key}">
          <button type="button" data-delta="1" aria-label="提高${label}">+</button>
        </div>`;
      ratings.append(row);
      const input = row.querySelector("input");
      const minus = row.querySelector('[data-delta="-1"]');
      const plus = row.querySelector('[data-delta="1"]');

      function apply(amount) {
        const state = game.getState(), b = state.builder;
        if (!b.editable || state.paused || b.mode !== "custom") return;
        const upper = Math.min(b.max, b.ratings[key] + b.free);
        if (Number.isInteger(amount) && amount >= b.min && amount <= upper) {
          entryHint = "";
          game.setRating(key, amount);
        } else {
          entryHint = `${label}当前可设为 ${b.min}–${upper} 之间的整数。`;
        }
        input.value = String(game.getState().builder.ratings[key]);
        render(game.getState());
      }
      minus.addEventListener("click", () => apply(game.getState().builder.ratings[key] - 1));
      plus.addEventListener("click", () => apply(game.getState().builder.ratings[key] + 1));
      input.addEventListener("change", () => apply(input.valueAsNumber));
      input.addEventListener("keydown", event => {
        if (event.key === "Escape") {
          input.value = String(game.getState().builder.ratings[key]);
          input.select();
        } else if (event.key === "Enter") {
          event.preventDefault();
          apply(input.valueAsNumber);
          input.select();
        }
      });
      return { key, input, minus, plus };
    });

    function render(state) {
      const b = state.builder;
      if (!b) return;
      const custom = b.mode === "custom";
      const editable = Boolean(b.editable && !state.paused);
      if (!editable || !custom) entryHint = "";
      const ended = state.phase === "over";
      const award = ended && b.lastAward > 0 ? `本局获得 ${b.lastAward} 点` : "";
      const playerName = classics[b.mode]?.name || (custom ? "自建球员" : "标准球员");
      const cpuName = classics[b.cpuMode]?.name || "标准电脑";
      current.textContent = (ended ? "下一局 · " : "") + playerName + " 对 " + cpuName +
        (state.cpuAdjusted ? "（调校）" : "") + (award ? " · " + award : "");
      lock.textContent = state.paused ? "已暂停" : !editable ? "本局锁定" : ended ? "可配置下一局" : "赛前可调整";
      for (const {side, select, style, description, preview} of pickers) {
        const mode = side === "player" ? b.mode : b.cpuMode;
        const model = classics[mode];
        select.value = mode || "standard";
        select.disabled = !editable;
        const hand = model?.handedness === "left" ? "左手" : "右手";
        if (side === "cpu") {
          const { ratings, memory, review, start } = state.cpuSettings;
          const strongest = [...skills].sort(([a], [b]) => ratings[b] - ratings[a]).slice(0, 2);
          const opening = start === "auto" ? "按能力选择开局" : window.PingOpponent.tempoNames[start] + "开局";
          style.textContent = hand + " · " + (state.cpuAdjusted ? "自定配点" : model ? "经典模型" : "标准配点") + " · " + opening;
          description.textContent = (model?.description || "") + (memory ? "记住最近 " + memory + " 次发球" : "关闭发球记忆") +
            " · " + (review === 1 ? "逐分复盘" : review ? "每 " + review + " 分复盘" : "整局固定打法");
          preview.hidden = false;
          preview.textContent = strongest.map(([key, label]) => label + " " + ratings[key]).join(" / ") +
            " · 可在「对手设置」调整";
          continue;
        }
        style.textContent = hand + (model ? " · 经典模型" : mode === "custom" ? " · 成长球员" : " · 固定能力");
        description.textContent = model?.description || (mode === "custom"
          ? "从六项能力中选择自己的强项，完赛可继续成长。"
          : "正手和上旋见长，适合发起主动进攻。");
        preview.hidden = !model;
        if (model) {
          const strongest = [...skills].sort(([a], [b]) => model.ratings[b] - model.ratings[a]).slice(0, 2);
          preview.textContent = "模拟能力 · " + strongest.map(([key, name]) => name + " " + model.ratings[key]).join(" / ");
        } else {
          preview.textContent = "";
        }
      }
      rules.textContent = `你可选的标准球员六项能力合计 465 点。自建球员从 ${b.baseBudget} 点起步，每打完一局，无论输赢都可获得 ${b.gain} 点，总点数上限为 ${b.cap}。`;
      customPanel.hidden = !custom;
      total.textContent = b.budget;
      assigned.textContent = b.budget - b.free;
      free.textContent = b.free;
      hint.textContent = state.paused ? "比赛已暂停。恢复后会显示当前的配点状态。"
        : !editable ? "本局的能力值已锁定，完赛后可重新分配。"
        : ended ? "调整后的能力会在下一局生效。可先降低一项，再把点数加到另一项。"
        : "六项初始各 70 点。可先降低一项，再把腾出的点数加到另一项。";
      for (const { key, input, minus, plus } of fields) {
        const value = b.ratings[key];
        input.min = String(b.min);
        input.max = String(Math.min(b.max, value + b.free));
        input.disabled = !editable || !custom;
        if (input.disabled || document.activeElement !== input) input.value = String(value);
        minus.disabled = input.disabled || value <= b.min;
        plus.disabled = input.disabled || value >= b.max || b.free <= 0;
      }
      const message = editable && entryHint ? entryHint : award ? award + "，可以在这里分配。"
        : custom && b.budget >= b.cap ? "成长点已达上限，赛前仍可重新分配。" : "";
      if (feedback.textContent !== message) feedback.textContent = message;
      feedback.hidden = !message;
      const save = b.saveStatus === "local" ? "成长进度保存在此浏览器" : "成长进度仅保留在本次游戏中";
      meta.textContent = `自建球员已完赛 ${b.completed} 局 · ${save}`;
    }

    container.replaceChildren(board);
    render(game.getState());
    return { render };
  }

  window.PingCharacter = { mount };
})();
