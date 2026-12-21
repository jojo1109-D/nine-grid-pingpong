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
      const strokeName = lastShot.action === "finish" ? hand + "冲杀" :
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
    if (state.plan) byId("plan-brief").textContent = (state.plan.opening === "short" ? "下旋控制" : "上旋抢先") + " / " + (state.plan.rally === "steady" ? "稳健相持" : "主动进攻");
    tactics?.render(state);
    character?.render(state);
    renderMatch?.(state);
    redraw();
  }

  const game = window.PingGame.create({ onChange: showState, onSound: tone });
  renderer = window.PingCourt.mount(byId("court"), { onTarget: n => game.setTarget(n) });
  tactics = window.PingTactics.mount(byId("tactics"), game);
  character = window.PingCharacter.mount(byId("character"), game);
  renderMatch = window.PingMatchUI.mount(game);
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
    "轮到你时，球会等你想好再打。点对方半台或九宫格选落点。1–3 区靠底线，7–9 区靠球网。把电脑调到边角，来球压力越大，它越倾向回斜线，也可能突然变直线。",
    "发球、接发、发球方再击球依次为前三板。每板默认照预案应对，也能临时换招。出台的弱球可以冲杀，失误风险也更高。",
    "连续两次发向一侧，观察下一次发球前电脑的站位。轮到你接发时，也能提前靠位。守住一边，另一边就会露出空当。",
    "「对手设置」可调整六项能力、发球记忆和复盘频率。「对局观察」能看到电脑何时变阵。接发预判只统计接球方提前靠边且发球没有落在中路的情况。",
    "「球员与成长」可选择经典球员或自建球员。战术板支持按优势布置、设置备用应对和复用记录。首拍落点按你每分发球或接发的实际落点统计，触网和没接到的球不计。",
    "先得 11 分且领先 2 分者获胜。每 2 分交换发球权，10 平后每分换发。键盘数字 1 至 9 可选区，空格可击球。"
  ], "知道了", "", null));
  byId("reset").addEventListener("click", () => {
    const state = game.getState();
    if (state.phase === "ready" || state.phase === "over") { game.reset(); return; }
    openDialog("重新开局？", ["本局比分将清零，由你先发球。"], "重新开局", "返回比赛", () => game.reset());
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
