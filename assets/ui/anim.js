(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var rafId = 0, runToken = 0;
  var active = { board: null, flights: [], stepHl: null, diceAnim: null };

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp01(t) { return t < 0 ? 0 : (t > 1 ? 1 : t); }
  function cloneArr(a) { return a ? a.slice() : new Array(25).fill(0); }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    active.flights = []; active.stepHl = null; active.diceAnim = null; active.board = null;
  }

  function cancel() { runToken++; stopLoop(); }
  function releaseBoard() { active.board = null; }
  function getFrame() { return active; }

  function applyStepRaw(p0, p1, off, player, fromPt, toPt) {
    var a = player === 0 ? p0 : p1, o = player === 0 ? p1 : p0, hit = false;
    if (fromPt >= 0 && fromPt <= 24 && a[fromPt] > 0) a[fromPt] -= 1;
    if (toPt >= 0 && toPt <= 23) {
      var oppPt = 23 - toPt;
      if (o[oppPt] === 1) { o[oppPt] = 0; o[24] += 1; hit = true; }
      a[toPt] += 1;
    } else if (toPt < 0) off[player] += 1;
    return { hit: hit };
  }

  function runFlight(durationMs, flights, hl, boardOverride, onRender) {
    var myTok = runToken;
    return new Promise(function (resolve) {
      var t0 = performance.now();
      active.flights = flights; active.stepHl = hl || null; active.board = boardOverride || null;
      function tick(now) {
        if (myTok !== runToken) { resolve(false); return; }
        var p = clamp01((now - t0) / durationMs), e = easeOutCubic(p);
        for (var i = 0; i < active.flights.length; i++) active.flights[i].t = e;
        onRender();
        if (p < 1) { rafId = requestAnimationFrame(tick); }
        else { rafId = 0; active.flights = []; active.stepHl = null; active.board = null; onRender(); resolve(true); }
      }
      rafId = requestAnimationFrame(tick);
    });
  }

  function animateStep(opts, onRender) {
    var dur = opts.duration || 500;
    var fl = [{ player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt, t: 0, arc: 1 }];
    if (opts.hit) fl.push({ player: opts.player ^ 1, fromPt: 23 - opts.toPt, toPt: 24, t: 0, arc: 0.78 });
    return runFlight(dur, fl, { player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt }, opts.boardSnap || null, onRender);
  }

  function waitToken(ms, tok) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(tok === runToken); }, ms); });
  }

  async function animateSequence(state, move8, player, onStepStart, onRender) {
    var myTok = runToken;
    var p0 = cloneArr(state.player0), p1 = cloneArr(state.player1), off = state.borne_off.slice();
    var steps = [];
    if (move8) {
      for (var i = 0; i < 8 && move8[i] >= 0; i += 2) steps.push({ fromPt: move8[i], toPt: move8[i + 1] });
    }
    for (var s = 0; s < steps.length; s++) {
      if (myTok !== runToken) return false;
      var st = steps[s];
      var flySnapP0 = cloneArr(p0), flySnapP1 = cloneArr(p1), flySnapOff = off.slice();
      var srcArr = player === 0 ? flySnapP0 : flySnapP1;
      if (st.fromPt >= 0 && st.fromPt <= 24 && srcArr[st.fromPt] > 0) srcArr[st.fromPt] -= 1;
      var oppPt = st.toPt >= 0 && st.toPt <= 23 ? (23 - st.toPt) : -1;
      var oppArr = player === 0 ? flySnapP1 : flySnapP0;
      var isHit = oppPt >= 0 && oppArr[oppPt] === 1;
      if (isHit) oppArr[oppPt] = 0;

      applyStepRaw(p0, p1, off, player, st.fromPt, st.toPt);
      if (onStepStart) onStepStart(st, s, steps.length, isHit);

      var ok = await animateStep({
        fromPt: st.fromPt, toPt: st.toPt, player: player, hit: isHit,
        boardSnap: { p0: flySnapP0, p1: flySnapP1, off: flySnapOff }, duration: 520
      }, onRender);
      if (!ok) return false;

      // Hold updated board snapshot during pause and after final submove (no snapback)
      active.board = { p0: cloneArr(p0), p1: cloneArr(p1), off: off.slice() };
      onRender();
      if (s < steps.length - 1 && !(await waitToken(300, myTok))) return false;
    }
    active.stepHl = null; onRender();
    return true;
  }

  function animateDice(finalDice, player, onRender) {
    var myTok = runToken, dur = 500;
    return new Promise(function (resolve) {
      var t0 = performance.now(), lastFace = 0;
      var faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      function tick(now) {
        if (myTok !== runToken) { resolve(false); return; }
        var p = clamp01((now - t0) / dur);
        if (now - lastFace > 68 && p < 0.84) {
          faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
          lastFace = now;
        }
        var bounce = Math.sin(p * Math.PI) * 20 * (1 - p * 0.35);
        var rot = (1 - easeOutCubic(p)) * (p < 0.5 ? 2.6 : -2.6) * Math.PI * 0.28;
        var sc = 1 + Math.sin(p * Math.PI) * 0.16;
        active.diceAnim = {
          player: player, vals: p < 0.85 ? faces : finalDice,
          yOff: -bounce, rot0: rot * (1 - p), rot1: -rot * 1.15 * (1 - p), scale: sc
        };
        onRender();
        if (p < 1) { rafId = requestAnimationFrame(tick); }
        else { rafId = 0; active.diceAnim = null; onRender(); resolve(true); }
      }
      rafId = requestAnimationFrame(tick);
    });
  }

  UI.anim = {
    cancel: cancel, releaseBoard: releaseBoard, getFrame: getFrame,
    animateStep: animateStep, animateSequence: animateSequence, animateDice: animateDice
  };
})();
