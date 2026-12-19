(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var layout = null;

  function toVis(pt, turn) { return turn === 0 ? pt : 23 - pt; }
  function fromVis(slot, turn) { return turn === 0 ? slot : 23 - slot; }

  function computeLayout(w, h) {
    var frame = Math.max(8, Math.round(Math.min(w, h) * 0.032));
    var numH = Math.max(14, Math.round(h * 0.052));
    var innerW = w - frame * 2, innerH = h - frame * 2 - numH * 2;
    var barW = innerW * 0.068, trayW = innerW * 0.088;
    var ptW = (innerW - barW - trayW) / 12;
    var topY = frame + numH, botY = topY + innerH;
    var triH = innerH * 0.43;
    var r = Math.min(ptW * 0.45, triH / 5.4);
    var leftX = frame, barX = leftX + ptW * 6, rightX = barX + barW, trayX = rightX + ptW * 6 + 3;
    return { w: w, h: h, frame: frame, numH: numH, innerW: innerW, innerH: innerH,
      barW: barW, trayW: trayW - 3, ptW: ptW, topY: topY, botY: botY, midY: (topY + botY) * 0.5,
      triH: triH, r: r, leftX: leftX, barX: barX, rightX: rightX, trayX: trayX };
  }

  function slotGeom(L, slot) {
    var isTop = slot >= 12;
    var col = isTop ? slot - 12 : 11 - slot;
    var x = col < 6 ? L.leftX + col * L.ptW : L.rightX + (col - 6) * L.ptW;
    return { x: x, cx: x + L.ptW * 0.5, isTop: isTop, yBase: isTop ? L.topY : L.botY, dir: isTop ? 1 : -1 };
  }

  function drawChecker(ctx, cx, cy, r, player, countLabel) {
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    if (player === 0) {
      g.addColorStop(0, "#fffbf0"); g.addColorStop(0.75, "#e2d6bc"); g.addColorStop(1, "#aa9b7f");
    } else {
      g.addColorStop(0, "#5c6460"); g.addColorStop(0.65, "#232a27"); g.addColorStop(1, "#0d1210");
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.2, r * 0.09);
    ctx.strokeStyle = player === 0 ? "#85765c" : "#080b0a"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.lineWidth = 1; ctx.strokeStyle = player === 0 ? "rgba(120,100,70,0.35)" : "rgba(255,255,255,0.16)"; ctx.stroke();
    if (countLabel) {
      ctx.fillStyle = player === 0 ? "#201a12" : "#f2f5f3";
      ctx.font = "700 " + Math.round(r * 0.95) + "px system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(countLabel), cx, cy + 0.5);
    }
  }

  function drawDie(ctx, x, y, s, val, player, dimmed) {
    ctx.save(); ctx.globalAlpha = dimmed ? 0.38 : 1;
    ctx.fillStyle = player === 0 ? "#f4eee0" : "#222926";
    ctx.strokeStyle = player === 0 ? "#9c8d71" : "#6c7e76"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, s, s, s * 0.2); ctx.fill(); ctx.stroke();
    var p = { 1:[[.5,.5]], 2:[[.26,.26],[.74,.74]], 3:[[.26,.26],[.5,.5],[.74,.74]],
      4:[[.26,.26],[.74,.26],[.26,.74],[.74,.74]], 5:[[.26,.26],[.74,.26],[.5,.5],[.26,.74],[.74,.74]],
      6:[[.26,.22],[.74,.22],[.26,.5],[.74,.5],[.26,.78],[.74,.78]] }[val] || [];
    ctx.fillStyle = player === 0 ? "#181d1a" : "#f2ede2";
    for (var i = 0; i < p.length; i++) {
      ctx.beginPath(); ctx.arc(x + p[i][0] * s, y + p[i][1] * s, s * 0.095, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function pointAnchor(L, pt, turn) {
    if (pt === 24) return { x: L.barX + L.barW * 0.5, y: turn === 0 ? L.topY + L.innerH * 0.24 : L.botY - L.innerH * 0.24 };
    if (pt < 0) return { x: L.trayX + L.trayW * 0.5, y: turn === 0 ? L.botY - L.innerH * 0.22 : L.topY + L.innerH * 0.22 };
    var g = slotGeom(L, toVis(pt, turn));
    return { x: g.cx, y: g.yBase + g.dir * (L.triH * 0.52) };
  }

  function drawArrow(ctx, a, b) {
    var ang = Math.atan2(b.y - a.y, b.x - a.x), head = 11;
    ctx.save(); ctx.strokeStyle = "#ffd966"; ctx.fillStyle = "#ffd966";
    ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - head * Math.cos(ang - 0.5), b.y - head * Math.sin(ang - 0.5));
    ctx.lineTo(b.x - head * Math.cos(ang + 0.5), b.y - head * Math.sin(ang + 0.5));
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function render(canvas, state, session, hintMove) {
    var rect = canvas.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var L = (layout = computeLayout(rect.width, rect.height));
    ctx.fillStyle = "#4b3322"; ctx.fillRect(0, 0, L.w, L.h);
    ctx.fillStyle = "#174b37";
    ctx.fillRect(L.leftX, L.topY, L.ptW * 6, L.innerH);
    ctx.fillRect(L.rightX, L.topY, L.ptW * 6, L.innerH);
    ctx.fillStyle = "#3c281a"; ctx.fillRect(L.barX, L.topY, L.barW, L.innerH);
    ctx.fillStyle = "#11281f"; ctx.fillRect(L.trayX, L.topY, L.trayW, L.innerH);

    if (!state) return;
    var turn = state.turn;
    var p0 = session ? (turn === 0 ? session.active : session.opp) : state.player0;
    var p1 = session ? (turn === 1 ? session.active : session.opp) : state.player1;
    var off = session ? session.off : state.borne_off;
    var sources = session ? session.getSources() : [];
    var targets = session && session.selected !== null ? session.getTargetsFrom(session.selected) : [];

    for (var slot = 0; slot < 24; slot++) {
      var g = slotGeom(L, slot);
      ctx.beginPath(); ctx.moveTo(g.x + 1, g.yBase);
      ctx.lineTo(g.cx, g.yBase + g.dir * L.triH); ctx.lineTo(g.x + L.ptW - 1, g.yBase);
      ctx.closePath(); ctx.fillStyle = (slot % 2 === 0) ? "#dfd3b8" : "#7b2e28"; ctx.fill();
      var num = fromVis(slot, turn) + 1;
      ctx.fillStyle = "#e6dcc7"; ctx.font = "600 " + Math.max(9, Math.round(L.numH * 0.62)) + "px system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(num), g.cx, g.isTop ? L.frame + L.numH * 0.5 : L.botY + L.numH * 0.5);
    }

    for (var sIdx = 0; sIdx < 24; sIdx++) {
      var n0 = p0[sIdx], n1 = p1[23 - sIdx];
      var pl = n0 > 0 ? 0 : (n1 > 0 ? 1 : -1), cnt = pl === 0 ? n0 : (pl === 1 ? n1 : 0);
      if (cnt <= 0) continue;
      var gm = slotGeom(L, sIdx), step = Math.min(L.r * 1.98, (L.triH - L.r) / Math.max(4, Math.min(cnt, 5) - 1 || 1));
      var drawn = Math.min(cnt, 5);
      for (var c = 0; c < drawn; c++) {
        drawChecker(ctx, gm.cx, gm.yBase + gm.dir * (L.r + 2 + c * step), L.r, pl, c === drawn - 1 && cnt > 5 ? cnt : 0);
      }
      var actPt = fromVis(sIdx, turn);
      if (pl === turn && session && session.selected === actPt) {
        ctx.beginPath(); ctx.arc(gm.cx, gm.yBase + gm.dir * (L.r + 2 + (drawn - 1) * step), L.r + 2, 0, Math.PI * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = "#ffd966"; ctx.stroke();
      } else if (pl === turn && sources.indexOf(actPt) >= 0 && session && session.selected === null) {
        ctx.beginPath(); ctx.arc(gm.cx, gm.yBase + gm.dir * (L.r + 2 + (drawn - 1) * step), L.r + 1.5, 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = "rgba(118,220,160,0.75)"; ctx.stroke();
      }
    }

    if (p0[24] > 0) {
      drawChecker(ctx, L.barX + L.barW * 0.5, L.topY + L.innerH * 0.24, L.r * 0.9, 0, p0[24] > 1 ? p0[24] : 0);
      if (turn === 0 && session && session.selected === 24) {
        ctx.beginPath(); ctx.arc(L.barX + L.barW * 0.5, L.topY + L.innerH * 0.24, L.r * 0.9 + 2.5, 0, Math.PI * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = "#ffd966"; ctx.stroke();
      }
    }
    if (p1[24] > 0) {
      drawChecker(ctx, L.barX + L.barW * 0.5, L.botY - L.innerH * 0.24, L.r * 0.9, 1, p1[24] > 1 ? p1[24] : 0);
      if (turn === 1 && session && session.selected === 24) {
        ctx.beginPath(); ctx.arc(L.barX + L.barW * 0.5, L.botY - L.innerH * 0.24, L.r * 0.9 + 2.5, 0, Math.PI * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = "#ffd966"; ctx.stroke();
      }
    }

    ctx.fillStyle = "#e6dcc7"; ctx.font = "700 " + Math.max(10, Math.round(L.trayW * 0.3)) + "px ui-monospace,monospace";
    ctx.textAlign = "center"; ctx.fillText("B:" + off[1], L.trayX + L.trayW * 0.5, L.topY + 14);
    ctx.fillText("W:" + off[0], L.trayX + L.trayW * 0.5, L.botY - 14);
    ctx.fillStyle = "#8fd9ad"; ctx.fillText(state.pips[1] + "p", L.trayX + L.trayW * 0.5, L.midY - 10);
    ctx.fillText(state.pips[0] + "p", L.trayX + L.trayW * 0.5, L.midY + 14);

    if (targets.length > 0) {
      ctx.save();
      for (var ti = 0; ti < targets.length; ti++) {
        var tgt = targets[ti];
        if (tgt < 0) {
          var ty = turn === 0 ? L.midY + 28 : L.topY + 24;
          ctx.fillStyle = "rgba(118,220,160,0.28)"; ctx.strokeStyle = "#76dca0"; ctx.lineWidth = 2.5;
          ctx.fillRect(L.trayX + 2, ty, L.trayW - 4, L.innerH * 0.34);
          ctx.strokeRect(L.trayX + 2, ty, L.trayW - 4, L.innerH * 0.34);
        } else {
          var tg = slotGeom(L, toVis(tgt, turn));
          ctx.beginPath(); ctx.arc(tg.cx, tg.yBase + tg.dir * (L.triH * 0.55), L.r * 0.48, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(118,220,160,0.88)"; ctx.fill();
        }
      }
      ctx.restore();
    }

    if (state.dice && state.dice[0] > 0) {
      var ds = Math.min(L.ptW * 0.85, L.innerH * 0.145), dy = L.midY - ds * 0.5;
      var dx = (turn === 0 ? L.rightX + L.ptW * 1.9 : L.leftX + L.ptW * 1.9);
      var rem = session ? session.remDice.slice() : [state.dice[0], state.dice[1]];
      for (var di = 0; di < 2; di++) {
        var dv = state.dice[di], rIdx = rem.indexOf(dv);
        var used = session ? rIdx < 0 : false;
        if (rIdx >= 0) rem.splice(rIdx, 1);
        drawDie(ctx, dx + di * (ds + 8), dy, ds, dv, turn, used);
      }
    }

    var cubeSz = Math.min(L.barW * 0.72, L.innerH * 0.1);
    ctx.fillStyle = "#efe9d8"; ctx.strokeStyle = "#5c4d3a"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(L.barX + (L.barW - cubeSz) * 0.5, L.midY - cubeSz * 0.5, cubeSz, cubeSz, 4);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#181d1a"; ctx.font = "800 " + Math.round(cubeSz * 0.52) + "px system-ui,sans-serif";
    ctx.fillText(String(state.cube || 1), L.barX + L.barW * 0.5, L.midY + 1);

    if (hintMove && hintMove[0] >= 0) {
      for (var hi = 0; hi < 8 && hintMove[hi] >= 0; hi += 2) {
        drawArrow(ctx, pointAnchor(L, hintMove[hi], turn), pointAnchor(L, hintMove[hi + 1], turn));
      }
    }
  }

  function hitTest(canvas, clientX, clientY, state) {
    if (!layout || !state) return null;
    var r = canvas.getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top, L = layout;
    if (x >= L.trayX && x <= L.trayX + L.trayW && y >= L.topY && y <= L.botY) return -1;
    if (x >= L.barX && x <= L.barX + L.barW && y >= L.topY && y <= L.botY) return 24;
    var col = -1;
    if (x >= L.leftX && x < L.barX) col = Math.floor((x - L.leftX) / L.ptW);
    else if (x >= L.rightX && x < L.rightX + L.ptW * 6) col = 6 + Math.floor((x - L.rightX) / L.ptW);
    if (col < 0 || col > 11 || y < L.topY || y > L.botY) return null;
    var slot = y < L.midY ? 12 + col : 11 - col;
    return fromVis(slot, state.turn);
  }

  UI.board = { render: render, hitTest: hitTest };
})();
