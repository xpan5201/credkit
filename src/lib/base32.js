/*!
 * CredKit - Base32 (RFC 4648) with paste-friendly normalization.
 * Tolerant: spaces, dashes, lowercase, missing padding, common OCR typos.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CredKit = root.CredKit || {};
  root.CredKit.base32 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  // Characters that are visually confusable in hand-copied / OCR'd keys.
  var CONFUSABLES = { '0': 'O', '1': 'I', '8': 'B', '9': 'G', ' ': '', '-': '', '_': '' };

  /**
   * Normalize a user-pasted 2FA key into canonical Base32.
   * "jbsw y3dp ehpk 3pxp", "JBSW-Y3DP-EHPK-3PXP", "jbswy3dp ehpk3pxp==" -> "JBSWY3DPEHPK3PXP"
   * @param {string} input
   * @param {{fixConfusables?: boolean}} [opts]
   * @returns {string}
   */
  function normalize(input, opts) {
    if (!input) return '';
    var fix = !!(opts && opts.fixConfusables);
    var s = String(input).toUpperCase().replace(/[\s\-_.]/g, '');
    s = s.replace(/=+$/, '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ALPHABET.indexOf(ch) >= 0) { out += ch; continue; }
      if (fix && CONFUSABLES[ch] !== undefined) { out += CONFUSABLES[ch]; continue; }
      // Unknown character: drop it rather than corrupting the key.
    }
    return out;
  }

  /** Loose test: does this look like a plausible Base32 secret? */
  function looksLikeSecret(input, minLen) {
    var s = normalize(input, { fixConfusables: false });
    var min = minLen || 16;
    if (s.length < min || s.length > 128) return false;
    if (s.length % 8 !== 0 && s.length < 20) return false;
    return true;
  }

  /**
   * Decode Base32 -> Uint8Array.
   * @param {string} input
   * @returns {Uint8Array}
   */
  function decode(input) {
    var s = normalize(input, { fixConfusables: true });
    var bits = 0, value = 0, out = [];
    for (var i = 0; i < s.length; i++) {
      var idx = ALPHABET.indexOf(s[i]);
      if (idx < 0) continue;
      value = ((value << 5) | idx) & 0x1fff; // never keep more than 13 live bits
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }

  /**
   * Encode Uint8Array -> Base32 (no padding unless requested).
   * @param {Uint8Array|Array<number>} bytes
   * @param {{pad?: boolean}} [opts]
   * @returns {string}
   */
  function encode(bytes, opts) {
    var pad = !!(opts && opts.pad);
    var bits = 0, value = 0, out = '';
    for (var i = 0; i < bytes.length; i++) {
      value = ((value << 8) | (bytes[i] & 0xff)) & 0x3fff;
      bits += 8;
      while (bits >= 5) {
        out += ALPHABET[(value >>> (bits - 5)) & 0x1f];
        bits -= 5;
      }
    }
    if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 0x1f];
    if (pad) while (out.length % 8 !== 0) out += '=';
    return out;
  }

  /** Group into 4-char blocks: "JBSW Y3DP EHPK 3PXP" (Google Authenticator style). */
  function group(input) {
    var s = normalize(input, { fixConfusables: true });
    return (s.match(/.{1,4}/g) || []).join(' ');
  }

  return { normalize: normalize, decode: decode, encode: encode, group: group, looksLikeSecret: looksLikeSecret, ALPHABET: ALPHABET };
});
