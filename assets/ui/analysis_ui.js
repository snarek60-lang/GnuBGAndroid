(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var $ = function (id) { return document.getElementById(id); };

  function pct(v) { return Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100) + "%"; }
  function fmtEq(v) { var n = Number(v) || 0; return (n >= 0 ? "+" : "") + n.toFixed(3); }

  function updateScoreboard(matchScore, activeMatchLen, state, session) {
    $("score-text").textContent = "Ч: " + matchScore[1] + " — Б: " + matchScore[0];
    $("score-goal").textContent = activeMatchLen > 0 ? ("до " + activeMatchLen) : "Партия";
    if (!state) return;
    var off = session ? session.off : state.borne_off;
    $("off-w").textContent = (off[0] || 0) + "/15";
    $("off-b").textContent = (off[1] || 0) + "/15";
    var pw = state.pips ? state.pips[0] : 167, pb = state.pips ? state.pips[1] : 167, diff = pw - pb;
    $("pip-text").textContent = "Pip: Б " + pw + " · Ч " + pb;
    var elD = $("pip-delta");
    elD.textContent = (diff > 0 ? "+" : "") + diff;
    elD.className = diff > 0 ? "ahead" : (diff < 0 ? "behind" : "");
  }

  function updateEval(ev) {
    if (!ev) return;
    var eq = ev.mean_eq !== undefined ? ev.mean_eq : (ev.cubeful_equity !== undefined ? ev.cubeful_equity : (ev.equity !== undefined ? ev.equity : ev.cubeless_equity));
    var win = Number(ev.wins !== undefined ? ev.wins : ev.win) || 0, winW = ev.turn === 0 ? win : (1 - win);
    $("eval-fill").style.height = Math.max(2, Math.min(98, winW * 100)).toFixed(1) + "%";
    var tag = ev.mode === "exact" ? (" · " + (ev.depth || 2) + "p") : (ev.trials_done ? (" · " + ev.trials_done + "T") : "");
    $("eval-eq").textContent = "Eq(" + (ev.turn === 0 ? "Б" : "Ч") + "): " + fmtEq(eq) + tag;
    var g = ev.gammons !== undefined ? ev.gammons : ev.win_gammon;
    var bg = ev.backgammons !== undefined ? ev.backgammons : ev.win_bg;
    $("eval-probs").textContent = "Поб: " + pct(win) + " | Марс: " + pct(g) + " | Кокс: " + pct(bg);
  }

  function renderHintPanel(res, onSelect) {
    var panel = $("hint-panel"), listEl = $("hint-list");
    var list = (res && Array.isArray(res.candidates)) ? res.candidates.slice(0, 5) : [];
    if (!list.length) return null;
    var bestEq = Number(list[0].mean_eq) || 0;
    listEl.innerHTML = "";
    list.forEach(function (c, idx) {
      var cEq = Number(c.mean_eq) || 0, diff = cEq - bestEq, cls = UI.stats.classify(bestEq - cEq);
      var row = document.createElement("div");
      row.className = "hint-item" + (idx === 0 ? " active" : "");
      var mv = document.createElement("span"); mv.className = "hint-mv";
      mv.textContent = (idx + 1) + ". " + UI.turn.formatMove(c.move) + " (" + (idx === 0 ? "0.000" : diff.toFixed(3)) + ")";
      var tag = document.createElement("span"); tag.className = "hint-tag " + cls.key; tag.textContent = cls.label;
      row.appendChild(mv); row.appendChild(tag);
      row.addEventListener("click", function () {
        var rows = listEl.querySelectorAll(".hint-item");
        for (var i = 0; i < rows.length; i++) rows[i].classList.remove("active");
        row.classList.add("active");
        if (onSelect) onSelect(c.move, cls.color);
      });
      listEl.appendChild(row);
    });
    panel.classList.remove("hidden");
    return { move: list[0].move, color: UI.stats.classify(0).color };
  }

  function hideHintPanel() {
    $("hint-panel").classList.add("hidden");
    $("hint-list").innerHTML = "";
  }

  async function gradeHumanMove(bridge, lastAnalysis, moves8) {
    if (!moves8 || moves8[0] < 0) return null;
    var sig = UI.turn.formatMove(moves8);
    if (lastAnalysis && lastAnalysis.candidates && lastAnalysis.candidates.length) {
      var bestEq = Number(lastAnalysis.candidates[0].mean_eq) || 0;
      for (var i = 0; i < lastAnalysis.candidates.length; i++) {
        if (UI.turn.formatMove(lastAnalysis.candidates[i].move) === sig)
          return { loss: Math.max(0, bestEq - (Number(lastAnalysis.candidates[i].mean_eq) || 0)) };
      }
    }
    try {
      var b0 = await bridge.bestMove(0);
      return b0 ? { bestEq: Number(b0.equity) || 0, bestMove: b0.move, played: moves8 } : null;
    } catch (_) { return null; }
  }

  UI.panel = {
    updateScoreboard: updateScoreboard,
    updateEval: updateEval,
    renderHintPanel: renderHintPanel,
    hideHintPanel: hideHintPanel,
    gradeHumanMove: gradeHumanMove
  };
})();
