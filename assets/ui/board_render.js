(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {}), layout = null;
  // FIXED 1–24 layout from Player 0 (White, bottom-left home next to LEFT bear-off tray)
  function toVis(pt, player) { return player === 0 ? pt : 23 - pt; }
  function fromVis(slot, turn) { return turn === 0 ? slot : 23 - slot; }
  function stackStep(L, cnt) { return Math.min(L.r * 1.94, (L.triH - L.r) / Math.max(4, Math.min(cnt, 5) - 1 || 1)); }

  function anchor(L, pt, player, p0, p1) {
    if (pt === 24) return { x: L.barX + L.barW * 0.5, y: player === 0 ? L.botY - L.innerH * 0.24 : L.topY + L.innerH * 0.24 };
    if (pt < 0) return { x: L.trayX + L.trayW * 0.5, y: player === 0 ? L.topY + L.innerH * 0.2 : L.botY - L.innerH * 0.2 };
    var slot = toVis(pt, player), g = UI.tex.slotGeom(L, slot);
    var cnt = p0 && p1 ? (player === 0 ? p0[slot] : p1[23 - slot]) : 1;
    var idx = Math.max(0, Math.min(cnt, 5) - 1), st = stackStep(L, Math.max(1, cnt));
    return { x: g.cx, y: g.yBase + g.dir * (L.r + 3 + idx * st) };
  }

  function drawArrow(ctx, a, b, color, width, alpha) {
    var ang = Math.atan2(b.y - a.y, b.x - a.x), head = width * 2.5 + 3;
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - Math.cos(ang) * 4, b.y - Math.sin(ang) * 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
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
    var tex = UI.tex, L = (layout = tex.computeLayout(rect.width, rect.height));
    var af = UI.anim ? UI.anim.getFrame() : { board: null, flights: [], stepHl: null, diceAnim: null };
    ctx.drawImage(tex.buildBackground(L, dpr), 0, 0, L.w, L.h);
    if (!state) return;

    var turn = state.turn;
    var p0 = af.board ? af.board.p0 : (session ? (turn === 0 ? session.active : session.opp) : state.player0);
    var p1 = af.board ? af.board.p1 : (session ? (turn === 1 ? session.active : session.opp) : state.player1);
    var off = af.board ? af.board.off : (session ? session.off : state.borne_off);
    var sources = session && !af.board ? session.getSources() : [];
    var targets = session && !af.board && session.selected !== null ? session.getTargetsInfoFrom(session.selected) : [];

    // Subtle glowing circle on active flying step's source & target
    if (af.stepHl) {
      var sa = anchor(L, af.stepHl.fromPt, af.stepHl.player), ta = anchor(L, af.stepHl.toPt, af.stepHl.player);
      ctx.save(); ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#c98b2e"; ctx.beginPath(); ctx.arc(sa.x, sa.y, L.r * 1.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2b8a57"; ctx.beginPath(); ctx.arc(ta.x, ta.y, L.r * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Checkers on all 24 points
    for (var sIdx = 0; sIdx < 24; sIdx++) {
      var n0 = p0[sIdx], n1 = p1[23 - sIdx], pl = n0 > 0 ? 0 : (n1 > 0 ? 1 : -1), cnt = pl === 0 ? n0 : (pl === 1 ? n1 : 0);
      if (cnt <= 0) continue;
      var gm = tex.slotGeom(L, sIdx), step = stackStep(L, cnt), drawn = Math.min(cnt, 5);
      for (var c = 0; c < drawn; c++) tex.drawChecker(ctx, gm.cx, gm.yBase + gm.dir * (L.r + 3 + c * step), L.r, pl, c === drawn - 1 && cnt > 5 ? cnt : 0, 0);
      var actPt = fromVis(sIdx, turn), topY = gm.yBase + gm.dir * (L.r + 3 + (drawn - 1) * step);
      if (pl === turn && session && !af.board && session.selected === actPt) drawRing(ctx, gm.cx, topY, L.r + 2.5, "#d49b2f", 3);
      else if (pl === turn && sources.indexOf(actPt) >= 0 && session && session.selected === null) drawRing(ctx, gm.cx, topY, L.r + 1.8, "rgba(42,138,87,0.85)", 2.2);
    }

    // Bar checkers (White enters bottom-left, Black enters top-left)
    if (p0[24] > 0) {
      var by0 = L.botY - L.innerH * 0.24;
      tex.drawChecker(ctx, L.barX + L.barW * 0.5, by0, L.r * 0.9, 0, p0[24] > 1 ? p0[24] : 0, 0);
      if (turn === 0 && session && !af.board && session.selected === 24) drawRing(ctx, L.barX + L.barW * 0.5, by0, L.r * 0.9 + 2.5, "#d49b2f", 3);
    }
    if (p1[24] > 0) {
      var by1 = L.topY + L.innerH * 0.24;
      tex.drawChecker(ctx, L.barX + L.barW * 0.5, by1, L.r * 0.9, 1, p1[24] > 1 ? p1[24] : 0, 0);
      if (turn === 1 && session && !af.board && session.selected === 24) drawRing(ctx, L.barX + L.barW * 0.5, by1, L.r * 0.9 + 2.5, "#d49b2f", 3);
    }

    // LEFT bear-off tray: White (Б) top, Black (Ч) bottom
    tex.drawTrayChips(ctx, L, off[0], 0);
    tex.drawTrayChips(ctx, L, off[1], 1);
    ctx.fillStyle = "#f2e4ca"; ctx.font = "700 " + Math.max(10, Math.round(L.trayW * 0.27)) + "px ui-monospace,monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("Б:" + off[0], L.trayX + L.trayW * 0.5, L.topY + 13);
    ctx.fillText("Ч:" + off[1], L.trayX + L.trayW * 0.5, L.botY - 13);
    ctx.fillStyle = "#d9b472";
    ctx.fillText(state.pips[0] + "p", L.trayX + L.trayW * 0.5, L.midY - 10);
    ctx.fillText(state.pips[1] + "p", L.trayX + L.trayW * 0.5, L.midY + 11);

    // Legal targets (single & combined 2/3/4-die chains + LEFT bear-off tray)
    for (var ti = 0; ti < targets.length; ti++) {
      var info = targets[ti], tgt = info.to, multi = info.steps.length > 1;
      if (tgt < 0) {
        var ty = turn === 0 ? L.topY + 22 : L.midY + 24, th = L.innerH * 0.36;
        ctx.fillStyle = multi ? "rgba(212,155,47,0.28)" : "rgba(56,161,105,0.28)";
        ctx.strokeStyle = multi ? "#e0a93e" : "#48bb78"; ctx.lineWidth = 2.4;
        ctx.fillRect(L.trayX + 2, ty, L.trayW - 4, th); ctx.strokeRect(L.trayX + 2, ty, L.trayW - 4, th);
        if (multi) {
          ctx.strokeStyle = "rgba(255,244,210,0.85)"; ctx.lineWidth = 1.1; ctx.strokeRect(L.trayX + 5, ty + 3, L.trayW - 10, th - 6);
          ctx.fillStyle = "#fff6de"; ctx.font = "800 " + Math.max(10, Math.round(L.trayW * 0.3)) + "px system-ui,sans-serif";
          ctx.fillText("×" + info.steps.length, L.trayX + L.trayW * 0.5, ty + th * 0.5);
        }
      } else {
        var tg = tex.slotGeom(L, toVis(tgt, turn)), cy = tg.yBase + tg.dir * (L.triH * 0.55);
        ctx.beginPath(); ctx.arc(tg.cx, cy, L.r * (multi ? 0.5 : 0.43), 0, Math.PI * 2);
        ctx.fillStyle = multi ? "rgba(208,136,36,0.9)" : "rgba(42,138,87,0.88)"; ctx.fill();
        drawRing(ctx, tg.cx, cy, L.r * (multi ? 0.58 : 0.5), "#fff8e8", multi ? 1.5 : 1.3);
        if (multi) {
          drawRing(ctx, tg.cx, cy, L.r * 0.71, "rgba(208,136,36,0.82)", 1.3);
          ctx.fillStyle = "#fffbf0"; ctx.font = "800 " + Math.max(9, Math.round(L.r * 0.68)) + "px system-ui,sans-serif";
          ctx.fillText(String(info.steps.length), tg.cx, cy + 0.5);
        }
      }
    }

    // Arrows ONLY on explicit Hint button press
    if (hintMove && hintMove[0] >= 0) {
      for (var hi = 0; hi < 8 && hintMove[hi] >= 0; hi += 2)
        drawArrow(ctx, anchor(L, hintMove[hi], turn), anchor(L, hintMove[hi + 1], turn), "#b87414", 4.2, 0.92);
    }

    // Dice & doubling cube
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

    // Flying checkers on top with smooth arc lift & soft shadow
    for (var fi = 0; fi < af.flights.length; fi++) {
      var fl = af.flights[fi], a0 = anchor(L, fl.fromPt, fl.player, p0, p1), a1 = anchor(L, fl.toPt, fl.player, p0, p1);
      var arc = Math.sin(fl.t * Math.PI), liftH = Math.min(L.innerH * 0.13, 38) * (fl.arc || 1);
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
    return fromVis(y < L.midY ? col : 23 - col, state.turn);
  }

  UI.board = { render: render, hitTest: hitTest };
})();
