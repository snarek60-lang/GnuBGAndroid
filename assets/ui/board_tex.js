(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var bgCache = { key: "", canvas: null };

  function seedRand(s) {
    var x = s >>> 0;
    return function () { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  }

  // LEFT bear-off tray; White home 1..6 directly adjacent to LEFT tray
  function computeLayout(w, h) {
    var frame = Math.max(9, Math.round(Math.min(w, h) * 0.032)), numH = Math.max(14, Math.round(h * 0.052));
    var innerW = w - frame * 2, innerH = h - frame * 2 - numH * 2;
    var trayGap = 4, trayW = innerW * 0.09, barW = innerW * 0.068;
    var ptW = (innerW - trayW - trayGap - barW) / 12;
    var topY = frame + numH, botY = topY + innerH, triH = innerH * 0.43, r = Math.min(ptW * 0.44, triH / 5.35);
    var trayX = frame, leftX = trayX + trayW + trayGap, barX = leftX + ptW * 6, rightX = barX + barW;
    return { w: w, h: h, frame: frame, numH: numH, innerW: innerW, innerH: innerH, trayGap: trayGap,
      trayX: trayX, trayW: trayW, barW: barW, ptW: ptW, topY: topY, botY: botY, midY: (topY + botY) * 0.5,
      triH: triH, r: r, leftX: leftX, barX: barX, rightX: rightX };
  }

  // Top slot 0..11 -> col 0..11 (1..6 top-left next to tray, 7..12 top-right)
  // Bottom slot 12..23 -> col 11..0 (13..18 bottom-right, 19..24 bottom-left next to tray)
  function slotGeom(L, slot) {
    var isTop = slot < 12, col = isTop ? slot : 23 - slot;
    var x = col < 6 ? L.leftX + col * L.ptW : L.rightX + (col - 6) * L.ptW;
    return { x: x, cx: x + L.ptW * 0.5, isTop: isTop, yBase: isTop ? L.topY : L.botY, dir: isTop ? 1 : -1 };
  }

  function paintWood(ctx, x, y, w, h, baseA, baseB, vertical, seed, darkAlpha, lightAlpha) {
    var g = vertical ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, baseA); g.addColorStop(0.5, baseB); g.addColorStop(1, baseA);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    var rnd = seedRand(seed), n = Math.max(16, Math.round((vertical ? w : h) * 0.42));
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (var i = 0; i < n; i++) {
      var pos = rnd(), amp = 1 + rnd() * 2.4, freq = 0.014 + rnd() * 0.024, ph = rnd() * 6.28;
      ctx.strokeStyle = rnd() > 0.45 ? "rgba(38,20,9," + (darkAlpha + rnd() * 0.1).toFixed(2) + ")" : "rgba(218,176,125," + (lightAlpha + rnd() * 0.06).toFixed(2) + ")";
      ctx.lineWidth = 0.7 + rnd() * 1.3; ctx.beginPath();
      if (vertical) {
        var bx = x + pos * w; ctx.moveTo(bx, y);
        for (var py = 0; py <= h; py += 16) ctx.lineTo(bx + Math.sin(py * freq + ph) * amp, y + py);
      } else {
        var by = y + pos * h; ctx.moveTo(x, by);
        for (var px = 0; px <= w; px += 18) ctx.lineTo(x + px, by + Math.sin(px * freq + ph) * amp);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function buildBackground(L, dpr) {
    var key = L.w + "x" + L.h + "@" + dpr;
    if (bgCache.key === key && bgCache.canvas) return bgCache.canvas;
    var off = document.createElement("canvas");
    off.width = Math.round(L.w * dpr); off.height = Math.round(L.h * dpr);
    var c = off.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Classic walnut outer frame with soft bevel
    paintWood(c, 0, 0, L.w, L.h, "#51321f", "#744a2f", false, 1337, 0.08, 0.05);
    c.strokeStyle = "rgba(248,224,186,0.42)"; c.lineWidth = 1.5; c.strokeRect(1, 1, L.w - 2, L.h - 2);

    // Classic warm white-cream / beige playing fields
    [L.leftX, L.rightX].forEach(function (sx) {
      var sw = L.ptW * 6, rg = c.createRadialGradient(sx + sw * 0.5, L.midY, sw * 0.08, sx + sw * 0.5, L.midY, Math.max(sw, L.innerH) * 0.8);
      rg.addColorStop(0, "#fbf6ec"); rg.addColorStop(0.65, "#efe4d0"); rg.addColorStop(1, "#dfd0b6");
      c.fillStyle = rg; c.fillRect(sx, L.topY, sw, L.innerH);
      c.strokeStyle = "rgba(68,42,22,0.42)"; c.lineWidth = 1.8; c.strokeRect(sx + 0.5, L.topY + 0.5, sw - 1, L.innerH - 1);
    });

    // Subtle soft wood-grain fibers on the cream fields
    var rnd = seedRand(777); c.save();
    [L.leftX, L.rightX].forEach(function (sx) {
      c.strokeStyle = "rgba(138,104,68,0.055)"; c.lineWidth = 1;
      for (var i = 0; i < 16; i++) {
        var gx = sx + rnd() * L.ptW * 6;
        c.beginPath(); c.moveTo(gx, L.topY); c.lineTo(gx + (rnd() - 0.5) * 14, L.botY); c.stroke();
      }
    });
    c.restore();

    // Center bar with walnut grain and brass hinges
    paintWood(c, L.barX, L.topY, L.barW, L.innerH, "#432717", "#673f26", true, 4242, 0.1, 0.06);
    c.fillStyle = "rgba(0,0,0,0.28)"; c.fillRect(L.barX, L.topY, 2, L.innerH); c.fillRect(L.barX + L.barW - 2, L.topY, 2, L.innerH);
    c.fillStyle = "#cfa866";
    [L.topY + L.innerH * 0.1, L.botY - L.innerH * 0.1 - 14].forEach(function (hy) { c.fillRect(L.barX + L.barW * 0.5 - 2.5, hy, 5, 14); });

    // LEFT recessed bear-off tray (warm dark oak)
    paintWood(c, L.trayX, L.topY, L.trayW, L.innerH, "#2d1a0f", "#442818", true, 9091, 0.12, 0.05);
    c.strokeStyle = "rgba(232,199,142,0.34)"; c.lineWidth = 1.4;
    c.strokeRect(L.trayX + 0.5, L.topY + 0.5, L.trayW - 1, L.innerH - 1);
    c.strokeStyle = "rgba(232,199,142,0.2)"; c.lineWidth = 1;
    c.beginPath(); c.moveTo(L.trayX + 3, L.midY); c.lineTo(L.trayX + L.trayW - 3, L.midY); c.stroke();

    // High-contrast classic triangles: dark walnut & warm light brown/cream
    for (var slot = 0; slot < 24; slot++) {
      var g = slotGeom(L, slot), yTip = g.yBase + g.dir * L.triH;
      var pg = c.createLinearGradient(g.x, g.yBase, g.x, yTip), isDark = slot % 2 === 0;
      if (isDark) { pg.addColorStop(0, "#693e23"); pg.addColorStop(0.65, "#4e2d18"); pg.addColorStop(1, "#371e0f"); }
      else { pg.addColorStop(0, "#c89f72"); pg.addColorStop(0.65, "#d8b891"); pg.addColorStop(1, "#e7d2b5"); }
      c.beginPath(); c.moveTo(g.x + 1.5, g.yBase); c.lineTo(g.cx, yTip); c.lineTo(g.x + L.ptW - 1.5, g.yBase); c.closePath();
      c.fillStyle = pg; c.fill(); c.lineWidth = 0.85; c.strokeStyle = isDark ? "rgba(28,14,6,0.48)" : "rgba(125,88,52,0.45)"; c.stroke();
      c.fillStyle = "#f4e6ce"; c.font = "700 " + Math.max(9, Math.round(L.numH * 0.6)) + "px system-ui,sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(String(slot + 1), g.cx, g.isTop ? L.frame + L.numH * 0.5 : L.botY + L.numH * 0.5);
    }
    bgCache = { key: key, canvas: off }; return off;
  }
  function drawTrayChips(ctx, L, count, player) {
    if (!count || count <= 0) return;
    var n = Math.min(count, 15), pad = Math.max(4, L.trayW * 0.12), w = L.trayW - pad * 2;
    var h = Math.min(7.5, Math.max(3.2, (L.innerH * 0.34 - 6) / 15)), gap = 1.4, x = L.trayX + pad;
    for (var i = 0; i < n; i++) {
      var y = player === 0 ? (L.topY + 26 + i * (h + gap)) : (L.botY - 26 - h - i * (h + gap)), g = ctx.createLinearGradient(x, y, x + w, y);
      if (player === 0) { g.addColorStop(0, "#cbb796"); g.addColorStop(0.5, "#fcf7ec"); g.addColorStop(1, "#a9926f"); }
      else { g.addColorStop(0, "#140e0b"); g.addColorStop(0.5, "#4c3b30"); g.addColorStop(1, "#120c09"); }
      ctx.fillStyle = g; ctx.strokeStyle = player === 0 ? "#6d5538" : "#070504"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 2); ctx.fill(); ctx.stroke();
    }
  }

  function drawChecker(ctx, cx, cy, r, player, countLabel, lift) {
    var lf = lift || 0, rr = r * (1 + lf * 0.08); ctx.save();
    ctx.beginPath(); ctx.ellipse(cx + 0.9 + lf * 4.5, cy + 2.5 + lf * 11, rr, rr * 0.95, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(32,18,8," + (0.42 - lf * 0.14).toFixed(2) + ")"; ctx.fill();
    var g = ctx.createRadialGradient(cx - rr * 0.34, cy - rr * 0.36, rr * 0.08, cx, cy, rr * 1.05);
    if (player === 0) { g.addColorStop(0, "#fffdf8"); g.addColorStop(0.58, "#f0e2c8"); g.addColorStop(0.88, "#c7b08a"); g.addColorStop(1, "#8f7450"); }
    else { g.addColorStop(0, "#665244"); g.addColorStop(0.45, "#33241b"); g.addColorStop(0.86, "#1b120d"); g.addColorStop(1, "#0b0705"); }
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.2, rr * 0.08); ctx.strokeStyle = player === 0 ? "#5a422c" : "#090604"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rr * 0.72, 0, Math.PI * 2); ctx.lineWidth = Math.max(0.9, rr * 0.05);
    ctx.strokeStyle = player === 0 ? "rgba(102,76,46,0.38)" : "rgba(235,204,166,0.18)"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rr * 0.56, Math.PI * 1.06, Math.PI * 1.84); ctx.lineWidth = Math.max(1, rr * 0.075);
    ctx.strokeStyle = player === 0 ? "rgba(255,255,255,0.72)" : "rgba(255,235,208,0.22)"; ctx.stroke();
    if (countLabel) {
      ctx.fillStyle = player === 0 ? "#2c1d11" : "#f7ecda";
      ctx.font = "800 " + Math.round(rr * 0.9) + "px system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(countLabel), cx, cy + 0.5);
    }
    ctx.restore();
  }

  function drawDie(ctx, x, y, s, val, player, dimmed, rot, scale) {
    ctx.save(); ctx.translate(x + s * 0.5, y + s * 0.5);
    if (rot) ctx.rotate(rot); if (scale && scale !== 1) ctx.scale(scale, scale);
    ctx.globalAlpha = dimmed ? 0.34 : 1;
    ctx.fillStyle = "rgba(32,18,8,0.42)";
    ctx.beginPath(); ctx.roundRect(-s * 0.46, -s * 0.42, s, s, s * 0.22); ctx.fill();
    var dg = ctx.createLinearGradient(-s * 0.5, -s * 0.5, s * 0.5, s * 0.5);
    if (player === 0) { dg.addColorStop(0, "#fffdf6"); dg.addColorStop(0.55, "#f0e3cc"); dg.addColorStop(1, "#ccb691"); }
    else { dg.addColorStop(0, "#5a4233"); dg.addColorStop(0.55, "#322219"); dg.addColorStop(1, "#180f0b"); }
    ctx.fillStyle = dg; ctx.strokeStyle = player === 0 ? "#7a6142" : "#8b6d52"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(-s * 0.5, -s * 0.5, s, s, s * 0.22); ctx.fill(); ctx.stroke();
    var p = { 1:[[.5,.5]], 2:[[.27,.27],[.73,.73]], 3:[[.27,.27],[.5,.5],[.73,.73]],
      4:[[.27,.27],[.73,.27],[.27,.73],[.73,.73]], 5:[[.27,.27],[.73,.27],[.5,.5],[.27,.73],[.73,.73]],
      6:[[.27,.23],[.73,.23],[.27,.5],[.73,.5],[.27,.77],[.73,.77]] }[val] || [];
    for (var i = 0; i < p.length; i++) {
      var px = (p[i][0] - 0.5) * s, py = (p[i][1] - 0.5) * s, pr = s * 0.092;
      ctx.beginPath(); ctx.arc(px, py + 0.6, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.45)"; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "#2a1b10" : "#f7ebd6"; ctx.fill();
    }
    ctx.restore();
  }

  function drawCube(ctx, cx, cy, sz, value) {
    ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.46, cy - sz * 0.42, sz, sz, 5); ctx.fill();
    var cg = ctx.createLinearGradient(cx - sz * 0.5, cy - sz * 0.5, cx + sz * 0.5, cy + sz * 0.5);
    cg.addColorStop(0, "#fff8e8"); cg.addColorStop(1, "#cfb992");
    ctx.fillStyle = cg; ctx.strokeStyle = "#6e5234"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#2b1b10"; ctx.font = "800 " + Math.round(sz * 0.5) + "px system-ui,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(value || 1), cx, cy + 0.5); ctx.restore();
  }
  UI.tex = { computeLayout: computeLayout, slotGeom: slotGeom, buildBackground: buildBackground,
    drawTrayChips: drawTrayChips, drawChecker: drawChecker, drawDie: drawDie, drawCube: drawCube };
})();
