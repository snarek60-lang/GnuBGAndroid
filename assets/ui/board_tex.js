(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var checkerCache = {};

  function computeLayout(w, h) {
    var frame = Math.max(8, Math.round(Math.min(w, h) * 0.028)), numH = Math.max(13, Math.round(h * 0.048));
    var innerW = w - frame * 2, innerH = h - frame * 2 - numH * 2;
    var trayGap = 4, trayW = innerW * 0.095, barW = innerW * 0.068;
    var ptW = (innerW - trayW - trayGap - barW) / 12;
    var topY = frame + numH, botY = topY + innerH, triH = innerH * 0.43, r = Math.min(ptW * 0.44, triH / 5.35);
    var trayX = frame, leftX = trayX + trayW + trayGap, barX = leftX + ptW * 6, rightX = barX + barW;
    return { w: w, h: h, frame: frame, numH: numH, innerW: innerW, innerH: innerH, trayGap: trayGap,
      trayX: trayX, trayW: trayW, barW: barW, ptW: ptW, topY: topY, botY: botY, midY: (topY + botY) * 0.5,
      triH: triH, r: r, leftX: leftX, barX: barX, rightX: rightX };
  }

  function slotGeom(L, slot) {
    var isTop = slot < 12, col = isTop ? slot : 23 - slot;
    var x = col < 6 ? L.leftX + col * L.ptW : L.rightX + (col - 6) * L.ptW;
    return { x: x, cx: x + L.ptW * 0.5, isTop: isTop, yBase: isTop ? L.topY : L.botY, dir: isTop ? 1 : -1 };
  }

  function buildBackground(L, dpr) {
    return UI.themes.buildOffscreen(L, dpr);
  }

  // Offscreen volumetric checker sprite cache (single drawImage per checker at 120 FPS)
  function getCheckerSprite(player, r, dpr) {
    var t = UI.themes.get(), qr = Math.max(8, Math.round(r * 2) / 2), sd = Math.min(dpr || 1, 2);
    var key = t.id + "|" + player + "|" + qr + "@" + sd;
    if (checkerCache[key]) return checkerCache[key];
    var keys = Object.keys(checkerCache);
    if (keys.length > 24) { checkerCache = {}; }

    var pad = Math.ceil(qr * 0.35 + 4), half = qr + pad, size = Math.ceil(half * 2);
    var off = document.createElement("canvas");
    off.width = Math.round(size * sd); off.height = Math.round(size * sd);
    var c = off.getContext("2d"); c.setTransform(sd, 0, 0, sd, 0, 0);
    var cx = half, cy = half, p = player === 0 ? t.chipW : t.chipB;

    // Outer beveled rim + main radial body
    var rim = c.createLinearGradient(cx - qr, cy - qr, cx + qr, cy + qr);
    rim.addColorStop(0, p[0]); rim.addColorStop(0.45, p[2]); rim.addColorStop(1, p[4]);
    c.beginPath(); c.arc(cx, cy, qr, 0, Math.PI * 2); c.fillStyle = rim; c.fill();
    c.lineWidth = Math.max(1, qr * 0.06); c.strokeStyle = p[4]; c.stroke();

    var ir = qr * 0.87;
    var body = c.createRadialGradient(cx - ir * 0.32, cy - ir * 0.34, ir * 0.06, cx, cy, ir * 1.1);
    body.addColorStop(0, p[0]); body.addColorStop(0.54, p[1]); body.addColorStop(0.88, p[2]); body.addColorStop(1, p[3]);
    c.beginPath(); c.arc(cx, cy, ir, 0, Math.PI * 2); c.fillStyle = body; c.fill();

    // Recessed inner dish for physical 3D volume
    var dr = qr * 0.68;
    var dish = c.createRadialGradient(cx + dr * 0.25, cy + dr * 0.28, dr * 0.05, cx, cy, dr * 1.05);
    dish.addColorStop(0, player === 0 ? "rgba(255,255,255,0.34)" : "rgba(255,242,218,0.12)");
    dish.addColorStop(0.75, player === 0 ? "rgba(130,102,68,0.12)" : "rgba(0,0,0,0.36)");
    dish.addColorStop(1, player === 0 ? "rgba(92,68,40,0.3)" : "rgba(0,0,0,0.52)");
    c.beginPath(); c.arc(cx, cy, dr, 0, Math.PI * 2); c.fillStyle = dish; c.fill();

    // Lathe-turned concentric grooves
    c.lineWidth = Math.max(0.8, qr * 0.042);
    c.strokeStyle = player === 0 ? "rgba(105,78,48,0.36)" : "rgba(235,204,166,0.2)";
    c.beginPath(); c.arc(cx, cy, qr * 0.72, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = player === 0 ? "rgba(255,255,255,0.78)" : "rgba(255,238,208,0.3)";
    c.lineWidth = Math.max(1.0, qr * 0.065);
    c.beginPath(); c.arc(cx, cy, qr * 0.81, Math.PI * 1.05, Math.PI * 1.85); c.stroke();
    c.beginPath(); c.arc(cx, cy, qr * 0.52, Math.PI * 1.12, Math.PI * 1.78); c.stroke();

    var entry = { canvas: off, half: half };
    checkerCache[key] = entry;
    return entry;
  }

  function drawTrayChips(ctx, L, count, player) {
    if (!count || count <= 0) return;
    var t = UI.themes.get(), n = Math.min(count, 15);
    var pad = Math.max(4, L.trayW * 0.12), w = L.trayW - pad * 2;
    var h = Math.min(7.5, Math.max(3.2, (L.innerH * 0.34 - 8) / 15)), gap = 1.4, x = L.trayX + pad;
    var cw = t.chipW, cb = t.chipB;
    for (var i = 0; i < n; i++) {
      var y = player === 0 ? (L.topY + 26 + i * (h + gap)) : (L.botY - 26 - h - i * (h + gap));
      var g = ctx.createLinearGradient(x, y, x + w, y);
      if (player === 0) { g.addColorStop(0, cw[2]); g.addColorStop(0.5, cw[0]); g.addColorStop(1, cw[3]); }
      else { g.addColorStop(0, cb[3]); g.addColorStop(0.5, cb[0]); g.addColorStop(1, cb[3]); }
      ctx.fillStyle = g; ctx.strokeStyle = player === 0 ? cw[4] : cb[4]; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 2); ctx.fill(); ctx.stroke();
    }
  }

  function drawChecker(ctx, cx, cy, r, player, countLabel, lift, dpr) {
    var lf = lift || 0, rr = r * (1 + lf * 0.1);
    var sp = getCheckerSprite(player, r, dpr || Math.min(window.devicePixelRatio || 1, 2));
    var scale = rr / r, dh = sp.half * scale;
    ctx.beginPath(); ctx.ellipse(cx + 1.0 + lf * 5.0, cy + 2.6 + lf * 11.5, rr * 1.01, rr * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10,6,4," + (0.44 - lf * 0.16).toFixed(2) + ")"; ctx.fill();
    ctx.drawImage(sp.canvas, cx - dh, cy - dh, dh * 2, dh * 2);
    if (countLabel) {
      ctx.fillStyle = player === 0 ? "#24170c" : "#faf0dc";
      ctx.font = "800 " + Math.round(rr * 0.9) + "px system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(countLabel), cx, cy + 0.5);
    }
  }

  function drawDie(ctx, x, y, s, val, player, dimmed, rot, scale, alpha) {
    ctx.save(); ctx.translate(x + s * 0.5, y + s * 0.5);
    if (rot) ctx.rotate(rot); if (scale && scale !== 1) ctx.scale(scale, scale);
    ctx.globalAlpha = (alpha !== undefined ? alpha : 1) * (dimmed ? 0.34 : 1);
    ctx.fillStyle = "rgba(10,6,4,0.44)";
    ctx.beginPath(); ctx.roundRect(-s * 0.45, -s * 0.41, s, s, s * 0.22); ctx.fill();
    var dg = ctx.createLinearGradient(-s * 0.5, -s * 0.5, s * 0.5, s * 0.5);
    if (player === 0) { dg.addColorStop(0, "#fffdf6"); dg.addColorStop(0.55, "#f0e3cc"); dg.addColorStop(1, "#c8b28c"); }
    else { dg.addColorStop(0, "#5c483a"); dg.addColorStop(0.55, "#2b2019"); dg.addColorStop(1, "#120c09"); }
    ctx.fillStyle = dg; ctx.strokeStyle = player === 0 ? "#7a6142" : "#b89668"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(-s * 0.5, -s * 0.5, s, s, s * 0.22); ctx.fill(); ctx.stroke();
    var p = { 1:[[.5,.5]], 2:[[.27,.27],[.73,.73]], 3:[[.27,.27],[.5,.5],[.73,.73]],
      4:[[.27,.27],[.73,.27],[.27,.73],[.73,.73]], 5:[[.27,.27],[.73,.27],[.5,.5],[.27,.73],[.73,.73]],
      6:[[.27,.23],[.73,.23],[.27,.5],[.73,.5],[.27,.77],[.73,.77]] }[val] || [];
    for (var i = 0; i < p.length; i++) {
      var px = (p[i][0] - 0.5) * s, py = (p[i][1] - 0.5) * s, pr = s * 0.092;
      ctx.beginPath(); ctx.arc(px, py + 0.6, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.48)"; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fillStyle = player === 0 ? "#24160c" : "#f9ecd6"; ctx.fill();
    }
    ctx.restore();
  }

  function drawCube(ctx, cx, cy, sz, value) {
    ctx.fillStyle = "rgba(0,0,0,0.44)";
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.46, cy - sz * 0.42, sz, sz, 5); ctx.fill();
    var cg = ctx.createLinearGradient(cx - sz * 0.5, cy - sz * 0.5, cx + sz * 0.5, cy + sz * 0.5);
    cg.addColorStop(0, "#fff8e8"); cg.addColorStop(1, "#cfb992");
    ctx.fillStyle = cg; ctx.strokeStyle = "#6e5234"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(cx - sz * 0.5, cy - sz * 0.5, sz, sz, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#2b1b10"; ctx.font = "800 " + Math.round(sz * 0.52) + "px system-ui,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(value || 1), cx, cy + 0.5);
  }

  UI.tex = { computeLayout: computeLayout, slotGeom: slotGeom, buildBackground: buildBackground,
    drawTrayChips: drawTrayChips, drawChecker: drawChecker, drawDie: drawDie, drawCube: drawCube };
})();
