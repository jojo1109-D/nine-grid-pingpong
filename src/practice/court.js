/* Perspective court. Coordinates on the tabletop are u (left to right) and v (far to near). */
(() => {
  "use strict";

  const CENTER = 450;
  const FAR_Y = 91;
  const DEPTH = 291;
  const FAR_WIDTH = 419;
  const NEAR_WIDTH = 682;
  const K = 1 - FAR_WIDTH / NEAR_WIDTH;
  const LIME = "#d7fa74";
  const TAU = Math.PI * 2;

  function project(u, v) {
    const perspective = 1 / (1 - K * v);
    return [
      CENTER + (u - 0.5) * FAR_WIDTH * perspective,
      FAR_Y + DEPTH * (1 - K) * v * perspective
    ];
  }

  function cellAt(x, y) {
    const t = (y - FAR_Y) / DEPTH;
    const v = t / (1 - K + K * t);
    if (v < 0 || v > 0.5) return 0;
    const u = (x - CENTER) * (1 - K * v) / FAR_WIDTH + 0.5;
    if (u < 0 || u > 1) return 0;
    return 1 + Math.min(2, Math.floor(v * 6)) * 3 + Math.min(2, Math.floor(u * 3));
  }

  function path(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
  }

  function poly(ctx, points, fill, stroke, weight = 1) {
    path(ctx, points);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = weight; ctx.stroke(); }
  }

  function line(ctx, points, color, width = 1) {
    path(ctx, points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function ellipse(ctx, x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function gradient(ctx, x1, y1, x2, y2, stops) {
    const paint = ctx.createLinearGradient(x1, y1, x2, y2);
    for (const [position, color] of stops) paint.addColorStop(position, color);
    return paint;
  }

  function glow(ctx, x, y, rx, ry, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    halo.addColorStop(0, color);
    halo.addColorStop(1, "rgba(0, 15, 18, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function grain() {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 96;
    const ctx = tile.getContext("2d");
    const pixels = ctx.createImageData(96, 96);
    let seed = 53;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const tone = seed & 255;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = tone;
      pixels.data[i + 3] = 13;
    }
    ctx.putImageData(pixels, 0, 0);
    return tile;
  }

  function drawArena(ctx, bounds, texture) {
    const { left, top, width, height } = bounds;
    ctx.fillStyle = gradient(ctx, 0, top, 0, top + height, [
      [0, "#102c32"], [0.47, "#153b3e"], [1, "#0b252b"]
    ]);
    ctx.fillRect(left, top, width, height);
    glow(ctx, 450, 130, 530, 300, "rgba(53, 119, 117, .36)");
    // The service area continues beyond the frame on either side of the table.
    const floorMark = "rgba(125, 179, 173, .19)";
    line(ctx, [[-162, 548], [150, 61], [750, 61], [1062, 548]], floorMark, 1.3);
    line(ctx, [[-118, 545], [177, 62]], "rgba(116, 174, 166, .058)", 1);
    line(ctx, [[723, 62], [1018, 545]], "rgba(116, 174, 166, .058)", 1);
    line(ctx, [[-220, 448], [1120, 448]], "rgba(114, 166, 157, .10)", 1);
    line(ctx, [[-200, 43], [1100, 43]], "rgba(121, 173, 166, .085)", 1);
    ctx.fillStyle = ctx.createPattern(texture, "repeat");
    ctx.fillRect(left, top, width, height);
    // A shallow directional shadow keeps the table grounded on its feet.
    glow(ctx, 447, 358, 398, 104, "rgba(1, 13, 17, .83)");
    glow(ctx, 448, 407, 359, 33, "rgba(0, 12, 17, .71)");
  }

  function drawLeg(ctx, x, y, dx, dy, width) {
    const footX = x + dx;
    const footY = y + dy;
    ellipse(ctx, footX + width * 0.55, footY + 1, width * 1.1, 2.4, "rgba(1, 12, 16, .75)");
    poly(ctx, [[x, y], [x + width, y], [footX + width, footY], [footX, footY]],
      gradient(ctx, x, y, x + width, y, [[0, "#456568"], [0.21, "#263f46"], [1, "#14282f"]]));
    line(ctx, [[x + 1, y + 2], [footX + 1, footY - 1]], "rgba(139, 174, 163, .29)", 1.35);
    line(ctx, [[footX, footY - 1], [footX + width, footY - 1]], "#081b22", 2.1);
  }

  function drawTable(ctx, texture) {
    const a = project(0, 0), b = project(1, 0), c = project(1, 1), d = project(0, 1);
    // Folding steel chassis and its lower cross-brace are visible below the near apron.
    drawLeg(ctx, 232, 308, 8, 91, 7);
    drawLeg(ctx, 659, 308, -8, 91, 7);
    line(ctx, [[195, 382], [278, 416], [622, 416], [707, 382]], "#152f36", 7);
    line(ctx, [[195, 380], [279, 413], [621, 413], [707, 380]], "#365255", 1.8);
    drawLeg(ctx, 175, 378, -3, 60, 9);
    drawLeg(ctx, 716, 378, 3, 60, 9);
    const offset = ([x, y], n) => [x, y + n];
    poly(ctx, [a, d, offset(d, 11), offset(a, 5)], "#1c464c");
    poly(ctx, [b, c, offset(c, 11), offset(b, 5)], "#183e47");
    poly(ctx, [d, c, offset(c, 10), offset(d, 10)],
      gradient(ctx, 0, d[1], 0, d[1] + 10, [[0, "#346466"], [0.4, "#284a50"], [1, "#16353e"]]));
    line(ctx, [offset(d, 10), offset(c, 10)], "#10272f", 1.3);
    // Matte playing surface with a light source at the far left.
    const surface = gradient(ctx, 225, 75, 575, 465, [
      [0, "#37938a"], [0.32, "#278479"], [0.72, "#1b716b"], [1, "#185f61"]
    ]);
    poly(ctx, [a, b, c, d], surface);
    ctx.save();
    path(ctx, [a, b, c, d]); ctx.closePath(); ctx.clip();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = ctx.createPattern(texture, "repeat");
    ctx.fillRect(100, 89, 700, 300);
    ctx.restore();
    poly(ctx, [a, b, c, d], null, "#def1df", 2.6);
    line(ctx, [d, c], "#e5f3de", 3.15);
    // Recessed fasteners along the front edge.
    for (const u of [0.04, 0.22, 0.78, 0.96]) {
      const [x, y] = project(u, 1);
      ellipse(ctx, x, y + 5.8, 1.1, 0.85, "rgba(190, 212, 198, .31)");
    }
  }

  function drawCellFill(ctx, id, hover) {
    if (!id) return;
    const col = (id - 1) % 3, row = Math.floor((id - 1) / 3);
    const left = col / 3, right = (col + 1) / 3;
    const far = row / 6, near = (row + 1) / 6;
    const corners = [project(left, far), project(right, far), project(right, near), project(left, near)];
    if (hover) {
      poly(ctx, corners, "rgba(219, 252, 204, .105)");
      return;
    }
    poly(ctx, corners, "rgba(199, 246, 97, .22)", "rgba(217, 250, 121, .90)", 1.7);
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4], c = corners[(i + 3) % 4];
      const shorten = p => {
        const length = Math.hypot(p[0] - a[0], p[1] - a[1]);
        return [a[0] + (p[0] - a[0]) * 7 / length, a[1] + (p[1] - a[1]) * 7 / length];
      };
      line(ctx, [shorten(b), a, shorten(c)], LIME, 2.6);
    }
  }

  function drawGrid(ctx, startV) {
    const farSide = startV === 0;
    ctx.strokeStyle = farSide ? "rgba(218, 245, 224, .44)" : "rgba(205, 239, 221, .28)";
    ctx.lineWidth = farSide ? 1.35 : 1.15;
    ctx.setLineDash(farSide ? [5, 5] : [4, 6]);
    for (let i = 1; i < 3; i++) {
      path(ctx, [project(i / 3, startV), project(i / 3, startV + 0.5)]); ctx.stroke();
      path(ctx, [project(0, startV + i / 6), project(1, startV + i / 6)]); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawNumbers(ctx, startV, selected, scale) {
    const farSide = startV === 0;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3);
      const [x, y] = project((i % 3 + 0.5) / 3, startV + (row + 0.5) / 6);
      const size = Math.min(24 + row, Math.max(17 + row * 1.4, 11.5 / scale));
      ctx.font = (farSide ? "650 " : "550 ") + size + 'px "DIN Alternate", "Bahnschrift", "Arial", sans-serif';
      ctx.fillStyle = selected === i + 1 ? "#eeffc1"
        : farSide ? "rgba(221, 244, 229, .78)" : "rgba(221, 244, 229, .49)";
      ctx.fillText(String(i + 1), x, y + 1.1);
    }
  }

  function drawTargets(ctx, selected, hovered, scale, landing) {
    ctx.save();
    if (hovered !== selected) drawCellFill(ctx, hovered, true);
    drawGrid(ctx, 0);
    drawCellFill(ctx, selected, false);
    drawNumbers(ctx, 0, selected, scale);
    if (landing && Number.isInteger(landing.zone) && landing.zone >= 1 && landing.zone <= 9
      && (landing.side === "player" || landing.side === "cpu")) {
      const id = landing.zone - 1;
      const v = (landing.side === "player" ? 0.5 : 0) + (Math.floor(id / 3) + 0.5) / 6;
      const [x, y] = project((id % 3 + 0.5) / 3 + 0.058, v);
      ctx.beginPath();
      ctx.ellipse(x, y + 0.9, 8.8, 4.8, 0, 0, TAU);
      ctx.lineWidth = 1.35; ctx.strokeStyle = "rgba(255, 248, 219, .80)"; ctx.stroke();
      ellipse(ctx, x, y + 0.9, 2, 1.5, "#fff5d6");
    }
    ctx.restore();
  }

  function drawNet(ctx) {
    const [x0, y] = project(-0.031, 0.5);
    const [x1] = project(1.031, 0.5);
    const top = y - 17;
    const topY = x => top + 1.35 * Math.sin(Math.PI * (x - x0) / (x1 - x0));
    const shape = [[x0, y + 1], [x0, top]];
    for (let i = 1; i <= 24; i++) {
      const x = x0 + (x1 - x0) * i / 24;
      shape.push([x, topY(x)]);
    }
    shape.push([x1, y + 1]);
    poly(ctx, shape, "rgba(12, 42, 46, .48)");
    ctx.save();
    path(ctx, shape); ctx.closePath(); ctx.clip();
    ctx.beginPath();
    for (let x = x0; x < x1; x += 4.5) { ctx.moveTo(x, top); ctx.lineTo(x, y + 1); }
    for (let dy = 4; dy < 19; dy += 4) {
      ctx.moveTo(x0, top + dy);
      ctx.quadraticCurveTo(CENTER, top + dy + 2.1, x1, top + dy);
    }
    ctx.strokeStyle = "rgba(203, 225, 212, .41)"; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.restore();
    line(ctx, shape.slice(1, -1), "#dfeddd", 2.65);
    line(ctx, [[x0, y], [x1, y]], "rgba(215, 235, 219, .66)", 1);
    for (const [x, dir] of [[x0, 1], [x1, -1]]) {
      line(ctx, [[x - dir * 2, y + 5], [x + dir * 18, y + 5]], "#112e35", 5);
      line(ctx, [[x, top - 3], [x, y + 6]], "#173c43", 5.8);
      line(ctx, [[x - 1, top - 3], [x - 1, y + 4]], "#9eb5a9", 1.3);
      line(ctx, [[x - 2.8, top - 3], [x + 2.8, top - 3]], "#d9e8d4", 1.8);
    }
  }

  function blade(ctx) {
    ctx.beginPath();
    ctx.moveTo(-6.5, 16);
    ctx.bezierCurveTo(-18, 12, -23, 1, -22, -10);
    ctx.bezierCurveTo(-21, -24, -12, -31, 0, -32);
    ctx.bezierCurveTo(14, -32, 23, -23, 23, -10);
    ctx.bezierCurveTo(23, 2, 16, 13, 6.5, 16);
    ctx.bezierCurveTo(3, 18, -3, 18, -6.5, 16);
    ctx.closePath();
  }

  function paddlePose(view, near, progress = view.stroke?.progress) {
    const facing = near ? 1 : -1;
    const side = near ? "player" : "cpu";
    const [restX, restY] = project(near ? (view.playerX ?? 0.58) : (view.aiX ?? 0.5), near ? 1.01 : -0.02);
    const baseAngle = near ? 0 : Math.PI;
    const stroke = view.stroke;
    const hand = (stroke?.side === side ? stroke.handedness : null) ?? view.competitors?.[side]?.handedness;
    const handSign = hand === "left" ? -1 : 1;
    const rest = { x: restX + (near ? 12 : 8) * facing * handSign, y: restY + (near ? -26 : -9),
      angle: baseAngle - 0.68 * handSign, face: 1 };
    if (!stroke || stroke.side !== side) return rest;

    const contact = ballScreen(stroke.contactX, stroke.contactV, CONTACT_HEIGHT);
    const reach = (near ? 1 : 0.71) * (stroke.serve ? 0.85 : 1);
    function position(lateral, forward, angle, face) {
      return { x: contact.x + lateral * reach * facing * handSign,
        y: contact.y - forward * reach * facing, angle: baseAngle + angle * handSign, face };
    }
    const forehand = stroke.hand === "forehand";
    // Offsets are in the hitter's own frame: outside is toward the racket hand.
    const windup = forehand ? position(61, -22, -1.36, 0.82) : position(-15, -16, 0.22, 0.76);
    const strike = position(0, 0, forehand ? -0.63 : 0.69, forehand ? 0.94 : 0.80);
    const finish = forehand ? position(-50, 32, 0.36, 0.76) : position(27, 32, 1.06, 0.89);
    const t = Math.min(1, Math.max(0, progress));
    let a, b, rate;
    if (t < 0.21) {
      a = rest; b = windup; rate = t / 0.21;
      rate = rate * rate * (3 - 2 * rate);
    } else if (t < 0.40) {
      a = windup; b = strike; rate = ((t - 0.21) / 0.19) ** 1.55;
    } else if (t < 0.68) {
      a = strike; b = finish; rate = 1 - (1 - (t - 0.40) / 0.28) ** 1.8;
    } else {
      a = finish; b = rest; rate = (t - 0.68) / 0.32;
      rate = rate * rate * (3 - 2 * rate);
    }
    const lerp = (a, b) => a + (b - a) * rate;
    return { x: lerp(a.x, b.x), y: lerp(a.y, b.y), angle: lerp(a.angle, b.angle), face: lerp(a.face, b.face) };
  }

  function drawPaddle(ctx, view, near, pose = paddlePose(view, near)) {
    const stroke = view.stroke;
    if (stroke?.side === (near ? "player" : "cpu") && stroke.progress > 0.29 && stroke.progress < 0.65) {
      const trace = [];
      for (let i = 5; i >= 0; i--) {
        const point = paddlePose(view, near, stroke.progress - i * 0.016);
        trace.push([point.x, point.y]);
      }
      ctx.save();
      ctx.lineCap = "round";
      line(ctx, trace, near ? "rgba(214, 244, 150, .32)" : "rgba(255, 161, 140, .35)", near ? 6 : 4);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    const scale = near ? 1.42 : 0.87;
    ctx.scale(scale * pose.face, scale * (near ? 0.86 : 0.77));
    ctx.translate(0, 8);
    // The exposed wood around the rubber and along the handle conveys blade depth.
    poly(ctx, [[-4.2, 7], [4.2, 7], [4.45, 23], [5.45, 44.1], [3.6, 46],
      [-4.1, 46], [-5.6, 44], [-4.4, 23]],
      gradient(ctx, -6, 0, 6, 0, [[0, "#937052"], [0.26, "#eed5a9"], [0.69, "#c9a27e"], [1, "#86624a"]]),
      "#775b45", 0.9);
    line(ctx, [[-2.3, 21], [-3.1, 43.5]], "rgba(248, 224, 184, .74)", 0.95);
    line(ctx, [[2.3, 20], [3.5, 43]], "rgba(105, 68, 55, .43)", 1.1);
    ctx.save(); ctx.translate(0.6, 2.1); blade(ctx); ctx.fillStyle = "#a88766"; ctx.fill(); ctx.restore();
    blade(ctx);
    ctx.fillStyle = near
      ? gradient(ctx, -20, -30, 20, 15, [[0, "#deed9a"], [0.4, "#bcdb76"], [1, "#789b50"]])
      : gradient(ctx, -22, -25, 17, 12, [[0, "#ffa790"], [0.5, "#e67a65"], [1, "#ae544c"]]);
    ctx.fill(); ctx.strokeStyle = near ? "#e1f5a9" : "#ffc3a8"; ctx.lineWidth = 1; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.fillStyle = near ? "rgba(100, 44, 39, .22)" : "rgba(219, 236, 225, .16)";
    for (let j = 0; j < 12; j++) {
      for (let i = 0; i < 12; i++) {
        const px = -23 + i * 4.2 + (j % 2) * 2.1;
        ctx.fillRect(px, -31 + j * 4.1, 0.8, 0.8);
      }
    }
    ctx.restore(); ctx.restore();
  }

  const CONTACT_HEIGHT = 12;

  function ballScreen(u, v, z) {
    const [x, landY] = project(u, v);
    const scale = 0.72 + Math.max(0, Math.min(1, v)) * 0.54;
    const r = 5.6 * scale;
    return { x, y: landY - r - z * scale, scale, r, landY };
  }

  function ballPose(view) {
    const stroke = view.stroke;
    if (stroke && stroke.progress <= 0.40) {
      return { u: stroke.contactX, v: stroke.contactV, z: CONTACT_HEIGHT };
    }
    const f = view.flight;
    if (f) {
      const t = Math.max(0, Math.min(1, f.progress));
      const u = f.from[0] + (f.to[0] - f.from[0]) * t + (f.curve || 0) * 4 * t * (1-t);
      const v = f.from[1] + (f.to[1] - f.from[1]) * t;
      const span = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
      // Paddle contacts occur above the surface. Both endpoints of a table bounce touch it.
      const departure = ["rally", "serve-first", "miss"].includes(f.kind) ? CONTACT_HEIGHT : 0;
      const arrival = f.kind === "rebound" ? CONTACT_HEIGHT : f.kind === "long-miss" ? -7 : 0;
      const arc = (20 + Math.min(1.15, span) * 56) * 4 * t * (1 - t);
      return { u, v, z: departure * (1 - t) + arrival * t + arc };
    }
    if (view.phase === "over") return null;
    if (["player", "ready", "between"].includes(view.phase) && Array.isArray(view.ball)) {
      return {u: view.ball[0], v: view.ball[1], z: CONTACT_HEIGHT};
    }
    const far = (view.phase === "ready" && view.server === "cpu") || view.phase === "cpu";
    return {u: far ? (view.aiX ?? 0.50) + 0.035 : (view.playerX ?? 0.58) - 0.04,
      v: far ? -0.018 : 0.93, z: far ? 8 : 14};
  }

  function drawBall(ctx, pose) {
    if (!pose) return;
    const { u, v, z } = pose;
    const { x, y, scale, r, landY } = ballScreen(u, v, z);
    glow(ctx, x + 1 + z * 0.04, landY, 7.5 * scale + z * 0.10, 3 * scale + z * 0.04,
      "rgba(3, 28, 28, " + (0.75 - Math.min(0.48, z / 150)) + ")");
    const paint = ctx.createRadialGradient(x - r * 0.35, y - r * 0.43, 0, x, y, r);
    paint.addColorStop(0, "#fffefa"); paint.addColorStop(0.5, "#fffdee"); paint.addColorStop(1, "#cbd9bd");
    ellipse(ctx, x, y, r, r, paint);
  }

  function mount(canvas, { onTarget } = {}) {
    const ctx = canvas.getContext("2d");
    const texture = grain();
    const background = document.createElement("canvas");
    const net = document.createElement("canvas");
    let transform, hovered = 0, pixelWidth = 0, pixelHeight = 0;
    let view = {target: 5, phase: "ready", server: "player"};

    function setWorld(layer) {
      const { scale, x, y } = transform;
      layer.setTransform(scale, 0, 0, scale, x, y);
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
      if (!w || !h) return false;
      if (w === pixelWidth && h === pixelHeight) return true;
      pixelWidth = w; pixelHeight = h;
      canvas.width = background.width = net.width = w;
      canvas.height = background.height = net.height = h;
      const scale = Math.min(w / 823, h / 478);
      const x = w / 2 - CENTER * scale, y = h / 2 - 243 * scale;
      transform = { scale, cssScale: scale / dpr, x, y };
      const bg = background.getContext("2d");
      setWorld(bg);
      drawArena(bg, {left: -x / scale, top: -y / scale, width: w / scale, height: h / scale}, texture);
      drawTable(bg, texture);
      drawGrid(bg, 0.5);
      drawNumbers(bg, 0.5, 0, transform.cssScale);
      const mesh = net.getContext("2d");
      setWorld(mesh);
      drawNet(mesh);
      return true;
    }

    function render(next) {
      view = next || view;
      if (!resize()) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(background, 0, 0);
      setWorld(ctx);
      drawTargets(ctx, Number(view.target) || 0, hovered, transform.cssScale, view.lastLanding);
      const ball = ballPose(view);
      drawPaddle(ctx, view, false);
      if (ball && ball.v < 0.5) drawBall(ctx, ball);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(net, 0, 0);
      setWorld(ctx);
      const player = paddlePose(view, true);
      glow(ctx, player.x, player.y + 28, 52, 11, "rgba(6, 30, 32, .33)");
      drawPaddle(ctx, view, true, player);
      if (ball && ball.v >= 0.5) drawBall(ctx, ball);
    }

    function targetAtEvent(event) {
      if (!transform || view.paused) return 0;
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * canvas.width / rect.width;
      const y = (event.clientY - rect.top) * canvas.height / rect.height;
      return cellAt((x - transform.x) / transform.scale, (y - transform.y) / transform.scale);
    }

    function move(event) {
      const target = targetAtEvent(event);
      canvas.style.cursor = target ? "pointer" : "default";
      if (hovered === target) return;
      hovered = target; render(view);
    }
    function leave() { hovered = 0; canvas.style.cursor = "default"; render(view); }
    function click(event) {
      const id = targetAtEvent(event);
      if (id && onTarget) onTarget(id);
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("click", click);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => render(view)) : null;
    if (observer) observer.observe(canvas);
    render(view);
    return {
      render,
      destroy() {
        observer?.disconnect();
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerleave", leave);
        canvas.removeEventListener("click", click);
      }
    };
  }

  window.PingCourt = { mount };
})();
