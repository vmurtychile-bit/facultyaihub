/* dc-lite: a tiny renderer for facultyaihub.com pages.
   Templates use {{path}} holes, <sc-for list as>, <sc-if value>, and onX="{{fn}}" handlers.
   Each page defines `class Component extends DCLogic { renderVals() {...} }`. */
(function () {
  'use strict';

  function DCLogic(props) {
    this.props = props || {};
    this.state = {};
  }
  DCLogic.prototype.setState = function (patch) {
    if (typeof patch === 'function') patch = patch(this.state, this.props);
    this.state = Object.assign({}, this.state, patch);
    savePrefs(patch);
    if (this.__render) this.__render();
  };

  // Theme and language are shared by every page: the <head> script (build_site.py, PREFS_HEAD) reads them
  // before the first paint into window.FAH_PREFS, and every change is saved here.
  function savePrefs(patch) {
    if (!patch) return;
    var changed = false;
    try {
      if (patch.lang === 'en' || patch.lang === 'es') {
        localStorage.setItem('fah-lang', patch.lang);
        document.documentElement.lang = patch.lang;
        changed = true;
      }
      if (typeof patch.dark === 'boolean') {
        localStorage.setItem('fah-theme', patch.dark ? 'dark' : 'light');
        document.documentElement.setAttribute('data-theme', patch.dark ? 'dark' : 'light');
        changed = true;
      }
    } catch (e) { /* storage blocked: the choice lasts for this page only */ }
    if (changed) window.dispatchEvent(new Event('fah:prefs'));
  }
  DCLogic.prototype.forceUpdate = function () { if (this.__render) this.__render(); };
  window.DCLogic = DCLogic;

  var WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;

  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var parts = path.split('.');
    var v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }

  function interp(str, scope) {
    return str.replace(HOLE, function (_, p) {
      var v = lookup(p, scope);
      return v == null ? '' : String(v);
    });
  }

  var EVENT_MAP = { change: 'input', doubleclick: 'dblclick' };

  function renderNodes(nodes, scope, out) {
    for (var i = 0; i < nodes.length; i++) renderNode(nodes[i], scope, out);
  }

  function renderNode(node, scope, out) {
    if (node.nodeType === 3) {
      out.appendChild(document.createTextNode(interp(node.nodeValue, scope)));
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName.toLowerCase();

    if (tag === 'sc-if') {
      var m = WHOLE.exec(node.getAttribute('value') || '');
      var cond = m ? lookup(m[1], scope) : false;
      if (cond) renderNodes(node.childNodes, scope, out);
      return;
    }
    if (tag === 'sc-for') {
      var lm = WHOLE.exec(node.getAttribute('list') || '');
      var list = lm ? lookup(lm[1], scope) : null;
      var as = node.getAttribute('as') || 'item';
      if (list && list.length) {
        for (var k = 0; k < list.length; k++) {
          var child = Object.create(scope);
          child[as] = list[k];
          child.$index = k;
          renderNodes(node.childNodes, child, out);
        }
      }
      return;
    }

    var isSvg = node.namespaceURI === 'http://www.w3.org/2000/svg';
    var el = isSvg ? document.createElementNS(node.namespaceURI, node.tagName) : document.createElement(tag);
    var deferredValue;
    for (var a = 0; a < node.attributes.length; a++) {
      var attr = node.attributes[a];
      var name = attr.name;
      var raw = attr.value;
      if (name.indexOf('hint-') === 0) continue;
      var whole = WHOLE.exec(raw);
      if (name.length > 2 && name.indexOf('on') === 0) {
        if (!whole) continue;
        var fn = lookup(whole[1], scope);
        if (typeof fn !== 'function') continue;
        var evName = name.slice(2).toLowerCase();
        if (evName === 'change' && tag === 'select') evName = 'change';
        else evName = EVENT_MAP[evName] || evName;
        (function (f) { el.addEventListener(evName, function (e) { f(e); }); })(fn);
        continue;
      }
      var val = whole ? lookup(whole[1], scope) : interp(raw, scope);
      if (name === 'value' && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
        deferredValue = val == null ? '' : String(val);
        continue;
      }
      if (val === false || val == null) {
        if (name.indexOf('aria-') === 0) el.setAttribute(name, 'false');
        continue;
      }
      el.setAttribute(name, val === true ? (name.indexOf('aria-') === 0 ? 'true' : '') : String(val));
    }
    var target = el;
    if (tag === 'template') target = el.content;
    renderNodes(node.childNodes, scope, target);
    if (deferredValue !== undefined) el.value = deferredValue;
    out.appendChild(el);
  }

  function nodePath(root, node) {
    var path = [];
    while (node && node !== root) {
      var p = node.parentNode;
      if (!p) return null;
      path.unshift(Array.prototype.indexOf.call(p.childNodes, node));
      node = p;
    }
    return node === root ? path : null;
  }
  function nodeAt(root, path) {
    var n = root;
    for (var i = 0; i < path.length && n; i++) n = n.childNodes[path[i]];
    return n;
  }

  window.DCLite = {
    mount: function (Component, templateEl, mountEl, props) {
      var tpl = templateEl.content;
      var inst = new Component(props || {});
      var prefs = window.FAH_PREFS;
      if (prefs) {
        if ('lang' in inst.state) inst.state.lang = prefs.lang;
        if ('dark' in inst.state) inst.state.dark = prefs.dark;
      }
      // Scroll boxes marked data-autoscroll="name" data-count="N" keep their position across re-renders
      // and jump to the bottom when N grows (chats, forum threads).
      var scrolls = {};
      inst.__render = function () {
        Array.prototype.forEach.call(mountEl.querySelectorAll('[data-autoscroll]'), function (n) {
          var k = n.getAttribute('data-autoscroll');
          scrolls[k] = { top: n.scrollTop, count: scrolls[k] ? scrolls[k].count : n.getAttribute('data-count') };
        });
        var active = document.activeElement;
        var path = active && mountEl.contains(active) ? nodePath(mountEl, active) : null;
        var sel = null;
        if (path && active.selectionStart != null) {
          try { sel = [active.selectionStart, active.selectionEnd]; } catch (e) { sel = null; }
        }
        var vals = inst.renderVals();
        var frag = document.createDocumentFragment();
        renderNodes(tpl.childNodes, vals, frag);
        // Elements marked data-keep="name" survive re-renders (e.g. a playing <video>): the old node replaces
        // the new copy. Everything happens synchronously, so a playing video doesn't pause.
        var kept = {};
        Array.prototype.forEach.call(mountEl.querySelectorAll('[data-keep]'), function (n) { kept[n.getAttribute('data-keep')] = n; });
        Array.prototype.forEach.call(frag.querySelectorAll('[data-keep]'), function (n) {
          var old = kept[n.getAttribute('data-keep')];
          if (old) n.parentNode.replaceChild(old, n);
        });
        mountEl.replaceChildren(frag);
        Array.prototype.forEach.call(mountEl.querySelectorAll('[data-autoscroll]'), function (n) {
          var k = n.getAttribute('data-autoscroll'), count = n.getAttribute('data-count'), before = scrolls[k];
          if (!before || before.count !== count) n.scrollTop = n.scrollHeight;
          else n.scrollTop = before.top;
          scrolls[k] = { top: n.scrollTop, count: count };
        });
        if (path) {
          var n = nodeAt(mountEl, path);
          if (n && n.focus) {
            n.focus({ preventScroll: true });
            if (sel && n.setSelectionRange) { try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
          }
        }
      };
      inst.__render();
      if (inst.componentDidMount) inst.componentDidMount();
      return inst;
    }
  };
})();
