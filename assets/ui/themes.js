(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var KEY = "gnubg_theme_v1";
  var cache = { key: "", canvas: null };

  var THEMES = {
    walnut: {
      id: "walnut", name: "Walnut",
      css: { "--bg": "#21150e", "--bg2": "#3a2518", "--panel": "linear-gradient(180deg,#302016 0%,#21150e 100%)",
        "--card": "rgba(255,246,232,0.07)", "--border": "rgba(232,199,142,0.34)", "--btn": "linear-gradient(180deg,#4b3425 0%,#332218 100%)",
        "--btn-on": "#5f4330", "--gold": "#f1d392", "--text": "#fcf4e8", "--muted": "#cdb89e", "--eval-bg": "#1e130c", "--eval-w": "linear-gradient(180deg,#fffaf0 0%,#dfc69a 100%)" },
      frameA: "#4d2f1c", frameB: "#764b30", rim: "rgba(248,224,186,0.44)",
      fieldA: "#fbf6ec", fieldB: "#ede1cc", fieldC: "#dbcba9", fieldLine: "rgba(68,42,22,0.44)", grain: "rgba(130,96,60,0.06)",
      barA: "#3e2415", barB: "#643c24", hinge: "#d4ae6a", trayA: "#2a180d", trayB: "#422717", trayLine: "rgba(235,202,146,0.36)",
      triDark: ["#693e23", "#4e2d18", "#371e0f"], triLight: ["#c79e70", "#d9b992", "#e8d3b7"],
      triDarkStroke: "rgba(28,14,6,0.48)", triLightStroke: "rgba(120,84,48,0.45)", num: "#f7e8ce",
      chipW: ["#fffdf8", "#f0e2c8", "#c7b08a", "#8f7450", "#5a422c"], chipB: ["#6b5647", "#34251c", "#1b120d", "#0b0705", "#090604"],
      trayLabel: "#f5e7ce", pipLabel: "#e2be76", mode: "wood"
    },
    emerald: {
      id: "emerald", name: "Emerald",
      css: { "--bg": "#0b1b15", "--bg2": "#143528", "--panel": "linear-gradient(180deg,#122920 0%,#0b1a14 100%)",
        "--card": "rgba(236,252,243,0.07)", "--border": "rgba(218,188,124,0.38)", "--btn": "linear-gradient(180deg,#1d4032 0%,#122b21 100%)",
        "--btn-on": "#265542", "--gold": "#edd18b", "--text": "#f3faf5", "--muted": "#a8c7b8", "--eval-bg": "#091711", "--eval-w": "linear-gradient(180deg,#ffffff 0%,#d7e7dd 100%)" },
      frameA: "#3c1e16", frameB: "#5c3024", rim: "rgba(234,202,134,0.5)",
      fieldA: "#216e4e", fieldB: "#17543b", fieldC: "#103d2b", fieldLine: "rgba(220,190,126,0.36)", grain: "rgba(255,255,255,0.025)",
      barA: "#2d1610", barB: "#4e281d", hinge: "#dec078", trayA: "#16100e", trayB: "#2a1b17", trayLine: "rgba(226,194,132,0.42)",
      triDark: ["#7a2824", "#5c1b18", "#421210"], triLight: ["#e8dac0", "#d8c4a1", "#c5ae86"],
      triDarkStroke: "rgba(20,5,5,0.55)", triLightStroke: "rgba(40,30,18,0.42)", num: "#f4e6c6",
      chipW: ["#ffffff", "#efe5d3", "#cab898", "#917d5f", "#4a3c2b"], chipB: ["#4f5954", "#242a27", "#121715", "#080b0a", "#050706"],
      trayLabel: "#f3e5c7", pipLabel: "#edd084", mode: "baize"
    },
    obsidian: {
      id: "obsidian", name: "Obsidian",
      css: { "--bg": "#0b0d12", "--bg2": "#1a1f2a", "--panel": "linear-gradient(180deg,#151923 0%,#0c0f15 100%)",
        "--card": "rgba(238,228,204,0.06)", "--border": "rgba(218,180,96,0.42)", "--btn": "linear-gradient(180deg,#252b38 0%,#171b24 100%)",
        "--btn-on": "#313a4d", "--gold": "#f3cc73", "--text": "#f7f3ea", "--muted": "#a9afbe", "--eval-bg": "#090b0f", "--eval-w": "linear-gradient(180deg,#fff9ea 0%,#d7be83 100%)" },
      frameA: "#13161e", frameB: "#262c3a", rim: "rgba(236,196,104,0.62)",
      fieldA: "#222733", fieldB: "#181c26", fieldC: "#10131a", fieldLine: "rgba(220,182,98,0.34)", grain: "rgba(240,210,145,0.04)",
      barA: "#0e1117", barB: "#222836", hinge: "#e6be63", trayA: "#0b0d12", trayB: "#181c26", trayLine: "rgba(228,188,100,0.42)",
      triDark: ["#4a4134", "#322b22", "#1e1a14"], triLight: ["#d9b56a", "#bd9547", "#9a7632"],
      triDarkStroke: "rgba(0,0,0,0.62)", triLightStroke: "rgba(255,236,184,0.35)", num: "#f5d790",
      chipW: ["#fffdf5", "#f0e3c6", "#c9ae79", "#8c7244", "#5c4a2b"], chipB: ["#565f70", "#292f3b", "#141820", "#090b0f", "#050608"],
      trayLabel: "#f7e6bf", pipLabel: "#f2ca70", mode: "marble"
    }
  };

  var curId = "walnut";
  try { var sv = localStorage.getItem(KEY); if (sv && THEMES[sv]) curId = sv; } catch (_) {}

  function rndGen(s) {
    var x = s >>> 0;
    return function () { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  }
  function get() { return THEMES[curId] || THEMES.walnut; }
  function applyCss(id) {
    var t = THEMES[id] || get(), root = document.documentElement;
    for (var k in t.css) if (Object.prototype.hasOwnProperty.call(t.css, k)) root.style.setProperty(k, t.css[k]);
  }
  function set(id) {
    if (!THEMES[id]) return false;
    curId = id; cache.key = "";
    try { localStorage.setItem(KEY, id); } catch (_) {}
    applyCss(id); return true;
  }
  function invalidate() { cache.key = ""; }

  function paintSurface(c, x, y, w, h, a, b, vertical, seed, mode) {
    var g = vertical ? c.createLinearGradient(x, y, x + w, y) : c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, a);
    c.fillStyle = g; c.fillRect(x, y, w, h);
    var rnd = rndGen(seed); c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    if (mode === "marble") {
      for (var m = 0; m < 10; m++) {
        c.strokeStyle = m % 3 === 0 ? "rgba(232,196,112,0.08)" : "rgba(255,255,255,0.035)";
        c.lineWidth = 0.8 + rnd() * 1.4; c.beginPath();
        var mx = x + rnd() * w, my = y;
        c.moveTo(mx, my);
        for (var py = 0; py <= h; py += 18) { mx += (rnd() - 0.45) * 14; c.lineTo(mx, y + py); }
        c.stroke();
      }
    } else if (mode === "baize") {
      c.fillStyle = "rgba(255,255,255,0.028)";
      for (var i = 0; i < 65; i++) c.fillRect(x + rnd() * w, y + rnd() * h, 1.5, 1.5);
    } else {
      var n = Math.max(14, Math.round((vertical ? w : h) * 0.36));
      for (var j = 0; j < n; j++) {
        var pos = rnd(), amp = 1 + rnd() * 2.2, fr = 0.015 + rnd() * 0.02, ph = rnd() * 6.28;
        c.strokeStyle = rnd() > 0.45 ? "rgba(32,16,6," + (0.08 + rnd() * 0.09).toFixed(2) + ")" : "rgba(220,178,125," + (0.05 + rnd() * 0.05).toFixed(2) + ")";
        c.lineWidth = 0.7 + rnd() * 1.2; c.beginPath();
        if (vertical) { var bx = x + pos * w; c.moveTo(bx, y); for (var y0 = 0; y0 <= h; y0 += 18) c.lineTo(bx + Math.sin(y0 * fr + ph) * amp, y + y0); }
        else { var by = y + pos * h; c.moveTo(x, by); for (var x0 = 0; x0 <= w; x0 += 20) c.lineTo(x + x0, by + Math.sin(x0 * fr + ph) * amp); }
        c.stroke();
      }
    }
    c.restore();
  }

  function buildOffscreen(L, dpr) {
    var t = get(), key = t.id + "|" + L.w + "x" + L.h + "@" + dpr;
    if (cache.key === key && cache.canvas) return cache.canvas;
    var off = document.createElement("canvas");
    off.width = Math.round(L.w * dpr); off.height = Math.round(L.h * dpr);
    var c = off.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);

    paintSurface(c, 0, 0, L.w, L.h, t.frameA, t.frameB, false, 1337, t.mode);
    c.strokeStyle = t.rim; c.lineWidth = 1.6; c.strokeRect(1, 1, L.w - 2, L.h - 2);

    [L.leftX, L.rightX].forEach(function (sx, idx) {
      var sw = L.ptW * 6, rg = c.createRadialGradient(sx + sw * 0.5, L.midY, sw * 0.08, sx + sw * 0.5, L.midY, Math.max(sw, L.innerH) * 0.8);
      rg.addColorStop(0, t.fieldA); rg.addColorStop(0.65, t.fieldB); rg.addColorStop(1, t.fieldC);
      c.fillStyle = rg; c.fillRect(sx, L.topY, sw, L.innerH);
      var r = rndGen(777 + idx * 91); c.strokeStyle = t.grain; c.lineWidth = 1;
      for (var i = 0; i < 14; i++) {
        var gx = sx + r() * sw; c.beginPath(); c.moveTo(gx, L.topY); c.lineTo(gx + (r() - 0.5) * 18, L.botY); c.stroke();
      }
      c.strokeStyle = t.fieldLine; c.lineWidth = 1.6; c.strokeRect(sx + 0.5, L.topY + 0.5, sw - 1, L.innerH - 1);
    });

    paintSurface(c, L.barX, L.topY, L.barW, L.innerH, t.barA, t.barB, true, 4242, t.mode);
    c.fillStyle = "rgba(0,0,0,0.34)"; c.fillRect(L.barX, L.topY, 2, L.innerH); c.fillRect(L.barX + L.barW - 2, L.topY, 2, L.innerH);
    c.fillStyle = t.hinge;
    [L.topY + L.innerH * 0.1, L.botY - L.innerH * 0.1 - 14].forEach(function (hy) { c.fillRect(L.barX + L.barW * 0.5 - 2.5, hy, 5, 14); });

    paintSurface(c, L.trayX, L.topY, L.trayW, L.innerH, t.trayA, t.trayB, true, 9091, t.mode);
    c.strokeStyle = t.trayLine; c.lineWidth = 1.4; c.strokeRect(L.trayX + 0.5, L.topY + 0.5, L.trayW - 1, L.innerH - 1);
    c.beginPath(); c.moveTo(L.trayX + 3, L.midY); c.lineTo(L.trayX + L.trayW - 3, L.midY); c.stroke();

    for (var slot = 0; slot < 24; slot++) {
      var g = UI.tex.slotGeom(L, slot), yTip = g.yBase + g.dir * L.triH;
      var isDark = slot % 2 === 0, stops = isDark ? t.triDark : t.triLight;
      var pg = c.createLinearGradient(g.x, g.yBase, g.x, yTip);
      pg.addColorStop(0, stops[0]); pg.addColorStop(0.65, stops[1]); pg.addColorStop(1, stops[2]);
      c.beginPath(); c.moveTo(g.x + 1.5, g.yBase); c.lineTo(g.cx, yTip); c.lineTo(g.x + L.ptW - 1.5, g.yBase); c.closePath();
      c.fillStyle = pg; c.fill(); c.lineWidth = 0.85; c.strokeStyle = isDark ? t.triDarkStroke : t.triLightStroke; c.stroke();
      c.fillStyle = t.num; c.font = "700 " + Math.max(9, Math.round(L.numH * 0.62)) + "px system-ui,sans-serif";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(String(slot + 1), g.cx, g.isTop ? L.frame + L.numH * 0.5 : L.botY + L.numH * 0.5);
    }
    cache = { key: key, canvas: off }; return off;
  }

  applyCss(curId);
  UI.themes = { list: ["walnut", "emerald", "obsidian"], get: get, set: set, currentId: function () { return curId; },
    applyCss: applyCss, invalidate: invalidate, buildOffscreen: buildOffscreen };
})();
