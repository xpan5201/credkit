/*!
 * CredKit - content script：粘贴识别、消息填充、跨 frame 广播、验证码刷新。
 * 安全：命中「站点排除」时完全不挂载（不监听粘贴、不注入浮层、不响应填充）。
 */
(function (root) {
  'use strict';

  var CredKit = root.CredKit;
  if (!CredKit || !CredKit.parse) return;

  // 内置敏感站点关键词与判定逻辑见 src/lib/siteguard.js（可单测）
  var settings = { autoFill: true, showOverlay: true, autoRefreshOtp: true, blockSensitive: true };
  var customBlock = [];
  var lastText = '', lastAt = 0, lastNonce = '', myTabId = -1, otpTimer = null;
  var blocked = false, attached = false;

  /** 是否属于排除站点 */
  function isBlockedHost(host) {
    if (!CredKit.siteguard) return false;
    return CredKit.siteguard.isBlockedHost(host, {
      blockSensitive: settings.blockSensitive,
      customList: customBlock
    });
  }

  function rememberCreds(list) {
    try {
      chrome.storage.session.set({
        'credkit.queue': { at: Date.now(), url: location.href, list: list || [] }
      });
    } catch (e) { /* noop */ }
  }

  function markUsed(cred, signedIn) {
    if (!cred) return;
    var k = CredKit.parse.key(cred);
    if (!k) return;
    try {
      chrome.storage.session.get({ 'credkit.used': {} }, function (res) {
        var used = (res && res['credkit.used']) || {};
        var prev = used[k] || {};
        used[k] = {
          host: location.hostname || '',
          at: Date.now(),
          signedIn: !!signedIn || !!prev.signedIn
        };
        chrome.storage.session.set({ 'credkit.used': used });
      });
    } catch (e) { /* noop */ }
  }

  function watchSignIn(cred) {
    markUsed(cred, false);
    var k = CredKit.parse.key(cred);
    var start = location.href;
    var t0 = Date.now();
    var iv = setInterval(function () {
      if (location.href !== start) {
        clearInterval(iv);
        markUsed(cred, true);
      } else if (Date.now() - t0 > 6000) {
        clearInterval(iv);
      }
    }, 400);
    try {
      window.addEventListener('pagehide', function () {
        if (Date.now() - t0 > 8000) return;
        try {
          chrome.storage.session.set({
            'credkit.signinPending': { key: k, host: location.hostname || '', at: Date.now() }
          });
        } catch (e) { /* 卸载期间写入不保证成功 */ }
      }, { once: true });
    } catch (e) { /* noop */ }
  }

  function watchOtp(cred, value) {
    if (!cred || !cred.secret || !CredKit.totp) return;
    if (otpTimer) clearInterval(otpTimer);
    var last = value;
    otpTimer = setInterval(function () {
      try {
        var single = CredKit.fill.findOtpField(null);
        var group = single ? null : CredKit.fill.findDigitGroup();
        var target = single || (group && group[0]);
        if (!target) { clearInterval(otpTimer); otpTimer = null; return; }
        var next = CredKit.totp.generate(cred.secret, cred.totpParams || {}).code;
        if (next === last) return;
        if (group) {
          for (var i = 0; i < Math.min(group.length, next.length); i++) CredKit.fill.setValue(group[i], next[i]);
        } else if (target.value === last || target.value === '') {
          CredKit.fill.setValue(target, next);
        }
        last = next;
      } catch (e) { /* noop */ }
    }, 2000);
  }

  function handleText(text) {
    if (blocked || isBlockedHost(location.hostname)) return null;
    if (!text || text.length > 20000) return null;
    var list = [];
    try { list = CredKit.parse.parseAll(text) || []; } catch (e) { list = []; }
    list = list.filter(function (c) { return c && c.confidence >= 0.5; });
    if (!list.length) return null;

    var first = list[0];
    var report = null;
    if (settings.autoFill && CredKit.fill.worthFilling(first)) {
      try { report = CredKit.fill.fill(first); } catch (e) { report = null; }
    }
    if (settings.showOverlay && CredKit.overlay) CredKit.overlay.show(list, report);
    rememberCreds(list);
    watchSignIn(first);
    if (report && report.otpValue && settings.autoRefreshOtp) watchOtp(first, report.otpValue);
    return first;
  }

  function doFill(cred, nonce, sendResponse) {
    if (blocked || isBlockedHost(location.hostname)) {
      if (sendResponse) sendResponse({ ok: false, blocked: true });
      return;
    }
    if (nonce) {
      if (nonce === lastNonce) { if (sendResponse) sendResponse({ ok: true, skipped: true }); return; }
      lastNonce = nonce;
    }
    var report = null;
    try { report = CredKit.fill.fill(cred); } catch (e) { report = null; }
    if (CredKit.overlay) CredKit.overlay.show([cred], report);
    rememberCreds([cred]);
    watchSignIn(cred);
    if (report && report.otpValue && settings.autoRefreshOtp) watchOtp(cred, report.otpValue);
    if (sendResponse) sendResponse(report || { ok: false });
  }

  // ---------- 挂载 ----------
  function attach() {
    if (attached) return;
    attached = true;

    try {
      chrome.runtime.sendMessage({ type: 'CREDKIT_WHOAMI' }, function (res) {
        if (res && typeof res.tabId === 'number') myTabId = res.tabId;
      });
    } catch (e) { /* noop */ }

    document.addEventListener('paste', function (ev) {
      var dt = ev.clipboardData;
      if (!dt) return;
      var text = '';
      try { text = dt.getData('text/plain'); } catch (e) { return; }
      if (!text) return;
      var now = Date.now();
      if (text === lastText && now - lastAt < 800) return;
      lastText = text;
      lastAt = now;
      handleText(text);
    }, true);

    if (CredKit.overlay) {
      CredKit.overlay.onSubmit = function (text) {
        if (!text) return;
        var list = [];
        try { list = CredKit.parse.parseAll(text) || []; } catch (e) { list = []; }
        if (!list.length) { CredKit.overlay.show(null, null); return; }
        var first = list[0];
        var report = null;
        try { report = CredKit.fill.fill(first); } catch (e) { report = null; }
        CredKit.overlay.show(list, report);
        rememberCreds(list);
        watchSignIn(first);
        if (report && report.otpValue && settings.autoRefreshOtp) watchOtp(first, report.otpValue);
      };
    }

    try {
      chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
        if (!msg) return undefined;
        if (msg.type === 'CREDKIT_FILL' && msg.credential) {
          doFill(msg.credential, msg.nonce, sendResponse);
          return true;
        }
        if (msg.type === 'CREDKIT_OPEN_INPUT') {
          if (blocked) { if (sendResponse) sendResponse({ ok: false, blocked: true }); return true; }
          if (CredKit.overlay) CredKit.overlay.openInput();
          if (sendResponse) sendResponse({ ok: true });
          return true;
        }
        return undefined;
      });
    } catch (e) { /* noop */ }

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        if (changes['credkit.settings'] && changes['credkit.settings'].newValue) {
          settings = Object.assign(settings, changes['credkit.settings'].newValue);
        }
        if (changes['credkit.blocklist'] && changes['credkit.blocklist'].newValue) {
          customBlock = changes['credkit.blocklist'].newValue || [];
        }
        if (changes['credkit.format'] && changes['credkit.format'].newValue && CredKit.overlay) {
          CredKit.overlay.format = changes['credkit.format'].newValue;
        }
        var ch = changes['credkit.fillRequest'];
        if (!ch || !ch.newValue) return;
        var req = ch.newValue;
        if (!req.nonce || !req.credential) return;
        if (myTabId >= 0 && req.tabId != null && req.tabId !== myTabId) return;
        doFill(req.credential, req.nonce, null);
      });
    } catch (e) { /* noop */ }
  }

  function boot() {
    try {
      chrome.storage.local.get({
        'credkit.settings': settings,
        'credkit.format': { template: '', sep: '----' },
        'credkit.blocklist': []
      }, function (res) {
        if (res) {
          if (res['credkit.settings']) settings = Object.assign(settings, res['credkit.settings']);
          if (res['credkit.format'] && CredKit.overlay) CredKit.overlay.format = res['credkit.format'];
          if (Array.isArray(res['credkit.blocklist'])) customBlock = res['credkit.blocklist'];
        }
        blocked = isBlockedHost(location.hostname);
        if (blocked) return; // 排除站点：零挂载
        attach();
      });
    } catch (e) {
      attach();
    }
  }

  boot();
})(typeof globalThis !== 'undefined' ? globalThis : this);
