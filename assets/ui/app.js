(function () {
  "use strict";
  var UI = window.GnuUI || {}, bridge = UI.bridge, board = UI.board, turnApi = UI.turn, anim = UI.anim;
  var $ = function (id) { return document.getElementById(id); };
  var elCanvas = $("board-canvas"), elEvalFill = $("eval-fill"), elEvalText = $("eval-text"),
    elTurnPill = $("turn-pill"), elTurn = $("turn-badge"), elStatus = $("status-text"), elAiLog = $("ai-log"),
    elOverlay = $("overlay"), elOvTitle = $("overlay-title"), elOvSub = $("overlay-sub"),
    btnRoll = $("btn-roll"), btnUndo = $("btn-undo"), btnHint = $("btn-hint"),
    btnNew = $("btn-new"), btnOvNew = $("btn-overlay-new"), selPly = $("sel-ply"), selMode = $("sel-mode");
  var state = null, session = null, hintMove = null, busy = false, ready = false, gen = 0, audioCtx = null;

  function playTone(f, d, t, v, dl) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!audioCtx) audioCtx = new AC(); if (audioCtx.state === "suspended") audioCtx.resume();
      var tm = audioCtx.currentTime + (dl || 0), o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = t || "triangle"; o.frequency.setValueAtTime(f, tm);
      g.gain.setValueAtTime(v || 0.08, tm); g.gain.exponentialRampToValueAtTime(0.001, tm + d);
      o.connect(g); g.connect(audioCtx.destination); o.start(tm); o.stop(tm + d + 0.01);
    } catch (_) {}
  }
  function sfx(k) {
    if (k === "roll") { playTone(320, 0.05, "square", 0.04, 0); playTone(470, 0.06, "square", 0.04, 0.07); playTone(390, 0.05, "square", 0.03, 0.14); }
    else if (k === "move") playTone(215, 0.07, "triangle", 0.08, 0);
    else if (k === "hit") { playTone(145, 0.1, "sawtooth", 0.09, 0); playTone(88, 0.1, "sine", 0.08, 0.04); }
    else if (k === "win") { playTone(440, 0.14, "triangle", 0.08, 0); playTone(554, 0.14, "triangle", 0.08, 0.1); playTone(659, 0.26, "triangle", 0.09, 0.2); }
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function getPly() { return parseInt(selPly.value, 10) || 0; }
  function isAiMode() { return selMode.value === "ai"; }
  function isAiTurn() { return !!(state && !state.game_over && isAiMode() && state.turn === 1); }
  function setStatus(m) { elStatus.textContent = m; }
  function pct(v) { return (Math.max(0, Math.min(1, Number(v) || 0)) * 100).toFixed(1) + "%"; }
  function fmtEq(v) { var n = Number(v) || 0; return (n >= 0 ? "+" : "") + n.toFixed(3); }
  function fmtPt(pt) { return pt === 24 ? "bar" : (pt < 0 ? "off" : String(pt + 1)); }
  function autoSelectBar() { var s = session && session.getSources(); if (s && s.length === 1 && s[0] === 24) session.selected = 24; }
  function render() {
    if (board) board.render(elCanvas, state, session, hintMove);
    var hasDice = !!(state && state.dice && state.dice[0] > 0), over = !!(state && state.game_over);
    elTurnPill.className = (!state || over ? "" : (state.turn === 1 ? "black" : "")) + (busy ? " busy" : "");
    elTurn.textContent = !state ? "—" : over ? "Финал" : (state.turn === 0 ? "Ход: Белые" : (isAiMode() ? "Ход: ИИ" : "Ход: Чёрные"));
    var ok = ready && !busy && state && !over && !isAiTurn();
    btnRoll.disabled = !(ok && !hasDice); btnUndo.disabled = !(ok && session && session.steps.length > 0);
    btnHint.disabled = !(ok && hasDice); btnNew.disabled = !ready;
  }

  function updateEval(ev) {
    if (!ev) return;
    var eq = ev.cubeful_equity !== undefined ? ev.cubeful_equity : (ev.equity !== undefined ? ev.equity : ev.cubeless_equity);
    var win = Number(ev.win) || 0, winW = ev.turn === 0 ? win : (1 - win);
    elEvalFill.style.height = Math.max(2, Math.min(98, winW * 100)).toFixed(1) + "%";
    elEvalText.textContent = "Eq(" + (ev.turn === 0 ? "Б" : "Ч") + "): " + fmtEq(eq) + "\nWin: " + pct(win) + " | G: " + pct(ev.win_gammon) + "\nBG: " + pct(ev.win_bg);
  }
  function showGameOver() {
    if (!state || !state.game_over) { elOverlay.classList.remove("show"); return; }
    var wt = state.win_type === 3 ? "Кокс (Backgammon)" : state.win_type === 2 ? "Марс (Gammon)" : "Обычная победа";
    var pts = (state.win_type || 1) * (state.use_cube ? (state.cube || 1) : 1);
    elOvTitle.textContent = state.winner === 0 ? (isAiMode() ? "Вы победили!" : "Победа Белых!") : (isAiMode() ? "Победа ИИ!" : "Победа Чёрных!");
    elOvSub.textContent = wt + " · +" + pts + " очк.";
    elOverlay.classList.add("show"); elEvalFill.style.height = state.winner === 0 ? "100%" : "0%"; sfx("win");
  }
  async function refreshEval(myGen, plies) {
    try { var ev = await bridge.evaluatePosition(plies || 0); if (myGen === gen) updateEval(ev); } catch (_) {}
  }
  async function commitMove(moves8, myGen) {
    busy = true; hintMove = null; render();
    try {
      await bridge.makeMove(moves8); if (myGen !== gen) return;
      session = null; state = await bridge.getState(); anim.releaseBoard(); if (myGen !== gen) return;
      if (state.game_over) { busy = false; render(); showGameOver(); return; }
      await refreshEval(myGen, 0); if (myGen !== gen) return;
      if (isAiTurn()) { await runAiTurn(myGen); return; }
      setStatus("Ход " + (state.turn === 0 ? "белых" : "чёрных") + ". Бросьте кости.");
    } catch (e) { anim.releaseBoard(); if (myGen === gen) setStatus("Ошибка хода: " + e.message); }
    busy = false; render();
  }
  async function runAiTurn(myGen) {
    busy = true; session = null; hintMove = null; anim.clearTrails();
    var ply = getPly(); setStatus("ИИ бросает кости..."); render();
    await wait(160); if (myGen !== gen) return;
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      setStatus("ИИ думает (" + ply + "-ply)..."); render();
      var best = await bridge.bestMove(ply); if (myGen !== gen) return;
      updateEval(best);
      var txt = turnApi.formatMove(best ? best.move : null);
      elAiLog.textContent = "ИИ: " + txt;
      if (best && best.move && best.move[0] >= 0) {
        var tr = await anim.animateSequence(state, best.move, state.turn, function (st, i, tot, hit) {
          sfx(hit ? "hit" : "move"); setStatus("ИИ (" + (i + 1) + "/" + tot + "): " + fmtPt(st.fromPt) + "/" + fmtPt(st.toPt));
        }, render);
        if (!tr || myGen !== gen) return;
        await commitMove(best.move, myGen);
      } else {
        setStatus("ИИ пропускает ход."); render(); await wait(420); if (myGen !== gen) return;
        await commitMove([-1, -1, -1, -1, -1, -1, -1, -1], myGen);
      }
    } catch (e) { anim.releaseBoard(); if (myGen === gen) { setStatus("Ошибка ИИ: " + e.message); busy = false; render(); } }
  }
  async function startNewGame() {
    var myGen = ++gen; anim.cancel(); anim.clearTrails();
    busy = true; session = null; hintMove = null; elAiLog.textContent = "—";
    elOverlay.classList.remove("show"); setStatus("Новая партия..."); render();
    try {
      await bridge.newGame(0, 1, 1, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      await refreshEval(myGen, 0); if (myGen !== gen) return;
      setStatus("Бросьте кости для начала.");
    } catch (e) { if (myGen === gen) setStatus("Ошибка: " + e.message); }
    busy = false; render();
  }

  async function onRoll() {
    if (busy || !ready || !state || state.game_over || state.dice[0] > 0 || isAiTurn()) return;
    var myGen = gen; busy = true; hintMove = null; anim.clearTrails(); render();
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      var legal = await bridge.getLegalMoves(); if (myGen !== gen) return;
      session = turnApi.createSession(state, legal);
      if (!legal.count) {
        setStatus("Нет ходов — пропуск."); render(); await wait(620); if (myGen !== gen) return;
        await commitMove([-1, -1, -1, -1, -1, -1, -1, -1], myGen); return;
      }
      autoSelectBar(); setStatus("Кубики " + state.dice[0] + "-" + state.dice[1] + ". Сделайте ход.");
    } catch (e) { if (myGen === gen) setStatus("Ошибка броска: " + e.message); }
    busy = false; render();
  }

  async function onHint() {
    if (busy || !ready || !state || state.game_over || state.dice[0] < 1 || isAiTurn()) return;
    var myGen = gen, ply = getPly(); busy = true; setStatus("Анализ (" + ply + "-ply)..."); render();
    try {
      var best = await bridge.bestMove(ply); if (myGen !== gen) return;
      updateEval(best);
      if (session && session.steps.length > 0) while (session.undo()) {}
      hintMove = (best && best.move && best.move[0] >= 0) ? best.move : null;
      setStatus("Подсказка: " + turnApi.formatMove(best ? best.move : null));
    } catch (e) { if (myGen === gen) setStatus("Ошибка подсказки: " + e.message); }
    busy = false; render();
  }

  async function onBoardTap(ev) {
    if (busy || !session || !state || state.game_over || isAiTurn()) return;
    var pt = board.hitTest(elCanvas, ev.clientX, ev.clientY, state);
    if (pt === null) return;
    if (session.selected !== null && session.getTargetsFrom(session.selected).indexOf(pt) >= 0) {
      var fromPt = session.selected, t = state.turn, myGen = gen;
      var p0 = (t === 0 ? session.active : session.opp).slice(), p1 = (t === 1 ? session.active : session.opp).slice(), off = session.off.slice();
      var srcA = t === 0 ? p0 : p1, oppA = t === 0 ? p1 : p0, isHit = pt >= 0 && pt <= 23 && oppA[23 - pt] === 1;
      if (srcA[fromPt] > 0) srcA[fromPt] -= 1; if (isHit) oppA[23 - pt] = 0;
      var st = session.pushStep(fromPt, pt);
      if (st) {
        hintMove = null; busy = true; sfx(st.hit ? "hit" : "move"); render();
        if (!(await anim.animateStep({ fromPt: fromPt, toPt: pt, player: t, hit: st.hit, boardSnap: { p0: p0, p1: p1, off: off }, duration: 270 }, render)) || myGen !== gen) return;
        if (session.isComplete()) { await commitMove(session.toMoves8(), myGen); return; }
        busy = false; autoSelectBar(); render(); return;
      }
    }
    session.selected = (pt !== session.selected && session.getSources().indexOf(pt) >= 0) ? pt : null;
    render();
  }

  async function boot() {
    elEvalText.style.whiteSpace = "pre-line";
    btnNew.addEventListener("click", startNewGame); btnOvNew.addEventListener("click", startNewGame);
    btnRoll.addEventListener("click", onRoll); btnHint.addEventListener("click", onHint);
    btnUndo.addEventListener("click", function () { if (session && !busy && session.undo()) { hintMove = null; sfx("move"); render(); } });
    selMode.addEventListener("change", function () { if (!busy && ready && isAiTurn() && state.dice[0] === 0) runAiTurn(gen); else render(); });
    elCanvas.addEventListener("pointerdown", onBoardTap); window.addEventListener("resize", render);
    if (!bridge || !bridge.isAvailable()) { setStatus("Мост window.GnuBG не найден."); return; }
    try { setStatus("Инициализация GnuBG..."); await bridge.init(); ready = true; await startNewGame(); }
    catch (e) { setStatus("Ошибка init: " + e.message); }
  }
  boot();
})();
