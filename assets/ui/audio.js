(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var ctx = null, noiseBuf = null;

  function ensureCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.08);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.16));
    }
    return ctx;
  }

  function woodTap(freq, dur, vol, delay, qVal, noiseMix) {
    try {
      var c = ensureCtx(); if (!c) return;
      var t = c.currentTime + (delay || 0);
      // Resonant wooden body (soft low-passed triangle/sine)
      var osc = c.createOscillator(), bodyG = c.createGain(), bodyLp = c.createBiquadFilter();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq * 1.18, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.68, t + dur);
      bodyLp.type = "lowpass"; bodyLp.frequency.setValueAtTime(freq * 3.2, t);
      bodyG.gain.setValueAtTime(0.0001, t);
      bodyG.gain.linearRampToValueAtTime(vol, t + 0.003);
      bodyG.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(bodyLp); bodyLp.connect(bodyG); bodyG.connect(c.destination);
      osc.start(t); osc.stop(t + dur + 0.02);

      // Filtered woody impact transient
      var src = c.createBufferSource(), bp = c.createBiquadFilter(), lp = c.createBiquadFilter(), nG = c.createGain();
      src.buffer = noiseBuf;
      bp.type = "bandpass"; bp.frequency.setValueAtTime(freq * 2.4, t); bp.Q.setValueAtTime(qVal || 2.1, t);
      lp.type = "lowpass"; lp.frequency.setValueAtTime(1450, t);
      nG.gain.setValueAtTime(vol * (noiseMix || 0.72), t);
      nG.gain.exponentialRampToValueAtTime(0.0008, t + Math.min(dur, 0.065));
      src.connect(bp); bp.connect(lp); lp.connect(nG); nG.connect(c.destination);
      src.start(t); src.stop(t + 0.075);
    } catch (_) {}
  }

  function warmNote(freq, dur, vol, delay) {
    try {
      var c = ensureCtx(); if (!c) return;
      var t = c.currentTime + (delay || 0);
      var osc = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      osc.type = "triangle"; osc.frequency.setValueAtTime(freq, t);
      lp.type = "lowpass"; lp.frequency.setValueAtTime(1100, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(lp); lp.connect(g); g.connect(c.destination);
      osc.start(t); osc.stop(t + dur + 0.03);
    } catch (_) {}
  }

  function jitter(base, spread) { return base * (1 + (Math.random() * 2 - 1) * spread); }

  function play(kind) {
    if (kind === "move") {
      woodTap(jitter(255, 0.11), 0.072, 0.14, 0, 2.2, 0.62);
    } else if (kind === "hit") {
      woodTap(jitter(142, 0.08), 0.11, 0.19, 0, 1.8, 0.85);
      woodTap(jitter(355, 0.1), 0.052, 0.085, 0.032, 2.8, 0.55);
    } else if (kind === "roll") {
      var times = [0, 0.068, 0.132, 0.195, 0.272, 0.355, 0.435];
      var vols = [0.11, 0.095, 0.105, 0.08, 0.07, 0.052, 0.035];
      for (var i = 0; i < times.length; i++) {
        woodTap(jitter(310 + (i % 3) * 48, 0.15), 0.048, vols[i], times[i] + Math.random() * 0.012, 2.4, 0.82);
      }
    } else if (kind === "win") {
      warmNote(261.6, 0.42, 0.09, 0);
      warmNote(329.6, 0.44, 0.09, 0.09);
      warmNote(392.0, 0.48, 0.095, 0.18);
      warmNote(523.2, 0.68, 0.105, 0.28);
    }
  }

  UI.audio = { play: play };
})();
