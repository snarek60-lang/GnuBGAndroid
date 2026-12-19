(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {}), layout = null;
  // FIXED 1–24 layout from Player 0 (White, bottom) perspective at all times
  function toVis(pt, player) { return player === 0 ? pt : 23 - pt; }
  function fromVis(slot, turn) { return turn === 0 ? slot : 23 - slot; }

  function computeLayout(w, h) {
    var frame = Math.max(9, Math.round(Math.min(w, h) * 0.032)), numH = Math.max(14, Math.round(h * 0.052));
    var innerW = w - frame * 2, innerH = h - frame * 2 - numH * 2;
    var barW = innerW * 0.068, trayW = innerW * 0.088, ptW = (innerW - barW - trayW) / 12;
    var topY = frame + numH, botY = topY + innerH, triH = innerH * 0.43, r = Math.min(ptW * 0.44, triH / 5.35);
    var leftX = frame, barX = leftX + ptW * 6, rightX = barX + barW, trayX = rightX + ptW * 6 + 3;
    return { w: w, h: h, frame: frame, numH: numH, innerW: innerW, innerH: innerH, barW: barW, trayW: trayW - 3,
      ptW: ptW, topY: topY, botY: botY, midY: (topY + botY) * 0.5, triH: triH, r: r, leftX: leftX, barX: barX, rightX: rightX, trayX: trayX };
  }
  function slotGeom(L, slot) {
    var isTop = slot >= 12, col = isTop ? slot - 12 : 11 - slot;
    var x = col < 6 ? L.leftX + col * L.ptW : L.rightX + (col - 6) * L.ptW;
    return { x: x, cx: x + L.ptW * 0.5, isTop: isTop, yBase: isTop ? L.topY : L.botY, dir: isTop ? 1 : -1 };
  }
  function stackStep(L, cnt) { return Math.min(L.r * 1.94, (L.triH - L.r) / Math.max(4, Math.min(cnt, 5) - 1 || 1)); }
  function anchor(L, pt, player, p0, p1) {
    if (pt === 24) return { x: L.barX + L.barW * 0.5, y: player === 0 ? L.topY + L.innerH * 0.24 : L.botY - L.innerH * 0.24 };
    if (pt < 0) return { x: L.trayX + L.trayW * 0.5, y: player === 0 ? L.botY - L.innerH * 0.2 : L.topY + L.innerH * 0.2 };
    var slot = toVis(pt, player), g = slotGeom(L, slot), cnt = p0 && p1 ? (player === 0 ? p0[slot] : p1[23 - slot]) : 1;
    var idx = Math.max(0, Math.min(cnt, 5) - 1), st = stackStep(L, Math.max(1, cnt));
    return { x: g.cx, y: g.yBase + g.dir * (L.r + 3 + idx * st) };
  }
  function drawArrow(ctx, a, b, color, width, alpha, dashed) {
    var ang = Math.atan2(b.y - a.y, b.x - a.x), head = width * 2.5 + 3;
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.globalAlpha = alpha;
    if (dashed) ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - Math.cos(ang) * 4, b.y - Math.sin(ang) * 4); ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.52), b.y - head * Math.sin(ang - 0.52));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.52), b.y - head * Math.sin(ang + 0.52));
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function drawRing(ctx, x, y, r, color, lw) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.stroke();
  }

  function render(canvas, state, session, hintMove) {
    var rect = canvas.getBoundingClientRect(); if (rect.width < 40 || rect.height < 40) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    var ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var L = (layout = computeLayout(rect.width, rect.height)), tex = UI.tex;
    var af = UI.anim ? UI.anim.getFrame() : { board: null, flights: [], stepHl: null, diceAnim: null, trails: [] };
    ctx.drawImage(tex.buildBackground(L, dpr), 0, 0, L.w, L.h);
    if (!state) return;

    var turn = state.turn;
    var p0 = af.board ? af.board.p0 : (session ? (turn === 0 ? session.active : session.opp) : state.player0);
    var p1 = af.board ? af.board.p1 : (session ? (turn === 1 ? session.active : session.opp) : state.player1);
    var off = af.board ? af.board.off : (session ? session.off : state.borne_off);
    var sources = session && !af.board ? session.getSources() : [];
    var targets = session && !af.board && session.selected !== null ? session.getTargetsFrom(session.selected) : [];

    if (af.stepHl) {
      var sa = anchor(L, af.stepHl.fromPt, af.stepHl.player), ta = anchor(L, af.stepHl.toPt, af.stepHl.player);
      ctx.save(); ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#ffd966"; ctx.beginPath(); ctx.arc(sa.x, sa.y, L.r * 1.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#68d39b"; ctx.beginPath(); ctx.arc(ta.x, ta.y, L.r * 1.25, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (var sIdx = 0; sIdx < 24; sIdx++) {
      var n0 = p0[sIdx], n1 = p1[23 - sIdx], pl = n0 > 0 ? 0 : (n1 > 0 ? 1 : -1), cnt = pl === 0 ? n0 : (pl === 1 ? n1 : 0);
      if (cnt <= 0) continue;
      var gm = slotGeom(L, sIdx), step = stackStep(L, cnt), drawn = Math.min(cnt, 5);
      for (var c = 0; c < drawn; c++) tex.drawChecker(ctx, gm.cx, gm.yBase + gm.dir * (L.r + 3 + c * step), L.r, pl, c === drawn - 1 && cnt > 5 ? cnt : 0, 0);
      var actPt = fromVis(sIdx, turn), topY = gm.yBase + gm.dir * (L.r + 3 + (drawn - 1) * step);
      if (pl === turn && session && !af.board && session.selected === actPt) drawRing(ctx, gm.cx, topY, L.r + 2.5, "#ffd966", 3);
      else if (pl === turn && sources.indexOf(actPt) >= 0 && session && session.selected === null) drawRing(ctx, gm.cx, topY, L.r + 1.8, "rgba(104,211,155,0.82)", 2.2);
    }
    if (p0[24] > 0) {
      var by0 = L.topY + L.innerH * 0.24;
      tex.drawChecker(ctx, L.barX + L.barW * 0.5, by0, L.r * 0.9, 0, p0[24] > 1 ? p0[24] : 0, 0);
      if (turn === 0 && session && !af.board && session.selected === 24) drawRing(ctx, L.barX + L.barW * 0.5, by0, L.r * 0.9 + 2.5, "#ffd966", 3);
    }
    if (p1[24] > 0) {
      var by1 = L.botY - L.innerH * 0.24;
      tex.drawChecker(ctx, L.barX + L.barW * 0.5, by1, L.r * 0.9, 1, p1[24] > 1 ? p1[24] : 0, 0);
      if (turn === 1 && session && !af.board && session.selected === 24) drawRing(ctx, L.barX + L.barW * 0.5, by1, L.r * 0.9 + 2.5, "#ffd966", 3);
    }
    ctx.fillStyle = "#e8dac0"; ctx.font = "700 " + Math.max(10, Math.round(L.trayW * 0.28)) + "px ui-monospace,monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Ч:" + off[1], L.trayX + L.trayW * 0.5, L.topY + 14);
    ctx.fillText("Б:" + off[0], L.trayX + L.trayW * 0.5, L.botY - 14);
    ctx.fillStyle = "#68d39b";
    ctx.fillText(state.pips[1] + "p", L.trayX + L.trayW * 0.5, L.midY - 10);
    ctx.fillText(state.pips[0] + "p", L.trayX + L.trayW * 0.5, L.midY + 12);

    for (var ti = 0; ti < targets.length; ti++) {
      var tgt = targets[ti];
      if (tgt < 0) {
        var ty = turn === 0 ? L.midY + 26 : L.topY + 24;
        ctx.fillStyle = "rgba(104,211,155,0.28)"; ctx.strokeStyle = "#68d39b"; ctx.lineWidth = 2.4;
        ctx.fillRect(L.trayX + 2, ty, L.trayW - 4, L.innerH * 0.34); ctx.strokeRect(L.trayX + 2, ty, L.trayW - 4, L.innerH * 0.34);
      } else {
        var tg = slotGeom(L, toVis(tgt, turn));
        ctx.beginPath(); ctx.arc(tg.cx, tg.yBase + tg.dir * (L.triH * 0.55), L.r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(104,211,155,0.88)"; ctx.fill(); drawRing(ctx, tg.cx, tg.yBase + tg.dir * (L.triH * 0.55), L.r * 0.52, "#e8fff2", 1.3);
      }
    }
    if (af.trails && af.trails.length > 0) {
      for (var tr = 0; tr < af.trails.length; tr++) {
        var it = af.trails[tr], cur = af.stepHl && tr === af.trails.length - 1;
        drawArrow(ctx, anchor(L, it.fromPt, it.player), anchor(L, it.toPt, it.player),
          cur ? "#ffd966" : "#f0c978", cur ? 3.8 : 2.6, cur ? 0.92 : 0.44, !cur);
      }
    }
    if (hintMove && hintMove[0] >= 0) {
      for (var hi = 0; hi < 8 && hintMove[hi] >= 0; hi += 2)
        drawArrow(ctx, anchor(L, hintMove[hi], turn), anchor(L, hintMove[hi + 1], turn), "#ffd966", 4, 0.92, false);
    }
    var dObj = af.diceAnim, dVals = dObj ? dObj.vals : state.dice, dPl = dObj ? dObj.player : turn;
    if (dVals && dVals[0] > 0) {
      var ds = Math.min(L.ptW * 0.86, L.innerH * 0.145), dy = L.midY - ds * 0.5 + (dObj ? dObj.yOff : 0);
      var dx = dPl === 0 ? L.rightX + L.ptW * 1.9 : L.leftX + L.ptW * 1.9;
      var rem = session && !dObj ? session.remDice.slice() : [dVals[0], dVals[1]];
      for (var di = 0; di < 2; di++) {
        var dv = dVals[di], rIdx = rem.indexOf(dv), used = session && !dObj ? rIdx < 0 : false;
        if (rIdx >= 0) rem.splice(rIdx, 1);
        tex.drawDie(ctx, dx + di * (ds + 9), dy, ds, dv, dPl, used, dObj ? (di === 0 ? dObj.rot0 : dObj.rot1) : 0, dObj ? dObj.scale : 1);
      }
    }
    tex.drawCube(ctx, L.barX + L.barW * 0.5, L.midY, Math.min(L.barW * 0.72, L.innerH * 0.105), state.cube || 1);
    for (var fi = 0; fi < af.flights.length; fi++) {
      var fl = af.flights[fi], a0 = anchor(L, fl.fromPt, fl.player, p0, p1), a1 = anchor(L, fl.toPt, fl.player, p0, p1);
      var arc = Math.sin(fl.t * Math.PI), liftH = Math.min(L.innerH * 0.12, 34) * (fl.arc || 1);
      tex.drawChecker(ctx, a0.x + (a1.x - a0.x) * fl.t, a0.y + (a1.y - a0.y) * fl.t - arc * liftH, L.r, fl.player, 0, arc);
    }
  }
  function hitTest(canvas, clientX, clientY, state) {
    if (!layout || !state) return null;
    var r = canvas.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top, L = layout;
    if (x >= L.trayX && x <= L.trayX + L.trayW && y >= L.topY && y <= L.botY) return -1;
    if (x >= L.barX && x <= L.barX + L.barW && y >= L.topY && y <= L.botY) return 24;
    var col = x >= L.leftX && x < L.barX ? Math.floor((x - L.leftX) / L.ptW) : (x >= L.rightX && x < L.rightX + L.ptW * 6 ? 6 + Math.floor((x - L.rightX) / L.ptW) : -1);
    if (col < 0 || col > 11 || y < L.topY || y > L.botY) return null;
    return fromVis(y < L.midY ? 12 + col : 11 - col, state.turn);
  }
  UI.board = { render: render, hitTest: hitTest };
})();
