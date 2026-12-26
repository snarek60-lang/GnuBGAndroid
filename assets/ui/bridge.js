(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var pending = new Map();
  var seq = 1;
  var DEFAULT_TIMEOUT_MS = 15000;

  function getNative() {
    return window.GnuBG || window.GnuBridge || null;
  }

  window.__gnubgCallback = function (id, rawJson) {
    var entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    clearTimeout(entry.timer);
    var parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch (e) {
      entry.reject(new Error("Invalid JSON from native: " + String(rawJson).slice(0, 120)));
      return;
    }
    if (parsed && parsed.error) {
      entry.reject(new Error(String(parsed.error)));
      return;
    }
    entry.resolve(parsed);
  };

  function invoke(name, argsFn, timeoutMs) {
    var native = getNative();
    if (!native || typeof native[name] !== "function") {
      return Promise.reject(new Error("Native bridge method missing: " + name));
    }
    var id = seq++;
    var ms = timeoutMs || DEFAULT_TIMEOUT_MS;
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error("Bridge timeout: " + name));
        }
      }, ms);
      pending.set(id, { resolve: resolve, reject: reject, timer: timer });
      try {
        argsFn(native, id);
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  UI.bridge = {
    isAvailable: function () {
      return !!getNative();
    },
    init: function () {
      return invoke("init", function (n, id) { n.init(id); }, 25000);
    },
    newGame: function (matchLen, useCube, jacoby, crawford) {
      return invoke("newGame", function (n, id) {
        n.newGame(id, matchLen || 0, useCube ? 1 : 0, jacoby ? 1 : 0, crawford ? 1 : 0);
      });
    },
    rollDice: function (d1, d2) {
      return invoke("rollDice", function (n, id) {
        n.rollDice(id, d1 || 0, d2 || 0);
      });
    },
    getLegalMoves: function () {
      return invoke("getLegalMoves", function (n, id) { n.getLegalMoves(id); });
    },
    makeMove: function (moves8) {
      var payload = JSON.stringify(moves8);
      return invoke("makeMove", function (n, id) { n.makeMove(id, payload); });
    },
    evaluatePosition: function (nPlies) {
      var p = nPlies || 0;
      return invoke("evaluatePosition", function (n, id) {
        n.evaluatePosition(id, p);
      }, p >= 4 ? 60000 : (p >= 3 ? 40000 : 25000));
    },
    bestMove: function (nPlies) {
      var p = nPlies || 0;
      return invoke("bestMove", function (n, id) {
        n.bestMove(id, p);
      }, p >= 4 ? 120000 : (p >= 3 ? 60000 : 30000));
    },
    bestMoveTurbo: function (topK, numTrials, timeBudgetMs, posId, d1, d2) {
      var k = topK || 5;
      var tr = (numTrials === undefined || numTrials === null) ? -2 : numTrials;
      var budget = (timeBudgetMs === undefined || timeBudgetMs === null) ? 3000 : timeBudgetMs;
      var pid = posId || "";
      var a = d1 || 0, b = d2 || 0;
      return invoke("bestMoveTurbo", function (n, id) {
        n.bestMoveTurbo(id, pid, a, b, k, tr, budget);
      }, Math.max(25000, budget + 10000));
    },
    getState: function () {
      return invoke("getState", function (n, id) { n.getState(id); });
    }
  };
})();
