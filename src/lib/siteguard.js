/*!
 * CredKit - 站点排除判定（纯函数，可单测）。
 * 命中即整个 content script 不工作：不监听粘贴、不注入浮层、不响应填充。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CredKit = root.CredKit || {};
  root.CredKit.siteguard = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** 内置敏感关键词：银行 / 支付 / 政务 / 税务 */
  var SENSITIVE = [
    'bank', 'ebank', 'paypal', 'alipay', 'wechatpay', 'unionpay',
    'gov.cn', '.gov', '.mil', 'tax.', 'irs.gov',
    '银行', '支付', '政务', '税务', '社保', '公积金', '证券'
  ];

  /**
   * @param {string} host 当前页面 hostname
   * @param {{blockSensitive?: boolean, customList?: string[]}} [opts]
   * @returns {boolean} true = 该站点被排除
   */
  function isBlockedHost(host, opts) {
    var h = String(host || '').toLowerCase().trim();
    if (!h) return false;
    var o = opts || {};

    var list = o.customList || [];
    for (var i = 0; i < list.length; i++) {
      var d = String(list[i] || '').toLowerCase().replace(/^\.+/, '').trim();
      if (!d) continue;
      if (h === d || h.slice(-(d.length + 1)) === '.' + d) return true;
    }

    if (o.blockSensitive !== false) {
      for (var j = 0; j < SENSITIVE.length; j++) {
        if (h.indexOf(SENSITIVE[j]) >= 0) return true;
      }
    }
    return false;
  }

  return { isBlockedHost: isBlockedHost, SENSITIVE: SENSITIVE };
});
