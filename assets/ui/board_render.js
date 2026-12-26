(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {}), layout = null;
  // FIXED 1–24 layout: Player 0 (White, top bear-off), Player 1 (Black, bottom bear-off)
  function toVis(pt, player) { return player === 0 ? pt : 23 - pt; }
  function fromVis(slot, turn) { return turn === 0 ? slot : 23 - slot; }

  // Dynamic stack step: generous for 1..3 checkers, smoothly compresses for 4..5+
  function stackStep(L, cnt) {
    if (cnt <= 1) return 0;
    var n = Math.min(cnt, 5);
    return Math.min(L.r * 1.94, (L.triH - L.r * 0.25) / (n - 1));
  }

  function barAnchor(L, player) {
    return { x: L.barX + L.barW * 0.5, y: player === 0 ? L.botY - L.innerH * 0.24 : L.topY + L.innerH * 0.24 };
  }

  function slotPos(L, pt, player, idx, cnt) {
    if (pt === 24) return barAnchor(L, player);
    if (pt < 0) return { x: L.trayX + L.trayW * 0.5, y: player === 0 ? L.topY + L.innerH * 0.2 : L.botY - L.innerH * 0.2 };
    var g = UI.tex.slotGeom(L, toVis(pt, player));
    var st = stackStep(L, Math.max(1, cnt));
    return { x: g.cx, y: g.yBase + g.dir * (L.r + 3 + idx * st) };
  }

  function drawArrow(ctx, a, b, color, width, alpha) {
    var ang = Math.atan2(b.y - a.y, b.x - a.x), head = width * 2.4 + 4;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(10,8,6,0.72)"; ctx.lineWidth = width + 2.8;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - Math.cos(ang) * 5, b.y - Math.sin(ang) * 5); ctx.stroke();
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - Math.cos(ang) * 5, b.y - Math.sin(ang) * 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.52), b.y - head * Math.sin(ang - 0.52));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.52), b.y - head * Math.sin(ang + 0.52));
    ctx.closePath(); ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(10,8,6,0.72)"; ctx.stroke();
    ctx.restore();
  }

  function drawRing(ctx, x, y, r, color, lw) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.stroke();
  }

  function render(canvas, state, session, hintMove, hintColor) {
    var rect = canvas.getBoundingClientRect(); if (rect.width < 40 || rect.height < 40) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    var ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var tex = UI.tex, theme = UI.themes.get(), L = (layout = tex.computeLayout(rect.width, rect.height));
    var af = UI.anim ? UI.anim.getFrame() : { board: null, flights: [], stepHl: null, diceAnim: null, animMove: null };
    var am = af.animMove;
    ctx.drawImage(tex.buildBackground(L, dpr), 0, 0, L.w, L.h);
    if (!state) return;

    var turn = state.turn;
    var p0 = af.board ? af.board.p0 : (session ? (turn === 0 ? session.active : session.opp) : state.player0);
    var p1 = af.board ? af.board.p1 : (session ? (turn === 1 ? session.active : session.opp) : state.player1);
    var off = af.board ? af.board.off : (session ? session.off : state.borne_off);
    var sources = session && !af.board && !am ? session.getSources() : [];
    var targets = session && !af.board && !am && session.selected !== null ? session.getTargetsInfoFrom(session.selected) : [];

    if (af.stepHl) {
      var sa = slotPos(L, af.stepHl.fromPt, af.stepHl.player, 0, 1);
      var ta = slotPos(L, af.stepHl.toPt, af.stepHl.player, Math.max(0, Math.min(am ? am.newTo : 1, 5) - 1), am ? am.newTo : 1);
      ctx.save(); ctx.globalAlpha = 0.24;
      ctx.fillStyle = "#c98b2e"; ctx.beginPath(); ctx.arc(sa.x, sa.y, L.r * 1.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#2b8a57"; ctx.beginPath(); ctx.arc(ta.x, ta.y, L.r * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Checkers on all 24 points with smooth compression/expansion on from & to during flight
    for (var sIdx = 0; sIdx < 24; sIdx++) {
      var n0 = p0[sIdx], n1 = p1[23 - sIdx], pl = n0 > 0 ? 0 : (n1 > 0 ? 1 : -1), cnt = pl === 0 ? n0 : (pl === 1 ? n1 : 0);
      if (cnt <= 0) continue;
      var plPt = toVis(sIdx, pl);
      if (am && am.hit && pl !== am.player && plPt === 23 - am.toPt) continue; /* blot drawn by delayed hit flight */

      var oldC = cnt, newC = cnt, drawCnt = cnt, badgeCnt = cnt;
      if (am && pl === am.player && plPt === am.fromPt) {
        oldC = am.oldFrom; newC = am.newFrom; drawCnt = newC; badgeCnt = newC;
      } else if (am && pl === am.player && plPt === am.toPt) {
        oldC = am.oldTo; newC = am.newTo; drawCnt = oldC; badgeCnt = oldC;
      }
      if (drawCnt <= 0) continue;

      var gm = tex.slotGeom(L, sIdx), drawn = Math.min(drawCnt, 5);
      var st0 = stackStep(L, Math.max(1, oldC)), st1 = stackStep(L, Math.max(1, newC));
      var st = st0 + (st1 - st0) * (am ? am.t : 0);
      for (var c = 0; c < drawn; c++) {
        var lbl = (c === drawn - 1 && badgeCnt > 5) ? badgeCnt : 0;
        tex.drawChecker(ctx, gm.cx, gm.yBase + gm.dir * (L.r + 3 + c * st), L.r, pl, lbl, 0, dpr);
      }
      var actPt = fromVis(sIdx, turn), topY = gm.yBase + gm.dir * (L.r + 3 + (drawn - 1) * st);
      if (pl === turn && session && !am && session.selected === actPt) drawRing(ctx, gm.cx, topY, L.r + 2.5, "#f0b429", 3);
      else if (pl === turn && sources.indexOf(actPt) >= 0 && session && !am && session.selected === null) drawRing(ctx, gm.cx, topY, L.r + 1.8, "rgba(74,222,128,0.88)", 2.2);
    }

    // Bar checkers (White enters bottom-left, Black enters top-left)
    [0, 1].forEach(function (bp) {
      var bc = bp === 0 ? p0[24] : p1[24];
      if (am && am.player === bp && am.fromPt === 24) bc = am.newFrom;
      if (bc <= 0) return;
      var ba = barAnchor(L, bp);
      tex.drawChecker(ctx, ba.x, ba.y, L.r * 0.9, bp, bc > 1 ? bc : 0, 0, dpr);
      if (turn === bp && session && !am && session.selected === 24) drawRing(ctx, ba.x, ba.y, L.r * 0.9 + 2.5, "#f0b429", 3);
    });

    // LEFT bear-off tray: crisp single source of Pip Count
    tex.drawTrayChips(ctx, L, off[0], 0); tex.drawTrayChips(ctx, L, off[1], 1);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = theme.trayLabel; ctx.font = "800 " + Math.max(10, Math.round(L.trayW * 0.26)) + "px ui-monospace,monospace";
    ctx.fillText("Б:" + off[0], L.trayX + L.trayW * 0.5, L.topY + 13);
    ctx.fillText("Ч:" + off[1], L.trayX + L.trayW * 0.5, L.botY - 13);
    ctx.fillStyle = theme.pipLabel; ctx.font = "900 " + Math.max(11, Math.round(L.trayW * 0.30)) + "px ui-monospace,monospace";
    ctx.fillText((state.pips ? state.pips[0] : 167) + "p", L.trayX + L.trayW * 0.5, L.midY - 11);
    ctx.fillText((state.pips ? state.pips[1] : 167) + "p", L.trayX + L.trayW * 0.5, L.midY + 12);

    for (var ti = 0; ti < targets.length; ti++) {
      var info = targets[ti], tgt = info.to, multi = info.steps.length > 1;
      if (tgt < 0) {
        var ty = turn === 0 ? L.topY + 22 : L.midY + 24, th = L.innerH * 0.36;
        ctx.fillStyle = multi ? "rgba(212,155,47,0.32)" : "rgba(56,161,105,0.32)";
        ctx.strokeStyle = multi ? "#f0b429" : "#4ade80"; ctx.lineWidth = 2.4;
        ctx.fillRect(L.trayX + 2, ty, L.trayW - 4, th); ctx.strokeRect(L.trayX + 2, ty, L.trayW - 4, th);
        if (multi) {
          ctx.strokeStyle = "rgba(255,244,210,0.85)"; ctx.lineWidth = 1.1; ctx.strokeRect(L.trayX + 5, ty + 3, L.trayW - 10, th - 6);
          ctx.fillStyle = "#fff6de"; ctx.font = "800 " + Math.max(10, Math.round(L.trayW * 0.3)) + "px system-ui,sans-serif";
          ctx.fillText("×" + info.steps.length, L.trayX + L.trayW * 0.5, ty + th * 0.5);
        }
      } else {
        var tg = tex.slotGeom(L, toVis(tgt, turn)), cy = tg.yBase + tg.dir * (L.triH * 0.55);
        ctx.beginPath(); ctx.arc(tg.cx, cy, L.r * (multi ? 0.5 : 0.43), 0, Math.PI * 2);
        ctx.fillStyle = multi ? "rgba(217,140,30,0.92)" : "rgba(38,158,96,0.9)"; ctx.fill();
        drawRing(ctx, tg.cx, cy, L.r * (multi ? 0.58 : 0.5), "#fff8e8", multi ? 1.5 : 1.3);
        if (multi) {
          drawRing(ctx, tg.cx, cy, L.r * 0.71, "rgba(240,180,41,0.86)", 1.3);
          ctx.fillStyle = "#fffbf0"; ctx.font = "800 " + Math.max(9, Math.round(L.r * 0.68)) + "px system-ui,sans-serif";
          ctx.fillText(String(info.steps.length), tg.cx, cy + 0.5);
        }
      }
    }

    if (hintMove && hintMove[0] >= 0) {
      var hCol = hintColor || "#f59e0b";
      for (var hi = 0; hi < 8 && hintMove[hi] >= 0; hi += 2) {
        var h0 = slotPos(L, hintMove[hi], turn, 0, 1), h1 = slotPos(L, hintMove[hi + 1], turn, 0, 1);
        drawArrow(ctx, h0, h1, hCol, 4.4, 0.94);
      }
    }

    var dObj = af.diceAnim, dVals = dObj ? dObj.vals : state.dice, dPl = dObj ? dObj.player : turn;
    if (dVals && dVals[0] > 0) {
      var ds = Math.min(L.ptW * 0.84, L.innerH * 0.14), gap = Math.max(16, ds * 0.46) + (dObj ? dObj.spread : 0);
      var midX = (dPl === 0 ? L.rightX : L.leftX) + L.ptW * 3;
      var rem = session && !dObj ? session.remDice.slice() : [dVals[0], dVals[1]];
      for (var di = 0; di < 2; di++) {
        var dv = dVals[di], rIdx = rem.indexOf(dv), used = session && !dObj ? rIdx < 0 : false;
        if (rIdx >= 0) rem.splice(rIdx, 1);
        var x = di === 0 ? (midX - ds - gap * 0.5) : (midX + gap * 0.5);
        var y = L.midY - ds * 0.5 + (dObj ? (di === 0 ? dObj.yOff0 : dObj.yOff1) : 0);
        tex.drawDie(ctx, x, y, ds, dv, dPl, used, dObj ? (di === 0 ? dObj.rot0 : dObj.rot1) : 0, dObj ? dObj.scale : 1, dObj ? dObj.alpha : 1);
      }
    }
    tex.drawCube(ctx, L.barX + L.barW * 0.5, L.midY, Math.min(L.barW * 0.72, L.innerH * 0.105), state.cube || 1);

    // Flying checkers: exact start slot (oldFromCnt) -> exact final slot (newToCnt), zero jump at landing
    for (var fi = 0; fi < af.flights.length; fi++) {
      var fl = af.flights[fi]; if (!fl.visible) continue;
      var sIdx0 = Math.max(0, Math.min(fl.oldFromCnt || 1, 5) - 1);
      var eIdx1 = Math.max(0, Math.min(fl.newToCnt || 1, 5) - 1);
      var a0 = slotPos(L, fl.fromPt, fl.player, sIdx0, fl.oldFromCnt || 1);
      var a1 = slotPos(L, fl.toPt, fl.player, eIdx1, fl.newToCnt || 1);
      var arc = Math.sin(fl.t * Math.PI), liftH = Math.min(L.innerH * 0.14, 42) * (fl.arc || 1);
      var flyLbl = (fl.newToCnt > 5 && fl.toPt !== 24 && fl.t > 0.72) ? fl.newToCnt : 0;
      tex.drawChecker(ctx, a0.x + (a1.x - a0.x) * fl.t, a0.y + (a1.y - a0.y) * fl.t - arc * liftH, L.r, fl.player, flyLbl, arc, dpr);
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
