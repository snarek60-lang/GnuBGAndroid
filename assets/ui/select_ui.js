(function () {
  "use strict";
  var UI = (window.GnuUI = window.GnuUI || {});
  var items = [], pop = null, activeBtn = null;

  function closeMenu() {
    if (pop) { pop.remove(); pop = null; }
    if (activeBtn) { activeBtn.classList.remove("open"); activeBtn = null; }
  }

  function syncItem(it) {
    var opt = it.sel.options[it.sel.selectedIndex];
    it.lbl.textContent = opt ? opt.text : "";
    it.btn.disabled = !!it.sel.disabled;
  }

  function openMenu(it) {
    if (activeBtn === it.btn) { closeMenu(); return; }
    closeMenu();
    var rect = it.btn.getBoundingClientRect();
    var menu = document.createElement("div");
    menu.className = "sel-pop";
    menu.setAttribute("role", "listbox");

    for (var i = 0; i < it.sel.options.length; i++) {
      (function (idx) {
        var opt = it.sel.options[idx];
        var row = document.createElement("button");
        row.type = "button";
        row.className = "sel-opt" + (idx === it.sel.selectedIndex ? " active" : "");
        row.textContent = opt.text;
        row.addEventListener("click", function (ev) {
          ev.stopPropagation();
          if (it.sel.selectedIndex !== idx) {
            it.sel.selectedIndex = idx;
            it.sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
          syncItem(it);
          closeMenu();
        });
        menu.appendChild(row);
      })(i);
    }

    document.body.appendChild(menu);
    var mw = Math.max(rect.width, 148), mh = menu.offsetHeight || 160;
    var left = Math.min(Math.max(6, rect.left), window.innerWidth - mw - 6);
    var top = (rect.bottom + mh + 8 <= window.innerHeight) ? (rect.bottom + 4) : Math.max(6, rect.top - mh - 4);
    menu.style.minWidth = mw + "px";
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    pop = menu; activeBtn = it.btn; it.btn.classList.add("open");
  }

  function enhance(sel) {
    if (!sel || sel.dataset.customSel) return;
    sel.dataset.customSel = "1";
    sel.classList.add("sel-native");
    var wrap = document.createElement("div");
    wrap.className = "sel-wrap" + (sel.id === "sel-theme" ? " sel-theme-wrap" : "");
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "sel-btn";
    btn.setAttribute("aria-label", sel.getAttribute("aria-label") || "");
    var lbl = document.createElement("span"); lbl.className = "sel-lbl";
    var chev = document.createElement("span"); chev.className = "sel-chev"; chev.textContent = "▾";
    btn.appendChild(lbl); btn.appendChild(chev);
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel); wrap.appendChild(btn);

    var it = { sel: sel, btn: btn, lbl: lbl };
    items.push(it); syncItem(it);
    btn.addEventListener("click", function (ev) { ev.stopPropagation(); openMenu(it); });
    sel.addEventListener("change", function () { syncItem(it); });
  }

  function enhanceAll() {
    var list = document.querySelectorAll("select");
    for (var i = 0; i < list.length; i++) enhance(list[i]);
    document.addEventListener("pointerdown", function (ev) {
      if (pop && !pop.contains(ev.target) && (!activeBtn || !activeBtn.contains(ev.target))) closeMenu();
    });
    window.addEventListener("resize", closeMenu);
  }

  function syncAll() { for (var i = 0; i < items.length; i++) syncItem(items[i]); }

  UI.select = { enhanceAll: enhanceAll, syncAll: syncAll, close: closeMenu };
})();
