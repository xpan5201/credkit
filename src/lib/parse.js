/*!
 * CredKit - paste parser: 账号 / 密码 / 2FA 密钥的识别、归一化与格式化。
 * 纯函数，无副作用，可在浏览器 content script 与 Node 测试中共用。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CredKit = root.CredKit || {};
  root.CredKit.parse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var b32 = (root.CredKit && root.CredKit.base32) || (typeof require === 'function' ? require('./base32.js') : null);
  var totp = (root.CredKit && root.CredKit.totp) || (typeof require === 'function' ? require('./totp.js') : null);

  // ---------------- 标签词典 ----------------
  var LABELS = {
    url: ['url', 'uri', 'link', 'site', 'website', 'homepage', 'domain', 'host', '地址', '网址', '站点', '链接', '域名', '主页'],
    username: ['username', 'user', 'userid', 'uid', 'login', 'loginname', 'account', 'accountname', 'email', 'mail', 'emailaddress',
      'phone', 'mobile', 'tel', 'msisdn', '账号', '帐号', '帳號', '用户名', '使用者', '邮箱', '邮件', '电子邮箱', '登录名',
      '会员', '会员账号', '手机号', '手机', '电话号码', '登录账号', '账户', '用户名或邮箱'],
    password: ['password', 'pass', 'pwd', 'passwd', 'psw', 'passphrase', '密码', '密碼', '口令', '登录密码', '用户密码'],
    secret: ['secret', 'otpsecret', 'totpsecret', 'mfasecret', '2fasecret', 'twofasecret', 'twofactorsecret', 'authenticator',
      'authenticatorkey', 'setupkey', 'totpkey', 'otpkey', '2fakey', 'mfakey', 'key', '2fa', 'tfa', 'mfa', 'twofactor',
      '2factor', '2sm', '密钥', '密鑰', '二次验证', '两步验证', '双重验证', '谷歌验证', '动态密钥', '2fa密钥', '令牌密钥', '验证密钥'],
    otp: ['otp', 'otpcode', 'code', 'mfacode', '2facode', 'tfacode', 'verificationcode', 'verifycode', 'onetimecode',
      '验证码', '动态码', '动态密码', '一次性密码'],
    note: ['note', 'notes', 'remark', 'comment', 'description', '备注', '描述', '说明']
  };

  function normKey(s) {
    return String(s || '').toLowerCase().replace(/[\s_\-:：=*()（）\[\]【】.《》.,，、/\\'"`]/g, '');
  }

  var NORM = (function () {
    var map = {};
    Object.keys(LABELS).forEach(function (field) {
      LABELS[field].forEach(function (label) {
        var k = normKey(label);
        if (k && !map[k]) map[k] = field;
      });
    });
    return map;
  })();

  // ---------------- 值判定 ----------------
  function cleanValue(v) {
    if (v == null) return '';
    var s = String(v).trim();
    s = s.replace(/^["'`（(【\[]+/, '').replace(/["'`）)】\]]+$/, '');
    s = s.replace(/[;,、，]+$/, '').trim();
    return s;
  }

  function asUrl(v) {
    var s = cleanValue(v);
    if (!s) return '';
    if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
    if (/^[\w-]+(\.[\w-]+)+(\/[^\s]*)?$/.test(s) && s.indexOf('@') < 0) return 'https://' + s.replace(/^\/+/, '');
    return '';
  }

  function asEmail(v) {
    var s = cleanValue(v);
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : '';
  }

  /** 2FA 密钥（标签明确时宽松）：只允许 Base32 字符与分隔符，混入其它字符一律判否。 */
  function asSecret(v) {
    var s = cleanValue(v);
    if (!s) return '';
    var parsed = totp.parseOtpauth(s);
    if (parsed && parsed.secret) return parsed.secret;
    var compact = s.replace(/[\s\-_=]/g, '');
    if (!/^[A-Za-z2-7]+$/.test(compact)) return '';
    if (compact.length < 16 || compact.length > 128) return '';
    return b32.normalize(s, { fixConfusables: true });
  }

  /** 无标签推断时的严格判定：长度像密钥，且（全大写 / 有分组 / 32 位）。 */
  function asSecretStrict(v) {
    var s = asSecret(v);
    if (!s) return '';
    var compact = s.replace(/[\s\-_=]/g, '');
    var sized = [16, 20, 24, 26, 28, 32, 40, 44, 48, 52, 56, 64].indexOf(compact.length) >= 0;
    if (!sized) return '';
    var upper = compact === compact.toUpperCase();
    var grouped = /\s/.test(cleanValue(v));
    if (!upper && !grouped && compact.length !== 32) return '';
    return s;
  }

  function asOtp(v) {
    var s = cleanValue(v);
    return /^\d{4,10}$/.test(s) ? s : '';
  }

  function asPassword(v) {
    var s = cleanValue(v);
    if (!s || s.length > 256) return '';
    if (/^[\u4e00-\u9fa5\u3000-\u303f]+$/.test(s)) return '';
    if (/^[A-Za-z]{1,5}$/.test(s)) return '';
    return s;
  }

  /** 像账号的 token：邮箱 / 手机号 / 纯 ASCII 无空格短串 */
  function looksLikeAccount(s) {
    if (!s) return false;
    if (asEmail(s)) return true;
    if (/^\+?\d{6,15}$/.test(s)) return true;
    return /^[A-Za-z0-9._%+\-]{2,64}$/.test(s);
  }

  function asUsername(v) {
    var s = cleanValue(v);
    if (!s || s.length > 128) return '';
    if (s.indexOf(' ') >= 0 && !/[\u4e00-\u9fa5]/.test(s)) return '';
    return s;
  }

  var COERCE = {
    url: asUrl, username: asUsername, password: asPassword, secret: asSecret, otp: asOtp, note: cleanValue
  };

  // ---------------- 凭据容器 ----------------
  function blank() {
    return {
      url: '', username: '', password: '', secret: '', otp: '', issuer: '', note: '',
      totpParams: { digits: 6, period: 30, algorithm: 'SHA1' },
      confidence: 0, source: '', conversions: [], warnings: [], fields: [], otpauth: ''
    };
  }

  var SCORE = { url: 2, username: 3, password: 4, secret: 5, otp: 2, note: 0 };

  function put(cred, field, rawValue, score) {
    var coerce = COERCE[field];
    if (!coerce) return false;
    var value = coerce(rawValue);
    if (!value) return false;
    var prev = cred['_score'] && cred['_score'][field] ? cred['_score'][field] : -1;
    var weight = (score == null ? 1 : score) + (SCORE[field] || 0);
    if (weight <= prev) return false;
    cred['_score'] = cred['_score'] || {};
    cred['_score'][field] = weight;
    cred[field] = value;
    return true;
  }

  // ---------------- 各格式解析 ----------------
  function tryJson(text, cred) {
    var s = text.trim();
    if (s[0] !== '{' && s[0] !== '[') return false;
    var data;
    try { data = JSON.parse(s); } catch (e) { return false; }
    if (Array.isArray(data)) data = data[0];
    if (!data || typeof data !== 'object') return false;
    var hit = false;
    Object.keys(data).forEach(function (k) {
      var field = NORM[normKey(k)];
      if (!field) return;
      var raw = data[k];
      if (typeof raw === 'object') return;
      if (put(cred, field, raw, 2)) hit = true;
    });
    if (hit) cred.source = cred.source || 'json';
    return hit;
  }

  function tryOtpauth(text, cred) {
    var m = text.match(/otpauth:\/\/[^\s"'<>]+/i);
    if (!m) return false;
    var parsed = totp.parseOtpauth(m[0]);
    if (!parsed || !parsed.secret) return false;
    put(cred, 'secret', parsed.secret, 3);
    cred.issuer = cred.issuer || parsed.issuer || '';
    cred.totpParams = { digits: parsed.digits || 6, period: parsed.period || 30, algorithm: parsed.algorithm || 'SHA1' };
    if (parsed.account) put(cred, 'username', parsed.account, 1);
    cred.source = cred.source || 'otpauth';
    cred.conversions.push('otpauth URI → Base32：' + b32.group(parsed.secret));
    return true;
  }

  /** URL 查询串：account=alice&password=p%40ss */
  function tryQueryString(text, cred) {
    var t = text.trim();
    if (t.indexOf('=') < 0 || /\n/.test(t)) return false;
    var pairs = t.split(/&+/).filter(Boolean);
    if (pairs.length < 2) return false;
    var hit = false;
    pairs.forEach(function (pair) {
      var i = pair.indexOf('=');
      if (i <= 0) return;
      var field = NORM[normKey(pair.slice(0, i))];
      if (!field) return;
      var raw = pair.slice(i + 1);
      try { raw = decodeURIComponent(raw.replace(/\+/g, ' ')); } catch (e) { /* 保留原值 */ }
      if (put(cred, field, raw, 2)) hit = true;
    });
    if (hit) cred.source = cred.source || 'query';
    return hit;
  }

  /** 从任意文本摘出第一个 URL，并在 ---- / 竖线 / 制表符处截断 */
  function extractUrl(text) {
    var m = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (!m) return { url: '', rest: text };
    var full = m[0];
    var url = full.split(/-{3,}|[|｜\t]/)[0].replace(/[.,;]+$/, '');
    // 只替换 URL 本体，把后面的分隔符与字段留在 rest 里继续解析
    return { url: url, rest: text.replace(full, ' ' + full.slice(url.length)) };
  }

  /** 单行内的 label 命中（支持 `label: value`、`label=value`、`label value`） */
  function scanLine(line) {
    var hits = [], m;
    var explicit = /(^|[\s,;|、，·•]\s*)([^:：=\n]{1,30}?)\s*[:：=]\s*/g;
    while ((m = explicit.exec(line))) {
      var field = NORM[normKey(m[2])];
      if (field) hits.push({ field: field, labelStart: m.index + m[1].length, from: explicit.lastIndex });
      if (m[0].length === 0) explicit.lastIndex++;
    }
    if (!hits.length) {
      var spaced = /(^|[\s,;|、，])([^\s:：=]{1,24})(?:[ \t\u3000]+)/g;
      while ((m = spaced.exec(line))) {
        var f2 = NORM[normKey(m[2])];
        if (f2) hits.push({ field: f2, labelStart: m.index + m[1].length, from: spaced.lastIndex });
        if (m[0].length === 0) spaced.lastIndex++;
      }
    }
    hits.sort(function (a, b) { return a.labelStart - b.labelStart; });
    return hits;
  }

  function tryLabeled(text, cred) {
    var hit = false;
    text.split('\n').forEach(function (line) {
      var hits = scanLine(line);
      for (var i = 0; i < hits.length; i++) {
        var end = (i + 1 < hits.length) ? hits[i + 1].labelStart : line.length;
        var value = line.slice(hits[i].from, end);
        if (put(cred, hits[i].field, value, 2)) { hit = true; continue; }
        // 标签写的是密钥但值像 6 位验证码（或反之）：回退到另一个字段
        if (hits[i].field === 'secret' && put(cred, 'otp', value, 1)) hit = true;
        else if (hits[i].field === 'otp' && put(cred, 'secret', value, 1)) hit = true;
      }
    });
    if (hit) cred.source = cred.source || 'labeled';
    return hit;
  }

  /** 无标签行：URL / 分隔符 / 纯密钥 / 账号密码顺序猜测 */
  function splitTokens(text) {
    var strong = text.split(/[\n\t]+|\s{2,}|[|｜⼁]+|-{3,}|—{2,}|_{4,}|={4,}/);
    if (strong.length >= 2) return strong.map(cleanValue).filter(Boolean);
    var soft = text.split(/[;；,，]+|[:：](?!\/)/);
    if (soft.length >= 2) return soft.map(cleanValue).filter(Boolean);
    // 整串本身就是一个带分组的密钥（JBSW Y3DP EHPK 3PXP）时不再拆
    if (asSecret(text)) return [cleanValue(text)];
    // 最后手段：单空格分隔（仅 2–4 段，避免把整句话切开）
    var spaced = text.split(/[ \u3000]+/);
    if (spaced.length >= 2 && spaced.length <= 4) return spaced.map(cleanValue).filter(Boolean);
    return [text].map(cleanValue).filter(Boolean);
  }

  function tryUnlabeled(text, cred) {
    var hit = false;
    if (!/[A-Za-z0-9]/.test(text)) return false; // 纯中文文本里没有可解析凭据
    var tokens = splitTokens(text);
    if (!tokens.length) return false;
    var plausible = tokens.some(function (t) {
      return !!asSecret(t) || !!asUrl(t) || !!asEmail(t) || /^\+?\d{6,15}$/.test(t) || looksLikeAccount(t);
    });
    if (!plausible) return false;

    if (tokens.length === 1) {
      var only = tokens[0];
      if (put(cred, 'secret', only, 1)) { cred.source = 'secret-only'; return true; }
      return false;
    }

    tokens.forEach(function (token) {
      if (asSecretStrict(token) && put(cred, 'secret', token, 1)) { hit = true; return; }
      if (asUrl(token) && put(cred, 'url', token, 1)) { hit = true; return; }
      var mail = asEmail(token);
      if (mail && put(cred, 'username', mail, 1)) hit = true;
    });

    // 剩下的按顺序：第一个当账号，最后一个当密码
    var used = tokens.filter(function (token) {
      return !asSecretStrict(token) && !asUrl(token) && !asEmail(token);
    });
    if (used.length) {
      if (!cred.username) put(cred, 'username', used[0], 1);
      var rest = used.filter(function (t) { return t !== cred.username; });
      if (!cred.password && rest.length) put(cred, 'password', rest[rest.length - 1], 1);
      if (!cred.password && used.length === 1 && used[0] !== cred.username &&
        /[\d!@#$%^&*()_+=?<>]/.test(used[0])) put(cred, 'password', used[0], 1);
    }

    if (cred.username || cred.password || cred.secret) { cred.source = cred.source || 'unlabeled'; hit = true; }
    return hit;
  }

  // ---------------- 主入口 ----------------
  function parse(rawText) {
    if (!rawText) return null;
    var text = String(rawText).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\u3000/g, ' ').trim();
    if (!text || text.length > 20000) return null;

    var cred = blank();

    tryJson(text, cred);
    tryOtpauth(text, cred);
    tryQueryString(text, cred);

    // URL 先摘出来，避免冒号与 ---- 分隔符互相干扰
    var urlFound = extractUrl(text);
    if (urlFound.url) put(cred, 'url', urlFound.url, 1);
    var noUrl = urlFound.rest.replace(/[ \t]{2,}/g, ' ').trim();

    tryLabeled(noUrl, cred);
    tryUnlabeled(noUrl, cred);

    var hasAny = cred.username || cred.password || cred.secret || cred.url || cred.otp;
    if (!hasAny) return null;

    // 归一并计分
    if (cred.secret) {
      var grouped = b32.group(cred.secret);
      if (grouped !== cred.secret) cred.conversions.push('Base32 归一化：' + grouped);
      cred.totpParams = cred.totpParams || { digits: 6, period: 30, algorithm: 'SHA1' };
      cred.otpauth = totp.toOtpauth({ secret: cred.secret, issuer: cred.issuer, account: cred.username });
    }
    if (cred.username && cred.password && cred.username === cred.password) {
      cred.warnings.push('账号与密码相同，可能是误判');
      cred['_score'].password -= 3;
    }
    if (cred.secret && cred.password && cred.secret === b32.normalize(cred.password)) {
      cred.warnings.push('密钥与密码相同');
    }

    var score = 0;
    ['url', 'username', 'password', 'secret', 'otp'].forEach(function (f) { if (cred[f]) score += SCORE[f]; });
    var conf = Math.min(1, score / 14);
    if (!cred.password && !cred.username) conf = Math.min(conf, 0.5);
    cred.confidence = Math.round(conf * 100) / 100;

    cred.fields = [
      { key: 'url', label: '网址', value: cred.url },
      { key: 'username', label: '账号', value: cred.username },
      { key: 'password', label: '密码', value: cred.password },
      { key: 'secret', label: '2FA 密钥', value: cred.secret ? b32.group(cred.secret) : '' },
      { key: 'otp', label: '验证码', value: cred.otp }
    ].filter(function (f) { return !!f.value; });

    delete cred['_score'];
    return cred;
  }

  /** 把多组粘贴内容切成块：空行分块优先，其次「每行都是独立的 user----pass」 */
  function splitBlocks(text) {
    var t = String(text || '').replace(/\r\n?/g, '\n').trim();
    var byBlank = t.split(/\n[ \t]*\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (byBlank.length > 1) return byBlank;
    var lines = t.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (lines.length >= 2) {
      var allSeparated = lines.every(function (l) { return /-{3,}|\t|[|｜]/.test(l); });
      if (allSeparated) {
        var eachOk = lines.every(function (l) {
          var c = parse(l);
          return !!(c && c.username && c.password);
        });
        if (eachOk) return lines;
      }
    }
    return [t];
  }

  /** 多条目解析：返回凭据数组，供队列逐条填入 */
  function parseAll(text) {
    if (!text) return [];
    var t = String(text).trim();
    if (t[0] === '[') {
      try {
        var arr = JSON.parse(t);
        if (Array.isArray(arr)) {
          return arr.map(function (item) {
            return parse(typeof item === 'string' ? item : JSON.stringify(item));
          }).filter(function (c) { return !!(c && (c.username || c.password || c.secret)); });
        }
      } catch (e) { /* 不是 JSON 数组，按文本处理 */ }
    }
    return splitBlocks(t).map(function (b) { return parse(b); }).filter(function (c) {
      return !!(c && (c.username || c.password || c.secret));
    });
  }

  // ---------------- 格式化输出 ----------------
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function format(cred, style) {
    if (!cred) return '';
    var s = style || 'text';
    if (s === 'json') {
      return JSON.stringify({
        url: cred.url || '', username: cred.username || '', password: cred.password || '',
        secret: cred.secret || '', otp: cred.otp || '', issuer: cred.issuer || ''
      }, null, 2);
    }
    if (s === 'csv') {
      return 'url,username,password,secret,otp\n' +
        [cred.url, cred.username, cred.password, cred.secret, cred.otp].map(csvCell).join(',');
    }
    if (s === 'line') {
      return [cred.url, cred.username, cred.password, cred.secret].filter(Boolean).join('----');
    }
    if (s === 'otpauth') return cred.otpauth || totp.toOtpauth({ secret: cred.secret, issuer: cred.issuer, account: cred.username });
    if (s === 'line-nosecret') {
      return [cred.url, cred.username, cred.password].filter(Boolean).join('----');
    }
    // text
    var lines = [];
    if (cred.url) lines.push('网址：' + cred.url);
    if (cred.username) lines.push('账号：' + cred.username);
    if (cred.password) lines.push('密码：' + cred.password);
    if (cred.secret) lines.push('2FA 密钥：' + b32.group(cred.secret));
    if (cred.otp) lines.push('验证码：' + cred.otp);
    return lines.join('\n');
  }

  /**
   * 自定义格式化。占位符：{user} {pass} {secret}（另支持 {url} {otp}）。
   * 不传模板时按 sep 拼「账号 + 密码 + 密钥」。
   */
  function formatCustom(cred, opts) {
    if (!cred) return '';
    var o = opts || {};
    var sep = o.sep == null ? '----' : String(o.sep);
    var vals = {
      user: cred.username || '',
      pass: cred.password || '',
      secret: cred.secret ? b32.group(cred.secret) : '',
      url: cred.url || '',
      otp: cred.otp || ''
    };
    var tpl = o.template ? String(o.template) : ['{user}', '{pass}', '{secret}'].join(sep);
    var out = tpl.replace(/\{\s*(user|pass|secret|url|otp)\s*\}/gi, function (_, k) {
      return vals[k.toLowerCase()] || '';
    });
    if (sep) {
      while (out.length > sep.length && out.slice(-sep.length) === sep) out = out.slice(0, -sep.length);
      while (out.length > sep.length && out.slice(0, sep.length) === sep) out = out.slice(sep.length);
    }
    return out;
  }

  /** 凭据指纹：只用于本地「是否用过」标记，不外泄明文 */
  function key(cred) {
    if (!cred) return '';
    var s = (cred.username || '') + '\u0000' + (cred.password || '') + '\u0000' + (cred.secret || '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'k' + (h >>> 0).toString(36);
  }

  return {
    parse: parse, parseAll: parseAll, format: format, formatCustom: formatCustom, blank: blank, key: key,
    _internals: { normKey: normKey, NORM: NORM, scanLine: scanLine, splitTokens: splitTokens, splitBlocks: splitBlocks, asSecret: asSecret, asSecretStrict: asSecretStrict }
  };
});
