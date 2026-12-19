(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});

  function expandDice(dice) {
    if (!dice || dice[0] < 1 || dice[1] < 1) return [];
    return dice[0] === dice[1] ? [dice[0], dice[0], dice[0], dice[0]] : [dice[0], dice[1]];
  }
  function boardKey(a, o) { return a.join(",") + "|" + o.join(","); }

  function applySub(active, opp, from, to) {
    var a = active.slice(), o = opp.slice(), hit = false;
    a[from] -= 1;
    if (to >= 0) {
      var oppPt = 23 - to;
      if (o[oppPt] === 1) { o[oppPt] = 0; o[24] += 1; hit = true; }
      a[to] += 1;
    }
    return { active: a, opp: o, hit: hit };
  }

  function isSubLegalRaw(active, opp, from, die) {
    if (from < 0 || from > 24 || active[from] <= 0) return false;
    if (active[24] > 0 && from !== 24) return false;
    var dest = from - die;
    if (dest >= 0) return opp[23 - dest] < 2;
    var high = -1;
    for (var i = 24; i >= 0; i--) { if (active[i] > 0) { high = i; break; } }
    return high >= 0 && high <= 5 && (dest === -1 || from === high);
  }

  function moveTargetKey(active, opp, move8, maxSub) {
    var a = active.slice(), o = opp.slice();
    for (var k = 0; k < maxSub * 2 && k < 8; k += 2) {
      if (move8[k] < 0) break;
      var nx = applySub(a, o, move8[k], move8[k + 1] < 0 ? -1 : move8[k + 1]);
      a = nx.active; o = nx.opp;
    }
    return boardKey(a, o);
  }

  function searchSteps(active, opp, remDice, depth, targetSet, collect) {
    if (depth === 0) return targetSet.has(boardKey(active, opp)) ? (collect ? [] : true) : (collect ? [] : false);
    var out = collect ? [] : false, seenStep = {}, seenDie = {};
    for (var d = 0; d < remDice.length; d++) {
      var die = remDice[d];
      if (seenDie[die]) continue;
      seenDie[die] = true;
      var nextDice = remDice.slice(); nextDice.splice(d, 1);
      var hi = active[24] > 0 ? 24 : 23, lo = active[24] > 0 ? 24 : 0;
      for (var f = hi; f >= lo; f--) {
        if (!isSubLegalRaw(active, opp, f, die)) continue;
        var t = f - die < 0 ? -1 : f - die, sig = f + ">" + t;
        if (collect && seenStep[sig]) continue;
        var nx = applySub(active, opp, f, t);
        if (searchSteps(nx.active, nx.opp, nextDice, depth - 1, targetSet, false)) {
          if (!collect) return true;
          seenStep[sig] = true;
          out.push({ from: f, to: t, die: die, hit: nx.hit });
        }
      }
    }
    return out;
  }

  // Find ALL reachable destinations for one checker (1..4 dice chains) backed by targetSet
  function searchChains(a, o, rem, remDepth, targetSet, curPt, path, bestMap) {
    if (remDepth <= 0 || curPt < 0) return;
    var seenDie = {};
    for (var d = 0; d < rem.length; d++) {
      var die = rem[d];
      if (seenDie[die]) continue;
      seenDie[die] = true;
      if (!isSubLegalRaw(a, o, curPt, die)) continue;
      var t = curPt - die < 0 ? -1 : curPt - die;
      var nextDice = rem.slice(); nextDice.splice(d, 1);
      var nx = applySub(a, o, curPt, t);
      if (!searchSteps(nx.active, nx.opp, nextDice, remDepth - 1, targetSet, false)) continue;
      var nextPath = path.concat([{ from: curPt, to: t, die: die, hit: nx.hit }]);
      var hits = 0;
      for (var hi = 0; hi < nextPath.length; hi++) if (nextPath[hi].hit) hits++;
      var prev = bestMap[t];
      if (!prev || nextPath.length < prev.steps.length || (nextPath.length === prev.steps.length && hits < prev.hits)) {
        bestMap[t] = { to: t, steps: nextPath, hits: hits };
      }
      if (t >= 0 && remDepth > 1) searchChains(nx.active, nx.opp, nextDice, remDepth - 1, targetSet, t, nextPath, bestMap);
    }
  }

  function formatMove(move8) {
    if (!move8 || move8[0] < 0) return "pass";
    var parts = [];
    for (var i = 0; i < 8 && move8[i] >= 0; i += 2) {
      var f = move8[i] === 24 ? "bar" : String(move8[i] + 1);
      var t = move8[i + 1] < 0 ? "off" : String(move8[i + 1] + 1);
      parts.push(f + "/" + t);
    }
    return parts.join(" ");
  }

  function createSession(state, legal) {
    var maxSub = (legal && legal.max_submoves) ? legal.max_submoves : 0;
    var targetSet = new Set();
    if (legal && Array.isArray(legal.moves) && maxSub > 0) {
      for (var i = 0; i < legal.moves.length; i++)
        targetSet.add(moveTargetKey(state.board_on_roll, state.board_opponent, legal.moves[i], maxSub));
    }
    var chainCache = {};
    var s = {
      turn: state.turn, baseActive: state.board_on_roll.slice(), baseOpp: state.board_opponent.slice(),
      baseOff: state.borne_off.slice(), dice: state.dice.slice(), maxSub: maxSub, steps: [], selected: null,
      active: state.board_on_roll.slice(), opp: state.board_opponent.slice(), off: state.borne_off.slice(),
      remDice: expandDice(state.dice), nextSteps: []
    };

    function rebuild() {
      var a = s.baseActive.slice(), o = s.baseOpp.slice(), off = s.baseOff.slice(), rem = expandDice(s.dice);
      for (var i = 0; i < s.steps.length; i++) {
        var st = s.steps[i], nx = applySub(a, o, st.from, st.to);
        a = nx.active; o = nx.opp;
        if (st.to < 0) off[s.turn] += 1;
        var idx = rem.indexOf(st.die);
        if (idx >= 0) rem.splice(idx, 1);
      }
      s.active = a; s.opp = o; s.off = off; s.remDice = rem; chainCache = {};
      s.nextSteps = (maxSub > s.steps.length && targetSet.size > 0)
        ? searchSteps(a, o, rem, maxSub - s.steps.length, targetSet, true) : [];
    }

    function getChainMap(fromPt) {
      if (!chainCache[fromPt]) {
        var map = {}, remDepth = maxSub - s.steps.length;
        if (remDepth > 0 && targetSet.size > 0) searchChains(s.active, s.opp, s.remDice, remDepth, targetSet, fromPt, [], map);
        chainCache[fromPt] = map;
      }
      return chainCache[fromPt];
    }

    s.getTargetsInfoFrom = function (fromPt) {
      var map = getChainMap(fromPt), list = [];
      for (var k in map) if (Object.prototype.hasOwnProperty.call(map, k)) list.push(map[k]);
      return list;
    };
    s.getTargetsFrom = function (fromPt) {
      var info = s.getTargetsInfoFrom(fromPt), list = [];
      for (var i = 0; i < info.length; i++) list.push(info[i].to);
      return list;
    };
    s.getChainTo = function (fromPt, toPt) { var e = getChainMap(fromPt)[toPt]; return e ? e.steps : null; };
    s.getSources = function () {
      var seen = {}, res = [];
      for (var i = 0; i < s.nextSteps.length; i++) {
        var f = s.nextSteps[i].from;
        if (!seen[f]) { seen[f] = true; res.push(f); }
      }
      return res;
    };
    s.pushStep = function (fromPt, toPt) {
      for (var i = 0; i < s.nextSteps.length; i++) {
        var st = s.nextSteps[i];
        if (st.from === fromPt && st.to === toPt) { s.steps.push(st); s.selected = null; rebuild(); return st; }
      }
      return null;
    };
    s.undo = function () { if (s.steps.length === 0) return false; s.steps.pop(); s.selected = null; rebuild(); return true; };
    s.isComplete = function () { return s.steps.length >= s.maxSub; };
    s.toMoves8 = function () {
      var out = [-1, -1, -1, -1, -1, -1, -1, -1];
      for (var i = 0; i < s.steps.length && i < 4; i++) { out[i * 2] = s.steps[i].from; out[i * 2 + 1] = s.steps[i].to; }
      return out;
    };
    rebuild(); return s;
  }
  UI.turn = { createSession: createSession, formatMove: formatMove };
})();
