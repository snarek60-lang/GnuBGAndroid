(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var rafId = 0, runToken = 0;
  var active = { board: null, flights: [], stepHl: null, diceAnim: null };

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c = 1.15; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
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
        var p = clamp01((now - t0) / durationMs);
        for (var i = 0; i < active.flights.length; i++) {
          var fl = active.flights[i], d = fl.delay || 0, sp = fl.span || (1 - d);
          var lp = clamp01((p - d) / sp);
          fl.t = easeOutCubic(lp);
          fl.raw = lp;
          fl.visible = (p >= d) || !!fl.waitVisible;
        }
        onRender();
        if (p < 1) { rafId = requestAnimationFrame(tick); }
        else { rafId = 0; active.flights = []; active.stepHl = null; active.board = null; onRender(); resolve(true); }
      }
      rafId = requestAnimationFrame(tick);
    });
  }

  function animateStep(opts, onRender) {
    var baseDur = opts.duration || 420;
    var hasHit = !!opts.hit;
    var dur = hasHit ? Math.round(baseDur * 1.28) : baseDur;
    var fl = [{
      player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt,
      t: 0, raw: 0, arc: 1, delay: 0, span: hasHit ? 0.68 : 1, visible: true, waitVisible: true
    }];
    if (hasHit) {
      // Hold hit blot visibly on its point until struck, then launch it in a clean arc to the bar
      fl.push({
        player: opts.player ^ 1, fromPt: 23 - opts.toPt, toPt: 24,
        t: 0, raw: 0, arc: 1.28, delay: 0.42, span: 0.58, visible: true, waitVisible: true
      });
    }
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
    var isMulti = steps.length > 2;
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
        boardSnap: { p0: flySnapP0, p1: flySnapP1, off: flySnapOff },
        duration: isMulti ? 360 : 420
      }, onRender);
      if (!ok) return false;

      active.board = { p0: cloneArr(p0), p1: cloneArr(p1), off: off.slice() };
      onRender();
      // Gentle stagger between steps (longer for hits, snappier on doubles)
      if (s < steps.length - 1 && !(await waitToken(isHit ? 210 : (isMulti ? 125 : 170), myTok))) return false;
    }
    active.stepHl = null; onRender();
    return true;
  }

  function animateDice(finalDice, player, onRender) {
    var myTok = runToken, dur = 520;
    return new Promise(function (resolve) {
      var t0 = performance.now(), lastFace = 0;
      var faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      function tick(now) {
        if (myTok !== runToken) { resolve(false); return; }
        var p = clamp01((now - t0) / dur);
        if (now - lastFace > 62 && p < 0.8) {
          faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
          lastFace = now;
        }
        var settle = easeOutCubic(p), fadeIn = clamp01(p / 0.18);
        var spread = (1 - settle) * 18;
        var y0 = -Math.sin(p * Math.PI) * 26 * (1 - p * 0.35);
        var y1 = -Math.sin(clamp01(p * 1.08) * Math.PI) * 21 * (1 - p * 0.35);
        var rotEnv = (1 - settle) * (1 - p * 0.25);
        var sc = 0.84 + 0.16 * easeOutBack(clamp01(p / 0.45)) + Math.sin(p * Math.PI) * 0.08;
        active.diceAnim = {
          player: player, vals: p < 0.82 ? faces : finalDice,
          alpha: fadeIn, spread: spread, yOff0: y0, yOff1: y1,
          rot0: rotEnv * Math.PI * 1.1, rot1: -rotEnv * Math.PI * 1.25, scale: sc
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
