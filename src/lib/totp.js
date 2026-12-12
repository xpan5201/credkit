/*!
 * CredKit - TOTP (RFC 6238) generator. Works with base32 secrets straight from a paste.
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CredKit = root.CredKit || {};
  root.CredKit.totp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var b32 = (root.CredKit && root.CredKit.base32) || (typeof require === 'function' ? require('./base32.js') : null);
  var sha = (root.CredKit && root.CredKit.sha1) || (typeof require === 'function' ? require('./crypto-sha1.js') : null);

  var DEFAULTS = { digits: 6, period: 30, algorithm: 'SHA1' };

  /** @returns {{code:string, remaining:number, period:number, counter:number, expiresAt:number}} */
  function generate(secret, opts) {
    var o = Object.assign({}, DEFAULTS, opts || {});
    var counter = Math.floor((o.now || Date.now()) / 1000 / o.period);
    var key = b32.decode(secret);
    if (key.length === 0) return { code: '', remaining: 0, period: o.period, counter: counter, expiresAt: 0 };

    var msg = new Uint8Array(8);
    var dv = new DataView(msg.buffer);
    dv.setUint32(0, Math.floor(counter / 0x100000000));
    dv.setUint32(4, counter >>> 0);

    var hash = sha.hmac(key, msg, o.algorithm);
    var offset = hash[hash.length - 1] & 0x0f;
    var bin = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
    var mod = Math.pow(10, o.digits);
    var code = String(bin % mod).padStart(o.digits, '0');
    var expiresAt = (counter + 1) * o.period * 1000;

    return {
      code: code,
      remaining: Math.max(0, Math.ceil((expiresAt - (o.now || Date.now())) / 1000)),
      period: o.period,
      counter: counter,
      expiresAt: expiresAt
    };
  }

  /** Seconds of life left in the current window. */
  function remaining(period) {
    var p = period || 30;
    return p - (Math.floor(Date.now() / 1000) % p);
  }

  /** Parse otpauth:// URI -> params. */
  function parseOtpauth(uri) {
    if (!/^otpauth:\/\//i.test(uri || '')) return null;
    try {
      var u = new URL(uri);
      var type = (u.hostname || '').toLowerCase(); // totp / hotp
      var label = decodeURIComponent((u.pathname || '').replace(/^\/+/, ''));
      var issuer = u.searchParams.get('issuer') || '';
      var secret = u.searchParams.get('secret') || '';
      var digits = parseInt(u.searchParams.get('digits') || '6', 10);
      var period = parseInt(u.searchParams.get('period') || '30', 10);
      var algorithm = (u.searchParams.get('algorithm') || 'SHA1').toUpperCase();
      var account = label;
      if (!issuer && label.indexOf(':') > 0) {
        issuer = label.slice(0, label.indexOf(':')).trim();
        account = label.slice(label.indexOf(':') + 1).trim();
      }
      if (issuer && account.indexOf(issuer + ':') === 0) account = account.slice(issuer.length + 1).trim();
      return {
        type: type === 'hotp' ? 'hotp' : 'totp',
        label: label,
        issuer: issuer,
        account: account,
        secret: b32.normalize(secret),
        digits: digits || 6,
        period: period || 30,
        algorithm: algorithm === 'SHA256' || algorithm === 'SHA512' ? algorithm : 'SHA1'
      };
    } catch (e) {
      return null;
    }
  }

  /** Build an otpauth:// URI (importable by Google Authenticator / 1Password / Aegis). */
  function toOtpauth(params) {
    var p = params || {};
    var secret = b32.normalize(p.secret);
    if (!secret) return '';
    var issuer = (p.issuer || '').trim();
    var account = (p.account || p.username || '').trim();
    var label = issuer ? encodeURIComponent(issuer) + ':' + encodeURIComponent(account) : encodeURIComponent(account || 'account');
    var q = ['secret=' + secret];
    if (issuer) q.push('issuer=' + encodeURIComponent(issuer));
    if (p.digits && p.digits !== 6) q.push('digits=' + p.digits);
    if (p.period && p.period !== 30) q.push('period=' + p.period);
    if (p.algorithm && String(p.algorithm).toUpperCase() !== 'SHA1') q.push('algorithm=' + String(p.algorithm).toUpperCase());
    return 'otpauth://totp/' + label + '?' + q.join('&');
  }

  return { generate: generate, remaining: remaining, parseOtpauth: parseOtpauth, toOtpauth: toOtpauth, DEFAULTS: DEFAULTS };
});
