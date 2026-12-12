/*!
 * CredKit - 字段嗅探与填充。只做两件事：找到该填的框、把值写进去（兼容受控组件）。
 */
(function (root) {
  'use strict';

  var OTP_SEL = [
    'input[autocomplete="one-time-code"]',
    'input[name*="otp" i]', 'input[id*="otp" i]', 'input[name*="totp" i]', 'input[id*="totp" i]',
    'input[name*="2fa" i]', 'input[name*="mfa" i]', 'input[name*="verifycode" i]',
    'input[placeholder*="验证码"]', 'input[placeholder*="verification" i]',
    'input[aria-label*="验证码"]', 'input[aria-label*="code" i]'
  ];
  var USER_SEL = [
    'input[autocomplete="username"]', 'input[autocomplete="email"]',
    'input[type="email"]', 'input[type="tel"]',
    'input[name*="user" i]', 'input[id*="user" i]', 'input[name*="account" i]', 'input[id*="account" i]',
    'input[name*="email" i]', 'input[id*="email" i]', 'input[name*="login" i]', 'input[id*="login" i]',
    'input[placeholder*="邮箱"]', 'input[placeholder*="账号"]', 'input[placeholder*="user" i]',
    'input[aria-label*="邮箱"]', 'input[aria-label*="账号"]', 'input[aria-label*="user" i]'
  ];
  var PWD_SEL = 'input[type="password"]';

  function visible(el) {
    if (!el || !el.isConnected || el.disabled || el.readOnly) return false;
    if (el.type === 'hidden') return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  }

  function deepAll(selector, scope) {
    var out = [];
    var node = scope || document;
    try { out = out.concat(Array.prototype.slice.call(node.querySelectorAll(selector))); } catch (e) { /* noop */ }
    if (!out.length) {
      var hosts = [];
      try { hosts = Array.prototype.slice.call(node.querySelectorAll('*')).slice(0, 4000); } catch (e) { hosts = []; }
      hosts.forEach(function (el) {
        if (el.shadowRoot) {
          try { out = out.concat(Array.prototype.slice.call(el.shadowRoot.querySelectorAll(selector))); } catch (e) { /* noop */ }
        }
      });
    }
    return out;
  }

  function pick(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var list = deepAll(selectors[i]).filter(visible);
      if (list.length) return list[0];
    }
    return null;
  }

  function marker(el) {
    return [el.name, el.id, el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('autocomplete')]
      .filter(Boolean).join(' ').toLowerCase();
  }

  function setValue(el, value) {
    if (!el) return false;
    var v = String(value == null ? '' : value);
    try { el.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    var applied = false;
    var proto = el.tagName === 'TEXTAREA' ? root.HTMLTextAreaElement.prototype : root.HTMLInputElement.prototype;
    var desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      try { desc.set.call(el, v); applied = el.value === v; } catch (e) { applied = false; }
    }
    if (!applied) el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    try { el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Unidentified' })); } catch (e) { /* noop */ }
    return el.value === v;
  }

  function guessUsername(pwd) {
    var direct = pick(USER_SEL);
    if (direct && direct !== pwd) return direct;
    var scope = (pwd && pwd.form) || document;
    var inputs = Array.prototype.slice.call(scope.querySelectorAll('input')).filter(visible);
    var idx = inputs.indexOf(pwd);
    for (var i = (idx < 0 ? inputs.length : idx) - 1; i >= 0; i--) {
      var el = inputs[i];
      if (el === pwd) continue;
      if (/^(text|email|tel|search)$/i.test(el.type || '')) return el;
    }
    return null;
  }

  function findPassword(pwds) {
    var preferred = pwds.filter(function (el) { return /new-password/.test(el.autocomplete || ''); });
    return preferred[0] || pwds[0] || null;
  }

  function findOtpField(exceptEl) {
    var direct = pick(OTP_SEL);
    if (direct && direct !== exceptEl) return direct;
    return null;
  }

  /** 分格 OTP（6 个 maxlength=1） */
  function findDigitGroup() {
    var ones = deepAll('input[maxlength="1"]').filter(visible);
    if (ones.length < 4) return null;
    var byParent = new Map();
    ones.forEach(function (el) {
      var p = el.parentElement || document.body;
      if (!byParent.has(p)) byParent.set(p, []);
      byParent.get(p).push(el);
    });
    var best = null;
    byParent.forEach(function (list) { if (list.length >= 4 && (!best || list.length > best.length)) best = list; });
    return best;
  }

  /**
   * 把凭据填进当前页面。
   * @param {object} cred parse.parse() 的结果
   * @returns {{ok:boolean, filled:string[], missing:string[], otpValue?:string}}
   */
  function fill(cred) {
    var report = { ok: false, filled: [], missing: [] };
    if (!cred) return report;

    var pwds = deepAll(PWD_SEL).filter(visible);
    var pwd = findPassword(pwds);

    if (pwd && cred.password) {
      if (setValue(pwd, cred.password)) report.filled.push('password');
      else report.missing.push('password');
    } else if (cred.password) {
      report.missing.push('password');
    }

    // 注册 / 改密页：确认密码框同样填
    pwds.forEach(function (el) {
      if (el === pwd) return;
      if (!cred.password) return;
      if (/confirm|repeat|again|确认|重复|再次/.test(marker(el))) {
        if (setValue(el, cred.password)) report.filled.push('password-confirm');
      }
    });

    if (cred.username) {
      var user = guessUsername(pwd);
      if (user && setValue(user, cred.username)) report.filled.push('username');
      else report.missing.push('username');
    }

    var code = '';
    if (cred.secret && root.CredKit.totp) code = root.CredKit.totp.generate(cred.secret, cred.totpParams || {}).code;
    if (!code && cred.otp) code = cred.otp;
    if (code) {
      var otpEl = findOtpField(pwd);
      if (otpEl && setValue(otpEl, code)) {
        report.filled.push('otp');
        report.otpValue = code;
      } else {
        var group = findDigitGroup();
        if (group) {
          for (var i = 0; i < Math.min(group.length, code.length); i++) setValue(group[i], code[i]);
          report.filled.push('otp-digits');
          report.otpValue = code;
        } else {
          report.missing.push('otp');
        }
      }
    }

    report.ok = report.filled.length > 0;
    return report;
  }

  /** 值得自动填吗：有密码+账号，或至少有一个 2FA 密钥且页面有可填框 */
  function worthFilling(cred) {
    if (!cred || cred.confidence < 0.5) return false;
    if (cred.password && cred.username) return true;
    if (cred.secret) return true;
    return false;
  }

  root.CredKit = root.CredKit || {};
  root.CredKit.fill = { fill: fill, worthFilling: worthFilling, setValue: setValue, visible: visible, findDigitGroup: findDigitGroup, findOtpField: findOtpField };
})(typeof globalThis !== 'undefined' ? globalThis : this);
