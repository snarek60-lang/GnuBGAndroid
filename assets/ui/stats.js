(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});

  function blank() {
    return { moves: 0, totalLoss: 0, inaccuracies: 0, mistakes: 0, blunders: 0 };
  }

  var game = blank(), match = blank();

  function classify(loss) {
    var d = Math.max(0, Number(loss) || 0);
    if (d >= 0.08) return { key: "blunder", label: "Blunder", color: "#f87171" };
    if (d >= 0.04) return { key: "mistake", label: "Mistake", color: "#fb923c" };
    if (d >= 0.02) return { key: "inacc", label: "Inaccuracy", color: "#fbbf24" };
    return { key: "best", label: "Best", color: "#4ade80" };
  }

  function applySample(acc, loss) {
    var d = Math.max(0, Math.min(2.0, Number(loss) || 0));
    acc.moves += 1;
    acc.totalLoss += d;
    if (d >= 0.08) acc.blunders += 1;
    else if (d >= 0.04) acc.mistakes += 1;
    else if (d >= 0.02) acc.inaccuracies += 1;
  }

  function recordLoss(loss) {
    applySample(game, loss);
    applySample(match, loss);
    return classify(loss);
  }

  function prOf(acc) {
    if (!acc || acc.moves <= 0) return null;
    return (acc.totalLoss / acc.moves) * 500;
  }

  function fmtSummary(acc, prefix) {
    if (!acc || acc.moves <= 0) return (prefix || "Точность") + ": нет данных";
    var pr = prOf(acc);
    return (prefix || "Точность") + ": PR ~" + pr.toFixed(1)
      + " (" + acc.moves + " х., -" + acc.totalLoss.toFixed(3) + ")\n"
      + "Неточн: " + acc.inaccuracies + " · Ошиб: " + acc.mistakes + " · Бландер: " + acc.blunders;
  }

  function resetGame() { game = blank(); }
  function resetMatch() { game = blank(); match = blank(); }

  UI.stats = {
    classify: classify,
    recordLoss: recordLoss,
    resetGame: resetGame,
    resetMatch: resetMatch,
    getGame: function () { return game; },
    getMatch: function () { return match; },
    getGamePR: function () { return prOf(game); },
    getMatchPR: function () { return prOf(match); },
    summaryGame: function () { return fmtSummary(game, "Партия"); },
    summaryMatch: function () { return fmtSummary(match, "Матч"); }
  };
})();
