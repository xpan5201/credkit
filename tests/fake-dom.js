'use strict';

/**
 * 最小 DOM 桩：只实现 fill.js 用到的那些 API。
 * 目的：在 Node 里验证「找字段 → 赋值 → 派发事件」的逻辑路径。
 * 不代表浏览器渲染结果（布局、CSS、框架行为仍需真实浏览器验证）。
 */

function parseAttrSelector(part) {
  var m = part.match(/^\[([\w-]+)(?:([*^$|~]?=)["']?([^"'\]]*)["']?)?(?:\s+i)?\]$/);
  if (!m) return null;
  var ci = /\si\]$/.test(part);
  return { name: m[1], op: m[2] || '', value: m[3] == null ? '' : m[3], ci: ci };
}

function matches(el, selector) {
  var m = selector.match(/^([a-zA-Z0-9*]+)?((?:\[[^\]]+\])*)$/);
  if (!m) return false;
  var tag = m[1];
  var attrsPart = m[2] || '';
  if (tag && tag !== '*' && tag.toLowerCase() !== String(el.tagName).toLowerCase()) return false;
  var re = /\[[^\]]+\]/g;
  var parts = attrsPart.match(re) || [];
  for (var i = 0; i < parts.length; i++) {
    var a = parseAttrSelector(parts[i]);
    if (!a) return false;
    var actual = el.getAttribute(a.name);
    if (actual == null) return false;
    actual = String(actual);
    var want = a.value;
    if (a.ci) { actual = actual.toLowerCase(); want = want.toLowerCase(); }
    if (!a.op) continue;
    if (a.op === '=' && actual !== want) return false;
    if (a.op === '*=' && actual.indexOf(want) < 0) return false;
  }
  return true;
}

function createInput(def) {
  var el = {
    tagName: (def.tag || 'input').toUpperCase(),
    type: def.type || '',
    name: def.name || '',
    id: def.id || '',
    disabled: !!def.disabled,
    readOnly: !!def.readOnly,
    isConnected: true,
    parentElement: null,
    form: null,
    shadowRoot: null,
    _attrs: Object.assign({}, def.attrs || {}),
    _value: def.value == null ? '' : def.value,
    events: [],
    rect: def.hidden ? { width: 0, height: 0 } : { width: 120, height: 24 },
    getAttribute: function (n) {
      if (n === 'type') return el.type || null;
      if (n === 'name') return el.name || null;
      if (n === 'id') return el.id || null;
      return Object.prototype.hasOwnProperty.call(el._attrs, n) ? el._attrs[n] : null;
    },
    addEventListener: function (t, fn) { el._listeners = el._listeners || {}; (el._listeners[t] = el._listeners[t] || []).push(fn); },
    dispatchEvent: function (ev) {
      el.events.push(ev.type);
      var list = (el._listeners && el._listeners[ev.type]) || [];
      list.forEach(function (fn) { fn(ev); });
      return true;
    },
    focus: function () { el.focused = true; },
    getBoundingClientRect: function () { return { width: el.rect.width, height: el.rect.height, top: 0, left: 0 }; },
    querySelectorAll: function (sel) { return el.isConnected ? allElements.filter(function (x) { return matches(x, sel); }) : []; }
  };
  return el;
}

var allElements = [];

function makeForm() {
  var form = {
    _inputs: [],
    querySelectorAll: function (sel) {
      return form._inputs.filter(function (x) { return matches(x, sel); });
    }
  };
  return form;
}

/** @param {Array} defs [{tag,type,name,id,attrs,value,hidden,disabled,readOnly,group,parent}] */
function install(defs) {
  allElements = defs.map(createInput);
  var form = makeForm();

  defs.forEach(function (d, i) {
    var el = allElements[i];
    if (!el) return;
    if (d.group === 'form') { el.form = form; form._inputs.push(el); }
    if (d.parent != null && allElements[d.parent]) el.parentElement = allElements[d.parent];
  });

  globalThis.HTMLInputElement = HInput;
  globalThis.HTMLTextAreaElement = HTextarea;
  globalThis.Event = FakeEvent;
  globalThis.KeyboardEvent = FakeEvent;
  globalThis.getComputedStyle = function () { return { visibility: 'visible', display: 'block', opacity: '1' }; };

  globalThis.document = {
    documentElement: allElements[0] || null,
    body: allElements[0] || null,
    querySelectorAll: function (sel) { return allElements.filter(function (x) { return matches(x, sel); }); },
    querySelector: function (sel) { return globalThis.document.querySelectorAll(sel)[0] || null; },
    createElement: function (tag) { return createInput({ tag: tag }); }
  };

  return { inputs: allElements, form: form };
}

function FakeEvent(type, opts) {
  this.type = type;
  this.bubbles = !!(opts && opts.bubbles);
  this.defaultPrevented = false;
}

function HInput() {}
Object.defineProperty(HInput.prototype, 'value', {
  get: function () { return this._value; },
  set: function (v) { this._viaProtoSetter = true; this._value = v; }
});

function HTextarea() {}
Object.defineProperty(HTextarea.prototype, 'value', {
  get: function () { return this._value; },
  set: function (v) { this._viaProtoSetter = true; this._value = v; }
});

module.exports = { install: install, matches: matches };
