/*!
 * CredKit - 工具栏面板：常驻结果区、会话队列、已用标记、打码显示、站点排除、自定义格式化。
 */
'use strict';

(function () {
  var CK = globalThis.CredKit;
  var parse = CK.parse;
  var totp = CK.totp;

  var $ = function (id) { return document.getElementById(id); };
  var list = [], index = 0, usedMap = {}, otpTimer = null, parseTimer = null, reveal = false;
  var DEFAULTS = { autoFill: true, showOverlay: true, autoRefreshOtp: true, blockSensitive: true };

  function current() { return list[index] || null; }

  // ---------- 会话存储 ----------
  function readSession(cb) {
    try {
      chrome.storage.session.get({ 'credkit.queue': null, 'credkit.used': {}, 'credkit.signinPending': null }, cb);
    } catch (e) { cb({}); }
  }

  function saveUsed() {
    try { chrome.storage.session.set({ 'credkit.used': usedMap }); } catch (e) { /* noop */ }
  }

  function saveQueue() {
    try {
      chrome.storage.session.set({ 'credkit.queue': { at: Date.now(), list: list } });
    } catch (e) { /* noop */ }
  }

  function mergePending(p) {
    if (!p || !p.key) return;
    var rec = usedMap[p.key] || {};
    rec.host = rec.host || p.host || '';
    rec.at = rec.at || p.at || Date.now();
    rec.signedIn = true;
    usedMap[p.key] = rec;
    saveUsed();
    try { chrome.storage.session.remove('credkit.signinPending'); } catch (e) { /* noop */ }
  }

  // ---------- 渲染 ----------
  function usedFlag(cred) {
    var rec = cred ? usedMap[parse.key(cred)] : null;
    if (!rec) return '';
    return rec.signedIn ? '✅ ' : '✓ ';
  }

  /** 已用过的排到队尾：未用(0) → 已填入(1) → 已登录(2) */
  function reorderByUsage() {
    var sel = current();
    var weight = function (c) {
      var rec = usedMap[parse.key(c)];
      return rec ? (rec.signedIn ? 2 : 1) : 0;
    };
    list = list.slice().sort(function (a, b) { return weight(a) - weight(b); });
    if (sel) {
      var i = list.indexOf(sel);
      index = i >= 0 ? i : 0;
    } else if (index >= list.length) {
      index = Math.max(0, list.length - 1);
    }
  }

  function renderQueue() {
    var box = $('queue');
    box.textContent = '';
    box.hidden = list.length <= 1;
    if (list.length <= 1) return;
    list.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (i === index ? ' active' : '');
      b.textContent = usedFlag(c) + (c.username || c.url || ('第 ' + (i + 1) + ' 条'));
      b.title = c.username || '';
      b.addEventListener('click', function () {
        index = i;
        reveal = false;
        renderAll();
      });
      box.appendChild(b);
    });
  }

  function renderUsed() {
    var box = $('used');
    var c = current();
    var rec = c ? usedMap[parse.key(c)] : null;
    if (!rec) { box.hidden = true; box.textContent = ''; return; }
    var when = '';
    try {
      when = new Date(rec.at || Date.now()).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { /* noop */ }
    box.hidden = false;
    box.textContent = (rec.signedIn ? '✅ 已登录过' : '✓ 已填入过') +
      (rec.host ? ' · ' + rec.host : '') + (when ? ' · ' + when : '');
  }

  function renderFields() {
    var box = $('fields');
    box.textContent = '';
    var c = current();
    if (!c) return;
    c.fields.forEach(function (f) {
      if (!f.value) return;
      var row = document.createElement('div');
      row.className = 'field';
      var k = document.createElement('span');
      k.className = 'k';
      k.textContent = f.label;
      var v = document.createElement('span');
      v.className = 'v';
      v.textContent = (f.key === 'password' && !reveal) ? f.value.replace(/[\s\S]/g, '•') : f.value;
      row.appendChild(k);
      row.appendChild(v);
      if (f.key === 'password') {
        var eye = document.createElement('button');
        eye.type = 'button';
        eye.className = 'eye';
        eye.textContent = reveal ? '隐藏' : '显示';
        eye.addEventListener('click', function () {
          reveal = !reveal;
          renderFields();
        });
        row.appendChild(eye);
      }
      box.appendChild(row);
    });
  }

  function renderOtp() {
    if (otpTimer) { clearInterval(otpTimer); otpTimer = null; }
    var c = current();
    var box = $('otp');
    if (!c || !c.secret) { box.hidden = true; $('otpCode').textContent = '------'; return; }
    box.hidden = false;
    var paint = function () {
      var r = totp.generate(c.secret, c.totpParams || {});
      $('otpCode').textContent = r.code.replace(/(\d{3})(\d{3})/, '$1 $2');
      $('otpLeft').textContent = r.remaining + 's';
    };
    paint();
    otpTimer = setInterval(paint, 1000);
  }

  function renderOut() {
    var c = current();
    var tpl = $('tpl').value;
    var sep = $('sep').value === '' ? '----' : $('sep').value;
    $('out').textContent = c ? parse.formatCustom(c, { template: tpl, sep: sep }) : '';
    var hint = tpl.trim() ? tpl.trim() : ('分隔符 ' + (sep === '\t' ? 'Tab' : sep === '\n' ? '换行' : sep));
    $('fmtHint').textContent = hint;
    $('fmtHint').title = hint;
  }

  function markPreset() {
    var sep = $('sep').value === '' ? '----' : $('sep').value;
    var activeTpl = !$('tpl').value;
    Array.prototype.forEach.call(document.querySelectorAll('#presets button'), function (b) {
      b.classList.toggle('active', activeTpl && b.getAttribute('data-sep') === sep);
    });
  }

  function renderAll() {
    var has = list.length > 0;
    if (has) reorderByUsage();
    $('empty').hidden = has;
    $('queue').hidden = !has || list.length <= 1;
    $('fields').hidden = !has;
    $('actions').hidden = !has;
    $('fill').disabled = !has;
    $('hint').textContent = has && list.length > 1 ? list.length + ' 条' : '';
    renderQueue();
    renderUsed();
    renderFields();
    renderOtp();
    renderOut();
    markPreset();
  }

  // ---------- 解析 ----------
  function parseNow() {
    var text = $('input').value;
    var got = [];
    try { got = parse.parseAll(text) || []; } catch (e) { got = []; }
    list = got;
    index = 0;
    reveal = false;
    if (got.length) saveQueue(); // 重新粘贴 → 整队覆盖
    renderAll();
  }

  // ---------- 设置、格式、安全 ----------
  function loadSettings() {
    try {
      chrome.storage.local.get({
        'credkit.settings': DEFAULTS,
        'credkit.format': { template: '', sep: '----' },
        'credkit.blocklist': []
      }, function (res) {
        var s = Object.assign({}, DEFAULTS, res['credkit.settings'] || {});
        $('autoFill').checked = !!s.autoFill;
        $('showOverlay').checked = !!s.showOverlay;
        $('autoRefreshOtp').checked = !!s.autoRefreshOtp;
        $('blockSensitive').checked = s.blockSensitive !== false;

        var f = res['credkit.format'] || { template: '', sep: '----' };
        $('tpl').value = f.template || '';
        $('sep').value = f.sep == null ? '----' : f.sep;

        var bl = res['credkit.blocklist'] || [];
        $('blocklist').value = bl.join('\n');

        renderOut();
        markPreset();
      });
    } catch (e) { /* noop */ }
  }

  function saveSettings() {
    try {
      chrome.storage.local.get({ 'credkit.settings': DEFAULTS }, function (res) {
        var s = Object.assign({}, DEFAULTS, res['credkit.settings'] || {});
        s.autoFill = $('autoFill').checked;
        s.showOverlay = $('showOverlay').checked;
        s.autoRefreshOtp = $('autoRefreshOtp').checked;
        chrome.storage.local.set({ 'credkit.settings': s });
      });
    } catch (e) { /* noop */ }
  }

  function saveSecurity() {
    try {
      chrome.storage.local.get({ 'credkit.settings': DEFAULTS }, function (res) {
        var s = Object.assign({}, DEFAULTS, res['credkit.settings'] || {});
        s.blockSensitive = $('blockSensitive').checked;
        var lines = $('blocklist').value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
        chrome.storage.local.set({ 'credkit.settings': s, 'credkit.blocklist': lines });
      });
    } catch (e) { /* noop */ }
  }

  function saveFormat() {
    try {
      chrome.storage.local.set({ 'credkit.format': { template: $('tpl').value, sep: $('sep').value } });
    } catch (e) { /* noop */ }
  }

  // ---------- 动作 ----------
  function refreshUsed() {
    readSession(function (res) {
      usedMap = (res && res['credkit.used']) || {};
      renderAll();
    });
  }

  function wipe() {
    try {
      chrome.storage.session.clear(function () {
        list = [];
        index = 0;
        usedMap = {};
        reveal = false;
        if (otpTimer) { clearInterval(otpTimer); otpTimer = null; }
        renderAll();
        $('wipeHint').textContent = '已清除';
        setTimeout(function () { $('wipeHint').textContent = ''; }, 1600);
      });
    } catch (e) { /* noop */ }
  }

  function fillActiveTab() {
    var cred = current();
    if (!cred) return;
    var btn = $('fill');
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        var tab = tabs && tabs[0];
        if (!tab || tab.id == null) return;
        var nonce = 'n' + Date.now() + Math.random().toString(36).slice(2, 8);
        try {
          chrome.storage.local.set({
            'credkit.fillRequest': { tabId: tab.id, nonce: nonce, at: Date.now(), credential: cred }
          });
        } catch (e) { /* noop */ }
        try {
          chrome.tabs.sendMessage(tab.id, { type: 'CREDKIT_FILL', credential: cred, nonce: nonce }, function () {
            var err = chrome.runtime.lastError;
            btn.textContent = err ? '本页不可填（未启用 / 已排除）' : '已填入';
            setTimeout(function () { btn.textContent = '填入当前标签页'; }, 1600);
            if (!err) setTimeout(refreshUsed, 700);
          });
        } catch (e) {
          btn.textContent = '本页不可填';
        }
      });
    } catch (e) { /* noop */ }
  }

  function copyOut() {
    var text = $('out').textContent;
    if (!text) return;
    var btn = $('copy');
    var done = function () {
      btn.textContent = '已复制';
      setTimeout(function () { btn.textContent = '复制'; }, 1200);
    };
    try {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
    } catch (e) {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* noop */ }
    document.body.removeChild(ta);
  }

  function readClipboard() {
    try {
      navigator.clipboard.readText().then(function (t) {
        $('input').value = t || '';
        parseNow();
      }).catch(function () { $('input').focus(); });
    } catch (e) {
      $('input').focus();
    }
  }

  // ---------- 初始化 ----------
  document.addEventListener('DOMContentLoaded', function () {
    try { $('ver').textContent = 'v' + chrome.runtime.getManifest().version; } catch (e) { /* noop */ }
    loadSettings();
    renderAll();

    readSession(function (res) {
      usedMap = (res && res['credkit.used']) || {};
      var pending = res && res['credkit.signinPending'];
      if (pending && pending.key) mergePending(pending);
      var q = res && res['credkit.queue'];
      if (q && q.list && q.list.length) {
        list = q.list;
        index = 0;
      }
      renderAll();
    });

    $('parse').addEventListener('click', parseNow);
    $('clip').addEventListener('click', readClipboard);
    $('fill').addEventListener('click', fillActiveTab);
    $('copy').addEventListener('click', copyOut);
    $('wipe').addEventListener('click', wipe);

    $('tpl').addEventListener('input', function () { saveFormat(); renderOut(); markPreset(); });
    $('sep').addEventListener('input', function () { saveFormat(); renderOut(); markPreset(); });
    $('blockSensitive').addEventListener('change', saveSecurity);
    $('blocklist').addEventListener('input', saveSecurity);

    Array.prototype.forEach.call(document.querySelectorAll('#presets button'), function (b) {
      b.addEventListener('click', function () {
        $('sep').value = b.getAttribute('data-sep') || '';
        $('tpl').value = '';
        saveFormat();
        renderOut();
        markPreset();
      });
    });

    ['autoFill', 'showOverlay', 'autoRefreshOtp'].forEach(function (id) {
      $(id).addEventListener('change', saveSettings);
    });

    $('input').addEventListener('input', function () {
      if (parseTimer) clearTimeout(parseTimer);
      parseTimer = setTimeout(parseNow, 260);
    });
    $('input').addEventListener('paste', function () {
      if (parseTimer) clearTimeout(parseTimer);
      parseTimer = setTimeout(parseNow, 60);
    });
  });
})();
