(function () {
  "use strict";
  var UI = window.GnuUI || {}, bridge = UI.bridge, board = UI.board, turnApi = UI.turn, anim = UI.anim, audio = UI.audio;
  var $ = function (id) { return document.getElementById(id); };
  var elCanvas = $("board-canvas"), elEvalFill = $("eval-fill"), elEvalText = $("eval-text"),
    elScore = $("score-text"), elTurnPill = $("turn-pill"), elTurn = $("turn-badge"), elStatus = $("status-text"),
    elAiLog = $("ai-log"), elOverlay = $("overlay"), elOvTitle = $("overlay-title"), elOvSub = $("overlay-sub"),
    btnRoll = $("btn-roll"), btnUndo = $("btn-undo"), btnHint = $("btn-hint"),
    btnNew = $("btn-new"), btnOvNew = $("btn-overlay-new"), selPly = $("sel-ply"), selMode = $("sel-mode"), selMatch = $("sel-match");
  var state = null, session = null, hintMove = null, busy = false, ready = false, gen = 0;
  var matchScore = [0, 0], activeMatchLen = 5, gameAwarded = false;

  function sfx(k) { if (audio && audio.play) audio.play(k); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function getPly() { var v = parseInt(selPly.value, 10); return isNaN(v) ? 2 : Math.max(0, Math.min(4, v)); }
  function getMatchLen() { var v = parseInt(selMatch.value, 10); return isNaN(v) ? 5 : Math.max(0, v); }
  function isAiMode() { return selMode.value === "ai"; } function isAiTurn() { return !!(state && !state.game_over && isAiMode() && state.turn === 0); }
  function setStatus(m) { elStatus.textContent = m; } function pct(v) { return (Math.max(0, Math.min(1, Number(v) || 0)) * 100).toFixed(1) + "%"; }
  function fmtEq(v) { var n = Number(v) || 0; return (n >= 0 ? "+" : "") + n.toFixed(3); } function fmtPt(pt) { return pt === 24 ? "bar" : (pt < 0 ? "off" : String(pt + 1)); }
  function updateScoreboard() { if (elScore) elScore.textContent = "Ч: " + matchScore[1] + " – Б: " + matchScore[0] + (activeMatchLen > 0 ? " / до " + activeMatchLen : " · Партия"); }
  function autoSelectBar() { var s = session && session.getSources(); if (s && s.length === 1 && s[0] === 24) session.selected = 24; }
  function render() {
    if (board) board.render(elCanvas, state, session, hintMove);
    var hasDice = !!(state && state.dice && state.dice[0] > 0), over = !!(state && state.game_over);
    elTurnPill.className = (!state || over ? "" : (state.turn === 1 ? "black" : "")) + (busy ? " busy" : "");
    elTurn.textContent = !state ? "—" : over ? "Финал" : (state.turn === 0 ? (isAiMode() ? "ИИ (Белые)" : "Ход: Белые") : (isAiMode() ? "Вы (Чёрные)" : "Ход: Чёрные"));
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
    var wt = state.win_type === 3 ? "Кокс (Backgammon)" : state.win_type === 2 ? "Марс (Gammon)" : "Обычная";
    var pts = (state.win_type || 1) * (state.use_cube ? (state.cube || 1) : 1);
    if (!gameAwarded) { matchScore[state.winner] += pts; gameAwarded = true; }
    updateScoreboard();
    var matchDone = activeMatchLen > 0 && matchScore[state.winner] >= activeMatchLen;
    var sc = "Ч: " + matchScore[1] + " – Б: " + matchScore[0] + (activeMatchLen > 0 ? " до " + activeMatchLen : "");
    if (matchDone) {
      elOvTitle.textContent = isAiMode() ? (state.winner === 1 ? "Победа в матче!" : "Матч за ИИ") : "Победа в матче!";
      elOvSub.textContent = (state.winner === 1 ? "Чёрные" : "Белые") + " (" + wt + " +" + pts + ")\nФинальный счёт — " + sc;
      btnOvNew.textContent = "Новый матч"; btnOvNew.dataset.next = "0";
    } else {
      elOvTitle.textContent = state.winner === 1 ? (isAiMode() ? "Вы выиграли партию!" : "Партия: Чёрные") : (isAiMode() ? "Партию взял ИИ" : "Партия: Белые");
      elOvSub.textContent = wt + " · +" + pts + " очк.\nСчёт — " + sc;
      btnOvNew.textContent = "Следующая партия"; btnOvNew.dataset.next = "1";
    }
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
      await autoRoll(myGen); return;
    } catch (e) { anim.releaseBoard(); if (myGen === gen) setStatus("Ошибка хода: " + e.message); }
    busy = false; render();
  }
  async function autoRoll(myGen) {
    busy = true; setStatus(isAiMode() ? "Ваш ход — бросаем кости..." : ("Ход " + (state.turn === 0 ? "белых" : "чёрных") + " — бросаем...")); render();
    await wait(300);
    if (myGen !== gen || !ready || !state || state.game_over || state.dice[0] > 0 || isAiTurn()) {
      if (myGen === gen) { busy = false; render(); } return;
    }
    await performRoll(myGen);
  }
  async function runAiTurn(myGen) {
    busy = true; session = null; hintMove = null;
    var ply = getPly(); setStatus("ИИ бросает кости..."); render();
    await wait(220); if (myGen !== gen) return;
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      setStatus("ИИ думает (" + ply + "-ply)..."); render();
      var best = await bridge.bestMove(ply); if (myGen !== gen) return;
      updateEval(best);
      elAiLog.textContent = "ИИ: " + turnApi.formatMove(best ? best.move : null);
      if (best && best.move && best.move[0] >= 0) {
        var ok = await anim.animateSequence(state, best.move, state.turn, function (st, i, tot, hit) {
          sfx(hit ? "hit" : "move"); setStatus("ИИ (" + (i + 1) + "/" + tot + "): " + fmtPt(st.fromPt) + "/" + fmtPt(st.toPt));
        }, render);
        if (!ok || myGen !== gen) return;
        await commitMove(best.move, myGen);
      } else {
        setStatus("ИИ пропускает ход."); render(); await wait(450); if (myGen !== gen) return;
        await commitMove([-1, -1, -1, -1, -1, -1, -1, -1], myGen);
      }
    } catch (e) { anim.releaseBoard(); if (myGen === gen) { setStatus("Ошибка ИИ: " + e.message); busy = false; render(); } }
  }
  async function startNewGame(resetMatch) {
    var myGen = ++gen; anim.cancel();
    if (resetMatch) { matchScore = [0, 0]; activeMatchLen = getMatchLen(); }
    gameAwarded = false; updateScoreboard();
    busy = true; session = null; hintMove = null; elAiLog.textContent = "—";
    elOverlay.classList.remove("show"); setStatus(resetMatch ? "Новый матч..." : "Следующая партия..."); render();
    try {
      await bridge.newGame(activeMatchLen, activeMatchLen === 1 ? 0 : 1, activeMatchLen === 0 ? 1 : 0, 0);
      if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      await refreshEval(myGen, 0); if (myGen !== gen) return;
      if (isAiTurn()) { await runAiTurn(myGen); return; }
      await autoRoll(myGen); return;
    } catch (e) { if (myGen === gen) setStatus("Ошибка: " + e.message); }
    busy = false; render();
  }
  async function performRoll(myGen) {
    busy = true; hintMove = null; render();
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      var legal = await bridge.getLegalMoves(); if (myGen !== gen) return;
      session = turnApi.createSession(state, legal);
      if (!legal.count) {
        setStatus("Нет ходов — пропуск."); render(); await wait(650); if (myGen !== gen) return;
        await commitMove([-1, -1, -1, -1, -1, -1, -1, -1], myGen); return;
      }
      autoSelectBar(); setStatus("Кубики " + state.dice[0] + "-" + state.dice[1] + ". Сделайте ход.");
    } catch (e) { if (myGen === gen) setStatus("Ошибка броска: " + e.message); }
    busy = false; render();
  }
  async function onRoll() {
    if (busy || !ready || !state || state.game_over || state.dice[0] > 0 || isAiTurn()) return;
    await performRoll(gen);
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
    var chain = session.selected !== null ? session.getChainTo(session.selected, pt) : null;
    if (chain && chain.length > 0) {
      var t = state.turn, myGen = gen; hintMove = null; busy = true;
      for (var i = 0; i < chain.length; i++) {
        var hop = chain[i];
        var p0 = (t === 0 ? session.active : session.opp).slice(), p1 = (t === 1 ? session.active : session.opp).slice(), off = session.off.slice();
        var srcA = t === 0 ? p0 : p1, oppA = t === 0 ? p1 : p0, isHit = hop.to >= 0 && hop.to <= 23 && oppA[23 - hop.to] === 1;
        if (srcA[hop.from] > 0) srcA[hop.from] -= 1; if (isHit) oppA[23 - hop.to] = 0;
        var st = session.pushStep(hop.from, hop.to); if (!st) break;
        sfx(st.hit ? "hit" : "move"); render();
        if (!(await anim.animateStep({ fromPt: st.from, toPt: st.to, player: t, hit: st.hit, boardSnap: { p0: p0, p1: p1, off: off }, duration: 500 }, render)) || myGen !== gen) return;
        if (i < chain.length - 1) await wait(160);
        if (myGen !== gen) return;
      }
      if (session.isComplete()) { await commitMove(session.toMoves8(), myGen); return; }
      busy = false; autoSelectBar(); render(); return;
    }
    session.selected = (pt !== session.selected && session.getSources().indexOf(pt) >= 0) ? pt : null;
    render();
  }
  async function boot() {
    elEvalText.style.whiteSpace = "pre-line"; activeMatchLen = getMatchLen(); updateScoreboard();
    btnNew.addEventListener("click", function () { startNewGame(true); }); btnOvNew.addEventListener("click", function () { startNewGame(btnOvNew.dataset.next !== "1"); });
    btnRoll.addEventListener("click", onRoll); btnHint.addEventListener("click", onHint);
    btnUndo.addEventListener("click", function () { if (session && !busy && session.undo()) { hintMove = null; sfx("move"); render(); } });
    selMatch.addEventListener("change", function () {
      var lbl = selMatch.options[selMatch.selectedIndex].text;
      if (ready && !busy && !matchScore[0] && !matchScore[1] && (!state || (!state.dice[0] && !session))) startNewGame(true);
      else setStatus("Длина «" + lbl + "» — нажмите «Новая игра».");
    });
    selMode.addEventListener("change", function () { if (!busy && ready && isAiTurn() && state.dice[0] === 0) runAiTurn(gen); else render(); });
    elCanvas.addEventListener("pointerdown", onBoardTap); window.addEventListener("resize", render);
    if (!bridge || !bridge.isAvailable()) { setStatus("Мост window.GnuBG не найден."); return; }
    try { setStatus("Инициализация GnuBG..."); await bridge.init(); ready = true; await startNewGame(true); }
    catch (e) { setStatus("Ошибка init: " + e.message); }
  }
  boot();
})();
