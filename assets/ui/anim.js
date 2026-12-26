(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var rafId = 0, runToken = 0;
  var active = { board: null, flights: [], stepHl: null, diceAnim: null, animMove: null };

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c = 1.15; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function clamp01(t) { return t < 0 ? 0 : (t > 1 ? 1 : t); }
  function cloneArr(a) { return a ? a.slice() : new Array(25).fill(0); }
  function cloneSnap(s) { return s ? { p0: cloneArr(s.p0), p1: cloneArr(s.p1), off: s.off.slice() } : null; }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    active.flights = []; active.stepHl = null; active.diceAnim = null; active.animMove = null; active.board = null;
  }

  function cancel() { runToken++; stopLoop(); }
  function releaseBoard() { active.board = null; active.animMove = null; }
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

  function runFlight(durationMs, flights, hl, animMeta, preSnap, postSnap, onRender) {
    var myTok = runToken;
    return new Promise(function (resolve) {
      var t0 = performance.now();
      active.flights = flights; active.stepHl = hl || null;
      active.animMove = animMeta || null;
      active.board = preSnap || null;
      function tick(now) {
        if (myTok !== runToken) { resolve(false); return; }
        var p = clamp01((now - t0) / durationMs);
        if (p < 1) {
          for (var i = 0; i < active.flights.length; i++) {
            var fl = active.flights[i], d = fl.delay || 0, sp = fl.span || (1 - d);
            var lp = clamp01((p - d) / sp);
            fl.t = easeOutCubic(lp);
            fl.visible = (p >= d) || !!fl.waitVisible;
          }
          if (active.animMove) active.animMove.t = easeOutCubic(clamp01(p / (active.animMove.span || 1)));
          onRender();
          rafId = requestAnimationFrame(tick);
        } else {
          // Atomic landing: swap static board to postSnap and clear flights in ONE render frame (zero blink!)
          rafId = 0;
          active.board = postSnap ? cloneSnap(postSnap) : null;
          active.flights = []; active.stepHl = null; active.animMove = null;
          onRender();
          resolve(true);
        }
      }
      rafId = requestAnimationFrame(tick);
    });
  }

  function animateStep(opts, onRender) {
    var hasHit = !!opts.hit;
    var dur = hasHit ? Math.round((opts.duration || 420) * 1.28) : (opts.duration || 420);
    var atkSpan = hasHit ? 0.66 : 1;
    var pre = opts.preSnap || opts.boardSnap || null;
    var post = opts.postSnap || null;
    if (!post && pre) {
      post = cloneSnap(pre);
      applyStepRaw(post.p0, post.p1, post.off, opts.player, opts.fromPt, opts.toPt);
    }
    var pArrPre = opts.player === 0 ? pre.p0 : pre.p1;
    var pArrPost = opts.player === 0 ? post.p0 : post.p1;
    var oArrPre = opts.player === 0 ? pre.p1 : pre.p0;
    var oArrPost = opts.player === 0 ? post.p1 : post.p0;
    var oldFrom = opts.fromPt >= 0 ? pArrPre[opts.fromPt] : 0;
    var newFrom = opts.fromPt >= 0 ? pArrPost[opts.fromPt] : 0;
    var oldTo = (opts.toPt >= 0 && opts.toPt <= 23) ? pArrPre[opts.toPt] : 0;
    var newTo = (opts.toPt >= 0 && opts.toPt <= 23) ? pArrPost[opts.toPt] : 0;

    var fl = [{
      player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt,
      oldFromCnt: oldFrom, newToCnt: newTo,
      t: 0, arc: 1, delay: 0, span: atkSpan, visible: true, waitVisible: true
    }];
    if (hasHit) {
      fl.push({
        player: opts.player ^ 1, fromPt: 23 - opts.toPt, toPt: 24,
        oldFromCnt: 1, newToCnt: oArrPost[24],
        t: 0, arc: 1.25, delay: 0.42, span: 0.58, visible: true, waitVisible: true
      });
    }
    var meta = {
      player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt, hit: hasHit,
      oldFrom: oldFrom, newFrom: newFrom, oldTo: oldTo, newTo: newTo,
      oldOppBar: oArrPre[24], newOppBar: oArrPost[24],
      span: atkSpan, t: 0
    };
    return runFlight(dur, fl, { player: opts.player, fromPt: opts.fromPt, toPt: opts.toPt }, meta, cloneSnap(pre), cloneSnap(post), onRender);
  }

  function waitToken(ms, tok) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(tok === runToken); }, ms); });
  }

  async function animateSequence(state, move8, player, onStepStart, onRender) {
    var myTok = runToken;
    var cur = { p0: cloneArr(state.player0), p1: cloneArr(state.player1), off: state.borne_off.slice() };
    var steps = [];
    if (move8) {
      for (var i = 0; i < 8 && move8[i] >= 0; i += 2) steps.push({ fromPt: move8[i], toPt: move8[i + 1] });
    }
    var isMulti = steps.length > 2;
    for (var s = 0; s < steps.length; s++) {
      if (myTok !== runToken) return false;
      var st = steps[s], pre = cloneSnap(cur), post = cloneSnap(cur);
      var res = applyStepRaw(post.p0, post.p1, post.off, player, st.fromPt, st.toPt);
      if (onStepStart) onStepStart(st, s, steps.length, res.hit);
      var ok = await animateStep({
        fromPt: st.fromPt, toPt: st.toPt, player: player, hit: res.hit,
        preSnap: pre, postSnap: post, duration: isMulti ? 360 : 420
      }, onRender);
      if (!ok) return false;
      cur = post;
      if (s < steps.length - 1 && !(await waitToken(res.hit ? 200 : (isMulti ? 120 : 160), myTok))) return false;
    }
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
          faces = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]; lastFace = now;
        }
        var settle = easeOutCubic(p), fadeIn = clamp01(p / 0.18), spread = (1 - settle) * 18;
        var y0 = -Math.sin(p * Math.PI) * 26 * (1 - p * 0.35), y1 = -Math.sin(clamp01(p * 1.08) * Math.PI) * 21 * (1 - p * 0.35);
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
