(function () {
  "use strict";
  var UI = window.GnuUI || {}, bridge = UI.bridge, board = UI.board, turnApi = UI.turn;
  var anim = UI.anim, audio = UI.audio, themes = UI.themes, stats = UI.stats, panel = UI.panel;
  var $ = function (id) { return document.getElementById(id); };
  var elCanvas = $("board-canvas"), elEvalFill = $("eval-fill"), elTurnPill = $("turn-pill"), elTurn = $("turn-badge");
  var elStatus = $("status-text"), elAiLog = $("ai-log"), elOverlay = $("overlay"), elOvTitle = $("overlay-title"), elOvSub = $("overlay-sub");
  var btnRoll = $("btn-roll"), btnUndo = $("btn-undo"), btnHint = $("btn-hint"), btnHintClose = $("btn-hint-close");
  var btnNew = $("btn-new"), btnOvNew = $("btn-overlay-new");
  var selPly = $("sel-ply"), selMode = $("sel-mode"), selMatch = $("sel-match"), selTheme = $("sel-theme");

  var state = null, session = null, hintMove = null, hintColor = null, lastAnalysis = null;
  var busy = false, ready = false, gen = 0, matchScore = [0, 0], activeMatchLen = 5, gameAwarded = false;

  function sfx(k) { if (audio && audio.play) audio.play(k); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function isTurbo() { return selPly.value === "turbo"; }
  function getPly() { var v = parseInt(selPly.value, 10); return isNaN(v) ? 2 : Math.max(0, Math.min(4, v)); }
  function getMatchLen() { var v = parseInt(selMatch.value, 10); return isNaN(v) ? 5 : Math.max(0, v); }
  function isAiMode() { return selMode.value === "ai"; }
  function isAiTurn() { return !!(state && !state.game_over && isAiMode() && state.turn === 0); }
  function setStatus(m) { elStatus.textContent = m; }
  function fmtPt(pt) { return pt === 24 ? "bar" : (pt < 0 ? "off" : String(pt + 1)); }
  function clearHints() { hintMove = null; hintColor = null; lastAnalysis = null; panel.hideHintPanel(); }
  function autoSelectBar() { var s = session && session.getSources(); if (s && s.length === 1 && s[0] === 24) session.selected = 24; }

  function render() {
    if (board) board.render(elCanvas, state, session, hintMove, hintColor);
    panel.updateScoreboard(matchScore, activeMatchLen, state, session);
    var hasDice = !!(state && state.dice && state.dice[0] > 0), over = !!(state && state.game_over);
    elTurnPill.className = (!state || over ? "" : (state.turn === 1 ? "black" : "")) + (busy ? " busy" : "");
    elTurn.textContent = !state ? "—" : over ? "Финал" : (state.turn === 0 ? (isAiMode() ? "ИИ (Белые)" : "Белые") : (isAiMode() ? "Вы (Чёрные)" : "Чёрные"));
    var ok = ready && !busy && state && !over && !isAiTurn();
    btnRoll.disabled = !(ok && !hasDice); btnUndo.disabled = !(ok && session && session.steps.length > 0);
    btnHint.disabled = !(ok && hasDice); btnNew.disabled = !ready;
  }

  function showGameOver() {
    if (!state || !state.game_over) { elOverlay.classList.remove("show"); return; }
    var wt = state.win_type === 3 ? "Кокс (Backgammon)" : state.win_type === 2 ? "Марс (Gammon)" : "Обычная";
    var pts = (state.win_type || 1) * (state.use_cube ? (state.cube || 1) : 1);
    if (!gameAwarded) { matchScore[state.winner] += pts; gameAwarded = true; }
    panel.updateScoreboard(matchScore, activeMatchLen, state, session);
    var done = activeMatchLen > 0 && matchScore[state.winner] >= activeMatchLen;
    var sc = "Ч: " + matchScore[1] + " — Б: " + matchScore[0] + (activeMatchLen > 0 ? " до " + activeMatchLen : "");
    elOvTitle.textContent = done ? (isAiMode() ? (state.winner === 1 ? "Победа в матче!" : "Матч за ИИ") : "Победа в матче!")
      : (state.winner === 1 ? (isAiMode() ? "Вы выиграли партию!" : "Партия: Чёрные") : (isAiMode() ? "Партию взял ИИ" : "Партия: Белые"));
    elOvSub.textContent = wt + " · +" + pts + " очк.\n" + sc + "\n\n" + (done ? stats.summaryMatch() : stats.summaryGame());
    btnOvNew.textContent = done ? "Новый матч" : "Следующая партия"; btnOvNew.dataset.next = done ? "0" : "1";
    elOverlay.classList.add("show"); elEvalFill.style.height = state.winner === 0 ? "100%" : "0%"; sfx("win");
  }

  async function refreshEval(myGen, plies) {
    try { var ev = await bridge.evaluatePosition(plies || 0); if (myGen === gen) { panel.updateEval(ev); return ev; } } catch (_) {}
    return null;
  }

  async function commitMove(moves8, myGen, fromHuman) {
    var grade = (fromHuman && state && !isAiTurn()) ? await panel.gradeHumanMove(bridge, lastAnalysis, moves8) : null;
    busy = true; clearHints(); render();
    try {
      await bridge.makeMove(moves8); if (myGen !== gen) return;
      session = null; state = await bridge.getState(); anim.releaseBoard(); if (myGen !== gen) return;
      if (state.game_over) { busy = false; render(); showGameOver(); return; }
      var evA = await refreshEval(myGen, 0); if (myGen !== gen) return;
      if (grade) {
        var same = grade.played && turnApi.formatMove(grade.played) === turnApi.formatMove(grade.bestMove);
        stats.recordLoss(grade.loss !== undefined ? grade.loss : (same ? 0 : Math.max(0, grade.bestEq + (evA ? Number(evA.cubeful_equity) || 0 : 0))));
      }
      if (isAiTurn()) { await runAiTurn(myGen); return; }
      await autoRoll(myGen); return;
    } catch (e) { anim.releaseBoard(); if (myGen === gen) setStatus("Ошибка хода: " + e.message); }
    busy = false; render();
  }

  async function autoRoll(myGen) {
    busy = true; setStatus(isAiMode() ? "Ваш ход — бросаем..." : ("Ход " + (state.turn === 0 ? "белых" : "чёрных") + "...")); render();
    await wait(280);
    if (myGen !== gen || !ready || !state || state.game_over || state.dice[0] > 0 || isAiTurn()) { if (myGen === gen) { busy = false; render(); } return; }
    await performRoll(myGen);
  }

  async function queryBestMove(isHint) {
    var mode = selPly.value;
    if (typeof bridge.bestMoveTurbo === "function") {
      if (isHint) return bridge.bestMoveTurbo(5, -2, 4000);
      if (mode === "exact3") return bridge.bestMoveTurbo(3, -3, 12000);
      if (mode === "exact2") return bridge.bestMoveTurbo(5, -2, 4000);
      if (mode === "exact1") return bridge.bestMoveTurbo(5, -1, 2000);
      if (mode === "turbo") return bridge.bestMoveTurbo(5, 128, 1200);
    }
    return bridge.bestMove(mode === "exact3" ? 3 : (mode === "exact1" ? 1 : (isTurbo() ? 2 : getPly())));
  }

  async function runAiTurn(myGen) {
    busy = true; session = null; clearHints(); setStatus("ИИ бросает кости..."); render();
    await wait(200); if (myGen !== gen) return;
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      var lbl = selPly.options[selPly.selectedIndex].text;
      setStatus("ИИ думает (" + lbl + ")..."); render();
      var best = await queryBestMove(false); if (myGen !== gen) return;
      panel.updateEval(best);
      elAiLog.textContent = turnApi.formatMove(best ? best.move : null) + (best && best.elapsed_ms ? (" · " + best.elapsed_ms + "ms") : "");
      if (best && best.move && best.move[0] >= 0) {
        var ok = await anim.animateSequence(state, best.move, state.turn, function (st, i, tot, hit) {
          sfx(hit ? "hit" : "move"); setStatus("ИИ (" + (i + 1) + "/" + tot + "): " + fmtPt(st.fromPt) + "/" + fmtPt(st.toPt));
        }, render);
        if (ok && myGen === gen) await commitMove(best.move, myGen, false);
      } else { setStatus("ИИ пропускает ход."); render(); await wait(420); if (myGen === gen) await commitMove([-1,-1,-1,-1,-1,-1,-1,-1], myGen, false); }
    } catch (e) { anim.releaseBoard(); if (myGen === gen) { setStatus("Ошибка ИИ: " + e.message); busy = false; render(); } }
  }

  async function startNewGame(resetMatch) {
    var myGen = ++gen; anim.cancel(); clearHints();
    if (resetMatch) { matchScore = [0, 0]; activeMatchLen = getMatchLen(); stats.resetMatch(); } else stats.resetGame();
    gameAwarded = false; busy = true; session = null; elAiLog.textContent = "—";
    elOverlay.classList.remove("show"); setStatus(resetMatch ? "Новый матч..." : "Следующая партия..."); render();
    try {
      await bridge.newGame(activeMatchLen, activeMatchLen === 1 ? 0 : 1, activeMatchLen === 0 ? 1 : 0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      await refreshEval(myGen, 0); if (myGen !== gen) return;
      if (isAiTurn()) { await runAiTurn(myGen); return; }
      await autoRoll(myGen); return;
    } catch (e) { if (myGen === gen) setStatus("Ошибка: " + e.message); }
    busy = false; render();
  }

  async function performRoll(myGen) {
    busy = true; clearHints(); render();
    try {
      await bridge.rollDice(0, 0); if (myGen !== gen) return;
      state = await bridge.getState(); if (myGen !== gen) return;
      sfx("roll"); if (!(await anim.animateDice(state.dice, state.turn, render)) || myGen !== gen) return;
      var legal = await bridge.getLegalMoves(); if (myGen !== gen) return;
      session = turnApi.createSession(state, legal);
      if (!legal.count) { setStatus("Нет ходов — пропуск."); render(); await wait(600); if (myGen === gen) await commitMove([-1,-1,-1,-1,-1,-1,-1,-1], myGen, false); return; }
      autoSelectBar(); setStatus("Кубики " + state.dice[0] + "-" + state.dice[1] + ". Сделайте ход.");
    } catch (e) { if (myGen === gen) setStatus("Ошибка броска: " + e.message); }
    busy = false; render();
  }

  async function onHint() {
    if (busy || !ready || !state || state.game_over || state.dice[0] < 1 || isAiTurn()) return;
    var myGen = gen; busy = true; setStatus("Анализ (2-ply 6T Exact)..."); render();
    try {
      var res = await queryBestMove(true); if (myGen !== gen) return;
      panel.updateEval(res); lastAnalysis = res;
      if (session && session.steps.length > 0) while (session.undo()) {}
      var top = panel.renderHintPanel(res, function (mv, col) { hintMove = mv; hintColor = col; render(); });
      if (top) { hintMove = top.move; hintColor = top.color; }
      else { hintMove = (res && res.move && res.move[0] >= 0) ? res.move : null; hintColor = stats.classify(0).color; }
      setStatus("Подсказка: " + turnApi.formatMove(res ? res.move : null) + (res && res.elapsed_ms ? (" (" + res.elapsed_ms + "ms)") : ""));
    } catch (e) { if (myGen === gen) setStatus("Ошибка анализа: " + e.message); }
    busy = false; render();
  }

  async function onBoardTap(ev) {
    if (busy || !session || !state || state.game_over || isAiTurn()) return;
    var pt = board.hitTest(elCanvas, ev.clientX, ev.clientY, state); if (pt === null) return;
    var chain = session.selected !== null ? session.getChainTo(session.selected, pt) : null;
    if (chain && chain.length > 0) {
      var t = state.turn, myGen = gen; hintMove = null; hintColor = null; busy = true;
      for (var i = 0; i < chain.length; i++) {
        var hop = chain[i];
        var preSnap = {
          p0: (t === 0 ? session.active : session.opp).slice(),
          p1: (t === 1 ? session.active : session.opp).slice(),
          off: session.off.slice()
        };
        var st = session.pushStep(hop.from, hop.to); if (!st) break;
        var postSnap = {
          p0: (t === 0 ? session.active : session.opp).slice(),
          p1: (t === 1 ? session.active : session.opp).slice(),
          off: session.off.slice()
        };
        sfx(st.hit ? "hit" : "move");
        if (!(await anim.animateStep({ fromPt: st.from, toPt: st.to, player: t, hit: st.hit, preSnap: preSnap, postSnap: postSnap, duration: chain.length > 2 ? 360 : 420 }, render)) || myGen !== gen) return;
        if (i < chain.length - 1) await wait(st.hit ? 200 : (chain.length > 2 ? 120 : 145)); if (myGen !== gen) return;
      }
      if (session.isComplete()) { await commitMove(session.toMoves8(), myGen, true); return; }
      busy = false; autoSelectBar(); render(); return;
    }
    session.selected = (pt !== session.selected && session.getSources().indexOf(pt) >= 0) ? pt : null; render();
  }

  async function boot() {
    selTheme.value = themes.currentId();
    if (UI.select) UI.select.enhanceAll();
    selTheme.addEventListener("change", function () { themes.set(selTheme.value); if (UI.select) UI.select.syncAll(); render(); });
    btnHintClose.addEventListener("click", function () { panel.hideHintPanel(); hintMove = null; hintColor = null; render(); });
    btnNew.addEventListener("click", function () { startNewGame(true); }); btnOvNew.addEventListener("click", function () { startNewGame(btnOvNew.dataset.next !== "1"); });
    btnRoll.addEventListener("click", function () { if (!busy && ready && state && !state.game_over && state.dice[0] === 0 && !isAiTurn()) performRoll(gen); });
    btnHint.addEventListener("click", onHint);
    btnUndo.addEventListener("click", function () { if (session && !busy && session.undo()) { hintMove = null; sfx("move"); render(); } });
    selMatch.addEventListener("change", function () {
      if (ready && !busy && !matchScore[0] && !matchScore[1] && (!state || (!state.dice[0] && !session))) startNewGame(true);
      else setStatus("Длина «" + selMatch.options[selMatch.selectedIndex].text + "» — нажмите «Новая игра».");
    });
    selMode.addEventListener("change", function () { if (!busy && ready && isAiTurn() && state.dice[0] === 0) runAiTurn(gen); else render(); });
    elCanvas.addEventListener("pointerdown", onBoardTap); window.addEventListener("resize", function () { themes.invalidate(); render(); });
    panel.updateScoreboard(matchScore, activeMatchLen, state, session);
    if (!bridge || !bridge.isAvailable()) { setStatus("Мост window.GnuBG не найден."); return; }
    try { setStatus("Инициализация GnuBG..."); await bridge.init(); ready = true; await startNewGame(true); }
    catch (e) { setStatus("Ошибка init: " + e.message); }
  }
  boot();
})();
