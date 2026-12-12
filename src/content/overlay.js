/*!
 * CredKit - 页面右上角结果浮层（白色主题）。支持多条目队列与验证码倒计时。
 */
(function (root) {
  'use strict';

  var card = null, hideTimer = null, tickTimer = null, hovered = false;
  var state = { list: [], index: 0, report: null, reveal: false, mode: 'result' };
  var usedKeys = {};

  function keyOf(cred) {
    try {
      return (root.CredKit.parse && root.CredKit.parse.key) ? root.CredKit.parse.key(cred) : '';
    } catch (e) { return ''; }
  }

  /** 用过的条目排到队尾 */
  function reorderByUsage() {
    var sel = current();
    state.list = state.list.slice().sort(function (a, b) {
      return (usedKeys[keyOf(a)] ? 1 : 0) - (usedKeys[keyOf(b)] ? 1 : 0);
    });
    if (sel) {
      var i = state.list.indexOf(sel);
      if (i >= 0) state.index = i;
    }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function b32group(secret) {
    var b = root.CredKit && root.CredKit.base32;
    return b ? b.group(secret) : secret;
  }

  function totpNow(cred) {
    if (!cred || !cred.secret || !root.CredKit.totp) return null;
    try { return root.CredKit.totp.generate(cred.secret, cred.totpParams || {}); } catch (e) { return null; }
  }

  function mask(v) {
    return state.reveal ? v : v.replace(/[\s\S]/g, '•');
  }

  function current() {
    return state.list[state.index] || null;
  }

  function setIndex(i) {
    if (!state.list.length) return;
    state.index = (i + state.list.length) % state.list.length;
    state.reveal = false;
    state.report = null;
    render();
  }

  function renderNav() {
    if (!card) return;
    var count = card.querySelector('.credkit-count');
    var nav = card.querySelector('.credkit-nav');
    if (!count || !nav) return;
    var multi = state.mode === 'result' && state.list.length > 1;
    count.textContent = multi ? (state.index + 1) + ' / ' + state.list.length : '';
    nav.textContent = '';
    nav.hidden = !multi;
    if (!multi) return;
    var cred = current();
    var prev = el('button', 'credkit-mini', '‹');
    prev.type = 'button';
    prev.title = '上一条';
    prev.addEventListener('click', function () { setIndex(state.index - 1); });
    var next = el('button', 'credkit-mini', '›');
    next.type = 'button';
    next.title = '下一条';
    next.addEventListener('click', function () { setIndex(state.index + 1); });
    nav.appendChild(prev);
    nav.appendChild(el('span', 'credkit-who', (cred && (cred.username || cred.url)) || ('第 ' + (state.index + 1) + ' 条')));
    nav.appendChild(next);
  }

  function renderInput(body) {
    body.appendChild(el('div', 'credkit-tip', '把「账号 / 密码 / 2FA 密钥」粘贴到下面，自动识别并填充。支持多组，空行分隔。'));
    var ta = el('textarea', 'credkit-input');
    ta.placeholder = '账号: xxx\n密码: xxx\n2FA密钥: JBSWY3DPEHPK3PXP';
    ta.rows = 4;
    var row = el('div', 'credkit-row');
    var go = el('button', 'credkit-btn credkit-primary', '识别并填入');
    go.type = 'button';
    go.addEventListener('click', function () {
      if (root.CredKit.overlay.onSubmit) root.CredKit.overlay.onSubmit(ta.value);
    });
    row.appendChild(go);
    body.appendChild(ta);
    body.appendChild(row);
    setTimeout(function () { try { ta.focus(); } catch (e) { /* noop */ } }, 30);
  }

  function renderResult(body, cred) {
    if (!cred) {
      body.appendChild(el('div', 'credkit-tip', '没识别出凭据。'));
      return;
    }

    cred.fields.forEach(function (f) {
      if (!f.value) return;
      var row = el('div', 'credkit-row');
      row.appendChild(el('span', 'credkit-key', f.label));
      if (f.key === 'password') {
        row.appendChild(el('span', 'credkit-val', mask(f.value)));
        var eye = el('button', 'credkit-mini', state.reveal ? '隐藏' : '显示');
        eye.type = 'button';
        eye.addEventListener('click', function () { state.reveal = !state.reveal; render(); });
        row.appendChild(eye);
      } else {
        row.appendChild(el('span', 'credkit-val', f.value));
      }
      body.appendChild(row);
    });

    var t = totpNow(cred);
    if (t) {
      var otpRow = el('div', 'credkit-row credkit-otp');
      var codeEl = el('span', 'credkit-code', t.code.replace(/(\d{3})(\d{3})/, '$1 $2'));
      var leftEl = el('span', 'credkit-left', t.remaining + 's');
      otpRow.appendChild(el('span', 'credkit-key', '当前验证码'));
      otpRow.appendChild(codeEl);
      otpRow.appendChild(leftEl);
      body.appendChild(otpRow);
      card._otpCode = codeEl;
      card._otpLeft = leftEl;
    }

    if (state.report) {
      var status = el('div', 'credkit-tip');
      var names = { 'password': '密码', 'password-confirm': '确认密码', 'username': '账号', 'otp': '验证码', 'otp-digits': '验证码（分格）' };
      if (state.report.filled && state.report.filled.length) {
        status.textContent = '已填入：' + state.report.filled.map(function (k) { return names[k] || k; }).join('、');
        status.className += ' credkit-ok';
      } else {
        status.textContent = '本页没找到可填的登录框（凭据已记住，可在面板里复制）。';
      }
      body.appendChild(status);
    }

    var foot = el('div', 'credkit-row credkit-foot');
    var fillBtn = el('button', 'credkit-btn credkit-primary', '填入本页');
    fillBtn.type = 'button';
    fillBtn.addEventListener('click', function () {
      var c = current();
      var r = root.CredKit.fill.fill(c);
      state.report = r;
      if (c && r && r.filled && r.filled.length) {
        usedKeys[keyOf(c)] = true;
        reorderByUsage();
      }
      render();
    });
    var copyBtn = el('button', 'credkit-btn', '复制');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', function () {
      var c = current();
      var tpl = '';
      var sep = '----';
      try {
        var saved = root.CredKit.overlay.format;
        if (saved) { tpl = saved.template || ''; sep = saved.sep == null ? '----' : saved.sep; }
      } catch (e) { /* noop */ }
      var txt = root.CredKit.parse.formatCustom(c, { template: tpl, sep: sep });
      root.CredKit.overlay.copy(txt);
      copyBtn.textContent = '已复制';
      setTimeout(function () { copyBtn.textContent = '复制'; }, 1400);
    });
    foot.appendChild(fillBtn);
    foot.appendChild(copyBtn);
    body.appendChild(foot);
  }

  function render() {
    if (!card) return;
    var body = card.querySelector('.credkit-body');
    if (!body) return;
    body.textContent = '';
    card._otpCode = null;
    card._otpLeft = null;
    renderNav();
    if (state.mode === 'input') renderInput(body);
    else renderResult(body, current());
  }

  function ensureCard() {
    if (card) return;
    card = el('div', 'credkit-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'CredKit 识别结果');

    var head = el('div', 'credkit-head');
    head.appendChild(el('span', 'credkit-title', 'CredKit'));
    head.appendChild(el('span', 'credkit-count', ''));
    var x = el('button', 'credkit-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', '关闭');
    x.addEventListener('click', hide);
    head.appendChild(x);

    var nav = el('div', 'credkit-nav');
    nav.hidden = true;

    card.appendChild(head);
    card.appendChild(nav);
    card.appendChild(el('div', 'credkit-body'));
    card.addEventListener('mouseenter', function () { hovered = true; });
    card.addEventListener('mouseleave', function () { hovered = false; });
  }

  function mount() {
    if (!card) return;
    if (card.parentNode) return;
    (document.body || document.documentElement).appendChild(card);
  }

  /**
   * @param {object|object[]} creds 单条或队列
   * @param {object|null} report 填充结果
   * @param {string} [mode] 'result' | 'input'
   */
  function show(creds, report, mode) {
    ensureCard();
    state.list = Array.isArray(creds) ? creds.filter(Boolean) : (creds ? [creds] : []);
    state.index = 0;
    reorderByUsage();
    state.report = report || null;
    state.reveal = false;
    state.mode = mode || 'result';
    mount();
    render();
    card.classList.add('credkit-show');
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(function () {
      if (state.mode !== 'result') return;
      var cred = current();
      var now = totpNow(cred);
      if (!now) return;
      if (card && card._otpCode) card._otpCode.textContent = now.code.replace(/(\d{3})(\d{3})/, '$1 $2');
      if (card && card._otpLeft) card._otpLeft.textContent = now.remaining + 's';
    }, 1000);
    armAutoHide();
  }

  function armAutoHide() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (hovered) return armAutoHide();
      hide();
    }, 12000);
  }

  function hide() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (card && card.parentNode) card.parentNode.removeChild(card);
    card = null;
    state.list = [];
    state.index = 0;
    state.report = null;
  }

  function copy(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* noop */ }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* noop */ }
    document.body.removeChild(ta);
    return true;
  }

  function openInput() {
    show(null, null, 'input');
  }

  root.CredKit = root.CredKit || {};
  root.CredKit.overlay = {
    show: show, hide: hide, copy: copy, openInput: openInput,
    onSubmit: null,
    format: { template: '', sep: '----' },
    get isOpen() { return !!card; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
