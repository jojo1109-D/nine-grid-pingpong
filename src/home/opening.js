// This quick exercise displays a fixed lab sample. No match state is saved.
(() => {
  "use strict";
  const examples = __CASES__;
  // A direct file:// HTML link may navigate instead of downloading. Keep the
  // original game as a literal string in the offline package only.
  const singleGame = __SINGLE__;
  if (singleGame) {
    const file = new Blob([singleGame], {type: "text/html;charset=utf-8"});
    document.querySelector(".download").href = URL.createObjectURL(file);
  }
  const by = id => document.getElementById(id);
  const answers = document.querySelector(".answers");
  const histories = ["131313", "111333"];
  let mode = "pattern", style = "early", picked = "";

  function update() {
    const rows = histories.map(seq => examples[[mode, style, seq].join("-")]);
    const attacks = rows.map(r => r[1] === "loop");
    const key = attacks[0] === attacks[1] ? "same" : attacks[0] ? "a" : "b";
    const answer = key === "same" ? (attacks[0] ? "两局都拉起抢攻。" : "两局都选择挡回。") :
      (key === "b" ? "只有 B 局会抢攻。" : "只有 A 局会抢攻。");
    const original = mode === "pattern" && style === "early";
    by("verdict").textContent = (original ? (picked === key ? "猜对了，" : "看下一板，") : "改变条件后，") + answer;
    const read = mode === "pattern" ?
      "第六次都发右。此前发右后，A 局两次都接着发左，B 局两次都继续发右。B 局的电脑提前守对了方向。" :
      mode === "frequency" ? "只看次数，三左三右没有区别。两局都居中，熟悉来球也降低了接发压力。" :
      "关闭记忆后，电脑居中准备，也失去对熟悉来球的预判优势。";
    const note = style === "rally" ? "偏好相持的电脑这次选择先稳住一板。" :
      mode === "pattern" ? "它离落点更近，有余力反手拉起。" :
      mode === "frequency" ? "两局都有余力抢先上手。" : "两局的压力都超过了这次抢攻的门槛。";
    by("explanation").textContent = read + note;
    rows.forEach(([offset, shot, pressure], index) => {
      const block = by(index ? "b" : "a").querySelector(".result");
      const side = offset === 0 ? "居中" : (offset > 0 ? "偏右" : "偏左") + " " + Math.abs(offset) + "% 台宽";
      block.hidden = false;
      block.querySelector("span").textContent = "电脑" + side + " · 压力 " + pressure.toFixed(3);
      const label = block.querySelector("b");
      label.textContent = shot === "loop" ? "反手拉起" : "反手挡回";
      label.dataset.attack = shot === "loop" ? "yes" : "no";
    });
    for (const el of document.querySelectorAll("[data-mode],[data-style]")) {
      el.setAttribute("aria-pressed", String(el.dataset.mode === mode || el.dataset.style === style));
    }
    by("hint").textContent = "压力越低，接球越从容。这是游戏内部指标。切换记忆或打法，比较两局的下一板。";
  }

  for (const el of document.querySelectorAll("[data-answer]")) {
    el.addEventListener("click", () => {
      picked = el.dataset.answer;
      answers.hidden = true;
      by("after").hidden = by("adjust").hidden = false;
      update();
      by("verdict").focus({preventScroll: true});
      if (window.innerWidth <= 810) by("a").scrollIntoView({block: "start"});
    });
  }
  for (const el of document.querySelectorAll("[data-mode],[data-style]")) {
    el.addEventListener("click", () => {
      mode = el.dataset.mode || mode;
      style = el.dataset.style || style;
      update();
    });
  }
  const initialHint = by("hint").textContent;
  by("reset").addEventListener("click", () => {
    mode = "pattern"; style = "early"; picked = "";
    answers.hidden = false;
    by("after").hidden = by("adjust").hidden = true;
    document.querySelectorAll(".result").forEach(r => { r.hidden = true; });
    by("hint").textContent = initialHint;
    answers.querySelector("button").focus({preventScroll: true});
    by("seventh").scrollIntoView({block: "start"});
  });
})();
