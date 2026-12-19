(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var bgCache = { key: "", canvas: null };

  function seedRand(s) {
    var x = s >>> 0;
    return function () { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  }

  function paintWood(ctx, x, y, w, h, baseA, baseB, vertical, seed) {
    var g = vertical ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, baseA); g.addColorStop(0.5, baseB); g.addColorStop(1, baseA);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    var rnd = seedRand(seed), n = Math.max(18, Math.round((vertical ? w : h) * 0.45));
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (var i = 0; i < n; i++) {
      var pos = rnd(), amp = 1.2 + rnd() * 2.6, freq = 0.015 + rnd() * 0.025, ph = rnd() * 6.28;
      ctx.strokeStyle = rnd() > 0.42 ? "rgba(22,11,5," + (0.09 + rnd() * 0.14).toFixed(2) + ")" : "rgba(182,126,76," + (0.05 + rnd() * 0.08).toFixed(2) + ")";
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath();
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
    var c = off.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer walnut/mahogany frame with bevelled border
    paintWood(c, 0, 0, L.w, L.h, "#4a2a19", "#6a3e25", false, 1337);
    c.strokeStyle = "rgba(248,205,142,0.38)"; c.lineWidth = 1.5;
    c.strokeRect(1, 1, L.w - 2, L.h - 2);
    c.strokeStyle = "rgba(15,7,3,0.75)"; c.lineWidth = 2;
    c.strokeRect(L.frame - 1, L.topY - 1, L.barX - L.leftX + 2, L.innerH + 2);

    // Playing surfaces: deep rich slate-emerald felt with vignette
    [L.leftX, L.rightX].forEach(function (sx) {
      var sw = L.ptW * 6, rg = c.createRadialGradient(sx + sw * 0.5, L.midY, sw * 0.1, sx + sw * 0.5, L.midY, Math.max(sw, L.innerH) * 0.78);
      rg.addColorStop(0, "#1c5b43"); rg.addColorStop(0.68, "#134230"); rg.addColorStop(1, "#0b281d");
      c.fillStyle = rg; c.fillRect(sx, L.topY, sw, L.innerH);
      c.strokeStyle = "rgba(0,0,0,0.45)"; c.lineWidth = 2;
      c.strokeRect(sx + 0.5, L.topY + 0.5, sw - 1, L.innerH - 1);
    });

    // Center bar with wood grain and subtle hinge accents
    paintWood(c, L.barX, L.topY, L.barW, L.innerH, "#351d11", "#57311d", true, 4242);
    c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(L.barX, L.topY, 2, L.innerH); c.fillRect(L.barX + L.barW - 2, L.topY, 2, L.innerH);
    c.fillStyle = "#c9a059";
    [L.topY + L.innerH * 0.1, L.botY - L.innerH * 0.1 - 14].forEach(function (hy) {
      c.fillRect(L.barX + L.barW * 0.5 - 2.5, hy, 5, 14);
    });

    // Bear-off tray recessed dark wood
    var tg = c.createLinearGradient(L.trayX, L.topY, L.trayX + L.trayW, L.topY);
    tg.addColorStop(0, "#14100d"); tg.addColorStop(0.5, "#231912"); tg.addColorStop(1, "#120d0a");
    c.fillStyle = tg; c.fillRect(L.trayX, L.topY, L.trayW, L.innerH);
    c.strokeStyle = "rgba(218,176,115,0.28)"; c.lineWidth = 1.2;
    c.strokeRect(L.trayX + 0.5, L.topY + 0.5, L.trayW - 1, L.innerH - 1);

    // Points (triangles): high-contrast cream & rich burgundy/dark walnut
    for (var slot = 0; slot < 24; slot++) {
      var isTop = slot >= 12, col = isTop ? slot - 12 : 11 - slot;
      var x = col < 6 ? L.leftX + col * L.ptW : L.rightX + (col - 6) * L.ptW;
      var cx = x + L.ptW * 0.5, yBase = isTop ? L.topY : L.botY, dir = isTop ? 1 : -1;
      var yTip = yBase + dir * L.triH;
      var pg = c.createLinearGradient(x, yBase, x, yTip);
      if (slot % 2 === 0) { pg.addColorStop(0, "#efe4cd"); pg.addColorStop(0.7, "#d9c49d"); pg.addColorStop(1, "#bfa57c"); }
      else { pg.addColorStop(0, "#7f2724"); pg.addColorStop(0.65, "#591918"); pg.addColorStop(1, "#3b1010"); }
      c.beginPath(); c.moveTo(x + 1.5, yBase); c.lineTo(cx, yTip); c.lineTo(x + L.ptW - 1.5, yBase); c.closePath();
      c.fillStyle = pg; c.fill();
      c.lineWidth = 0.85; c.strokeStyle = slot % 2 === 0 ? "rgba(75,55,32,0.45)" : "rgba(230,175,140,0.24)"; c.stroke();

      // FIXED 1–24 numbering from White (bottom) perspective
      c.fillStyle = "#f0e1c4";
      c.font = "700 " + Math.max(9, Math.round(L.numH * 0.6)) + "px system-ui,sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(String(slot + 1), cx, isTop ? L.frame + L.numH * 0.5 : L.botY + L.numH * 0.5);
    }

    bgCache = { key: key, canvas: off };
    return off;
  }

  function drawChecker(ctx, cx, cy, r, player, countLabel, lift) {
    var lf = lift || 0, shY = 2.4 + lf * 10, shX = 0.8 + lf * 4;
    ctx.save();
    // Soft ambient / elevated drop shadow
    ctx.beginPath(); ctx.ellipse(cx + shX, cy + shY, r * (1 + lf * 0.05), r * (0.94 + lf * 0.04), 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0," + (0.44 - lf * 0.14).toFixed(2) + ")"; ctx.fill();

    var rr = r * (1 + lf * 0.08);
    // Volumetric body gradient
    var g = ctx.createRadialGradient(cx - rr * 0.34, cy - rr * 0.36, rr * 0.08, cx, cy, rr * 1.05);
    if (player === 0) {
      g.addColorStop(0, "#fffdf7"); g.addColorStop(0.55, "#eadbc0"); g.addColorStop(0.86, "#bda885"); g.addColorStop(1, "#826f52");
    } else {
      g.addColorStop(0, "#666b6d"); g.addColorStop(0.45, "#2b2d2f"); g.addColorStop(0.85, "#141516"); g.addColorStop(1, "#070808");
    }
    ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.1, rr * 0.07);
    ctx.strokeStyle = player === 0 ? "#6f5d42" : "#050607"; ctx.stroke();

    // Turned concentric inner rings + specular rim
    ctx.beginPath(); ctx.arc(cx, cy, rr * 0.72, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(0.9, rr * 0.055);
    ctx.strokeStyle = player === 0 ? "rgba(110,88,58,0.34)" : "rgba(255,245,220,0.16)"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, rr * 0.56, Math.PI * 1.05, Math.PI * 1.85);
    ctx.lineWidth = Math.max(1, rr * 0.08);
    ctx.strokeStyle = player === 0 ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.22)"; ctx.stroke();

    if (countLabel) {
      ctx.fillStyle = player === 0 ? "#241910" : "#f6efe2";
      ctx.font = "800 " + Math.round(rr * 0.9) + "px system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(countLabel), cx, cy + 0.5);
    }
    ctx.restore();
  }

  function drawDie(ctx, x, y, s, val, player, dimmed, rot, scale) {
    ctx.save();
    ctx.translate(x + s * 0.5, y + s * 0.5);
    if (rot) ctx.rotate(rot);
    if (scale && scale !== 1) ctx.scale(scale, scale);
    ctx.globalAlpha = dimmed ? 0.34 : 1;
    // Soft shadow under die
    ctx.fillStyle = "rgba(0,0,0,0.46)";
    ctx.beginPath(); ctx.roundRect(-s * 0.46, -s * 0.42, s, s, s * 0.22); ctx.fill();
    // 3D beveled face
    var dg = ctx.createLinearGradient(-s * 0.5, -s * 0.5, s * 0.5, s * 0.5);
    if (player === 0) { dg.addColorStop(0, "#fffdf5"); dg.addColorStop(0.55, "#efe3cb"); dg.addColorStop(1, "#c8b594"); }
    else { dg.addColorStop(0, "#4a433e"); dg.addColorStop(0.55, "#26211e"); dg.addColorStop(1, "#120f0e"); }
    ctx.fillStyle = dg; ctx.strokeStyle = player === 0 ? "#8d795a" : "#78654e"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(-s * 0.5, -s * 0.5, s, s, s * 0.22); ctx.fill(); ctx.stroke();
    // Recessed pips
    var p = { 1:[[.5,.5]], 2:[[.27,.27],[.73,.73]], 3:[[.27,.27],[.5,.5],[.73,.73]],
      4:[[.27,.27],[.73,.27],[.27,.73],[.73,.73]], 5:[[.27,.27],[.73,.27],[.5,.5],[.27,.73],[.73,.73]],
      6:[[.27,.23],[.73,.23],[.27,.5],[.73,.5],[.27,.77],[.73,.77]] }[val] || [];
    for (var i = 0; i < p.length; i++) {
      var px = (p[i][0] - 0.5) * s, py = (p[i][1] - 0.5) * s, pr = s * 0.092;
      ctx.beginPath(); ctx.arc(px, py + 0.6, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.45)"; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "#1b1410" : "#f5ebd8"; ctx.fill();
    }
    ctx.restore();
  }

  function drawCube(ctx, cx, cy, sz, value) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.46, cy - sz * 0.42, sz, sz, 5); ctx.fill();
    var cg = ctx.createLinearGradient(cx - sz * 0.5, cy - sz * 0.5, cx + sz * 0.5, cy + sz * 0.5);
    cg.addColorStop(0, "#fff8e8"); cg.addColorStop(1, "#cdb994");
    ctx.fillStyle = cg; ctx.strokeStyle = "#6e5638"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#261a11"; ctx.font = "800 " + Math.round(sz * 0.5) + "px system-ui,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(value || 1), cx, cy + 0.5);
    ctx.restore();
  }

  UI.tex = { buildBackground: buildBackground, drawChecker: drawChecker, drawDie: drawDie, drawCube: drawCube };
})();
