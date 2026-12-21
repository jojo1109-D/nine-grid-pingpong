(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const cells = Array.from(document.querySelectorAll("[data-cell]"));
  const modal = byId("modal");
  const modalText = byId("modal-text");
  const actions = { player: "击球", cpu: "对打中", over: "再来一局" };
  const column = ["左侧", "中路", "右侧"];
  const row = ["底线", "中台", "近网"];
  let audio = null;
  let soundEnabled = false;
  let dialogAction = null;
  let restorePlay = false;
  let lastFrame = null;
  let frameId = null;
  let renderer;
  let tactics;
  let character;
  let renderMatch;
  let renderBook;

  function tone(kind) {
    if (!soundEnabled || !audio || audio.state !== "running") return;
    const notes = { hit: [420, 210, 0.055], bounce: [730, 410, 0.035], point: [495, 670, 0.15], match: [485, 940, 0.32] };
    const [start, end, duration] = notes[kind];
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const time = audio.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(start, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
    volume.gain.setValueAtTime(0.0001, time);
    volume.gain.exponentialRampToValueAtTime(0.08, time + 0.005);
    volume.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }

  function redraw() {
    if (frameId === null && !document.hidden) frameId = requestAnimationFrame(frame);
  }

  function frame(time) {
    frameId = null;
    const elapsed = lastFrame === null ? 0 : Math.min(time - lastFrame, 80);
    lastFrame = time;
    game.advance(elapsed);
    const state = game.getState();
    renderer.render(state);
    if ((state.flight || state.stroke) && !state.paused) redraw();
    else lastFrame = null;
  }

  function showState(state) {
    const serving = state.phase === "ready" || state.phase === "between";
    for (const side of ["player", "cpu"]) {
      const actor = state.competitors[side];
      const classic = window.PingPlayers.classics[actor.id];
      byId(side + "-name").textContent = classic ? actor.name : actor.id === "custom" ? "自建球员" : side === "player" ? "你" : "电脑";
      byId(side + "-model").textContent = (side === "player" ? "PLAYER" : "CPU") + (classic ? " · " + actor.id : "") +
        (side === "cpu" && state.matchAdjusted ? " · 调校" : "");
    }
    byId("player-score").textContent = state.playerScore;
    byId("cpu-score").textContent = state.cpuScore;
    byId("rally").textContent = String(state.rally).padStart(2, "0");
    const reward = state.phase === "over" && state.builder.lastAward > 0
      ? " · +" + state.builder.lastAward + " 成长点" : "";
    byId("status").textContent = state.paused ? "已暂停" : state.status + reward;
    byId("court-tag").textContent = state.paused ? "已暂停" : state.phase === "over" ? "比赛结束"
      : serving ? (state.server === "player" ? "你的发球权" : "电脑发球权")
      : state.phase === "player" && state.decision ? "你打第 " + state.decision.number + " 板 · " +
        (state.decision.options.includes("finish") ? "冲杀机会" : state.decision.phase === "rally" ? "相持" : "搓控")
      : "回合进行中";
    const lastShot = state.lastStroke;
    const shotTag = byId("stroke-tag");
    shotTag.hidden = !lastShot;
    if (state.phase === "between") {
      const defending = state.server === "cpu";
      const guard = defending ? state.receivePosition : Math.sign(state.scouting.offset);
      shotTag.textContent = (defending ? "你接发" : "电脑接发") + " · " + ["偏左", "居中", "偏右"][guard + 1];
    } else if (lastShot) {
      const hand = lastShot.hand === "forehand" ? "正手" : "反手";
      const strokeName = lastShot.serve ? "发"+window.PingSpin.get(lastShot.spinId).label :
        lastShot.action==="reloop" ? hand+"反拉" : lastShot.action === "finish" ? hand + "冲杀" :
        lastShot.signature === "pivot" ? "侧身正手" : lastShot.signature === "counter" ? "反手抢早" :
          hand + (lastShot.serve ? "发" : "") + window.PingExchange.shortLabels[lastShot.action];
      shotTag.textContent = "第 " + lastShot.number + " 板 · " + (lastShot.side === "player" ? "你" : "电脑") + strokeName;
    }
    byId("selection").textContent = state.target + " 区 · " + column[(state.target-1)%3] + row[Math.floor((state.target-1)/3)];
    cells.forEach((cell,i) => {
      cell.setAttribute("aria-pressed", String(i + 1 === state.target));
      cell.disabled = state.paused || state.phase === "over";
    });
    byId("action-label").textContent = state.paused ? "继续比赛" : serving ? (state.server === "player" ? "发球" : "让电脑发球")
      : state.phase === "player" && state.decision ? state.decision.label : actions[state.phase];
    byId("act").disabled = !state.paused && state.phase === "cpu";
    byId("pause").disabled = state.phase === "over";
    byId("pause").querySelector("span").textContent = state.paused ? "继续" : "暂停";
    if (state.plan) byId("plan-brief").textContent = (window.PingSpin.get(state.pinnedSpin)?.label || (state.plan.opening === "short" ? "下旋控制" : "上旋抢先")) + " / " + (state.plan.rally === "steady" ? "稳健相持" : "主动进攻");
    tactics?.render(state);
    character?.render(state);
    renderMatch?.(state);
    renderBook?.(state);
    redraw();
  }

  const game = window.PingGame.create({ onChange: showState, onSound: tone });
  renderer = window.PingCourt.mount(byId("court"), { onTarget: n => game.setTarget(n) });
  tactics = window.PingTactics.mount(byId("tactics"), game);
  character = window.PingCharacter.mount(byId("character"), game);
  renderMatch = window.PingMatchUI.mount(game);
  renderBook = window.PingNotebook.mount(game);
  byId("plan-shortcut").addEventListener("click", () => {
    const board = byId("tactics").querySelector("details");
    board.open = true;
    board.querySelector("summary").focus();
    board.scrollIntoView({block:"start",behavior:"instant"});
  });
  cells.forEach(cell => cell.addEventListener("click", () => game.setTarget(Number(cell.dataset.cell))));
  function act() {
    if (document.querySelector("dialog[open]")) return;
    const state = game.getState();
    if (state.paused) game.setPaused(false);
    else if (state.phase === "over") game.reset();
    else game.act();
  }
  byId("act").addEventListener("click", act);
  byId("pause").addEventListener("click", () => game.setPaused(!game.getState().paused));
  byId("sound").addEventListener("click", async () => {
    if (!soundEnabled) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try { audio ??= new Audio(); await audio.resume(); } catch { return; }
    }
    soundEnabled = !soundEnabled;
    byId("sound").setAttribute("aria-pressed", String(soundEnabled));
    byId("sound").querySelector("span").textContent = soundEnabled ? "音效开" : "音效关";
    if (soundEnabled) tone("bounce");
  });

  function openDialog(title, paragraphs, okLabel, cancelLabel, action) {
    if (modal.open) return;
    restorePlay = !game.getState().paused && game.getState().phase !== "over";
    if (restorePlay) game.setPaused(true);
    dialogAction = action;
    byId("modal-title").textContent = title;
    modalText.replaceChildren(...paragraphs.map(text => {
      const p = document.createElement("p"); p.textContent = text; return p;
    }));
    byId("modal-ok").textContent = okLabel;
    byId("modal-back").textContent = cancelLabel;
    byId("modal-back").hidden = !cancelLabel;
    modal.returnValue = "";
    modal.showModal();
  }
  byId("help").addEventListener("click", () => openDialog("单打玩法", [
    "让玩家体验一场由大脑主导的乒乓球比赛。轮到你时球会等你。选对方半台落点，再选打法。先观察对手偏向哪边，想想他下一板怎么回。",
    "1–3 区压底线，威胁大也容易出界。4–6 区便于还原。7–9 区靠网，短球让对手难以拉开引拍，但可能被挑打。出台指第二跳会越过端线，出界才是这一板直接失误。",
    "2、5、8 区在中路。对手居中时，追身快球或近网短摆可以挤住他。被挤的一方强行回大角度更容易触网。对手已经偏到一侧时，先看另一侧空当。",
    "强、弱各有八种旋转方向。左右以发球员视角命名。不转单列，适合中段或近网控短。发球选择仅本板生效，点「设为预案」才会沿用。换回基础预案可点「取消固定」。",
    "发球、接发、发球方再击球依次是前三板。预案里的控制会随来球选动作。专项应对优先，手动改招只管本板。对方进攻且球出台时，可选挡、反带或反拉。反拉需要时间和空间。",
    "「对手设置」可切换记忆和复盘节奏。看分布的电脑会数你常发哪边，也看顺序的电脑还会找上次同侧之后你怎么发。发球记忆关闭时，主战术仍可单独复盘。",
    "「猜回球」可选填你对下一板回球方向的判断。不会告诉电脑，也不改变得分。没回到台上的球单列。你可以猜对一板，仍输掉这一分。",
    "「算球手记」可以练习读站位、查看每分和试打另一种选择。重开会清掉本局手记，可先导出。球员与成长、专项应对和最近 8 分另存于本浏览器，独立于原游戏。",
    "先得 11 分且领先 2 分者获胜。每 2 分交换发球权，10 平后每分换发。键盘数字 1 至 9 可选区，空格可击球。"
  ], "知道了", "", null));
  byId("reset").addEventListener("click", () => {
    const state = game.getState();
    if (state.phase === "ready" || state.phase === "over") { game.reset(); return; }
    openDialog("重新开局？", ["本局比分和手记会清空，由你先发球。想保留逐分记录，可先到算球手记导出。"], "重新开局", "返回比赛", () => game.reset());
  });
  byId("modal-ok").addEventListener("click", () => modal.close("ok"));
  byId("modal-back").addEventListener("click", () => modal.close("cancel"));
  modal.addEventListener("close", () => {
    if (modal.returnValue === "ok" && dialogAction) dialogAction();
    else if (restorePlay) game.setPaused(false);
    restorePlay = false;
    dialogAction = null;
  });
  document.addEventListener("keydown", event => {
    if (document.querySelector("dialog[open]") || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.target.closest?.("select,summary,input,textarea")) return;
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault(); game.setTarget(Number(event.key));
    } else if (event.code === "Space") {
      const button = event.target.closest?.("button");
      if (button && !button.hasAttribute("data-cell") && button.id !== "act" &&
          !button.matches('.turn-options [aria-pressed="true"]')) return;
      event.preventDefault(); act();
    }
  });
  document.addEventListener("visibilitychange", () => {
    lastFrame = null;
    if (document.hidden && frameId !== null) { cancelAnimationFrame(frameId); frameId = null; }
    else if (!document.hidden) redraw();
  });
  new ResizeObserver(redraw).observe(byId("court"));
  showState(game.getState());
})();
