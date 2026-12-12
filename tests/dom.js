'use strict';

/**
 * fill.js 的 DOM 逻辑测试（桩环境）。
 * 覆盖：字段定位、赋值路径（prototype setter + input/change 事件）、分格验证码、缺失字段报告。
 * 注意：桩只证明逻辑路径，不证明真实浏览器里的布局与框架行为。
 */

var path = require('path');
var LIB = path.join(__dirname, '..', 'src', 'lib');

require(path.join(LIB, 'base32.js'));
require(path.join(LIB, 'crypto-sha1.js'));
require(path.join(LIB, 'totp.js'));
var totp = require(path.join(LIB, 'totp.js'));
var fakeDom = require('./fake-dom.js');

// fill.js 无 exports，靠全局挂载
require(path.join(__dirname, '..', 'src', 'content', 'fill.js'));

function run() {
  var results = [];
  function check(name, cond, extra) {
    results.push({ name: name, ok: !!cond, extra: extra == null ? '' : String(extra) });
  }
  var fill = globalThis.CredKit.fill;

  // 1) 标准登录页：账号 + 密码
  var env = fakeDom.install([
    { tag: 'div' },
    { tag: 'input', type: 'text', name: 'username', attrs: { autocomplete: 'username' }, group: 'form' },
    { tag: 'input', type: 'password', attrs: { autocomplete: 'current-password' }, group: 'form' }
  ]);
  var r1 = fill.fill({ username: 'alice', password: 'p@ss' });
  check('标准页·账号填入', env.inputs[1]._value === 'alice', env.inputs[1]._value);
  check('标准页·密码填入', env.inputs[2]._value === 'p@ss', env.inputs[2]._value);
  check('标准页·走 prototype setter', env.inputs[2]._viaProtoSetter === true);
  check('标准页·派发 input 事件', env.inputs[2].events.indexOf('input') >= 0, env.inputs[2].events.join(','));
  check('标准页·派发 change 事件', env.inputs[2].events.indexOf('change') >= 0);
  check('标准页·报告含 password', r1.filled.indexOf('password') >= 0, r1.filled.join(','));

  // 2) 带 one-time-code 输入框：密钥自动转当前验证码
  env = fakeDom.install([
    { tag: 'div' },
    { tag: 'input', type: 'text', name: 'username', group: 'form' },
    { tag: 'input', type: 'password', group: 'form' },
    { tag: 'input', type: 'text', attrs: { autocomplete: 'one-time-code' }, group: 'form' }
  ]);
  var r2 = fill.fill({ username: 'bob', password: 'p', secret: 'JBSWY3DPEHPK3PXP', totpParams: { digits: 6, period: 30 } });
  var expect2 = totp.generate('JBSWY3DPEHPK3PXP', { digits: 6, period: 30 }).code;
  check('2FA·填入 6 位码', env.inputs[3]._value === expect2, env.inputs[3]._value + ' vs ' + expect2);
  check('2FA·报告含 otp', r2.filled.indexOf('otp') >= 0, r2.filled.join(','));
  check('2FA·报告带 otpValue', r2.otpValue === expect2);

  // 3) 分格验证码：6 个 maxlength=1
  var defs = [{ tag: 'div' }];
  for (var i = 0; i < 6; i++) {
    defs.push({ tag: 'input', type: 'text', parent: 0, attrs: { maxlength: '1', inputmode: 'numeric' } });
  }
  env = fakeDom.install(defs);
  var r3 = fill.fill({ secret: 'JBSWY3DPEHPK3PXP', totpParams: {} });
  var expect3 = totp.generate('JBSWY3DPEHPK3PXP', {}).code;
  var joined = env.inputs.slice(1).map(function (x) { return x._value || ''; }).join('');
  check('分格·逐格填满 6 位', joined === expect3, joined + ' vs ' + expect3);
  check('分格·报告含 otp-digits', r3.filled.indexOf('otp-digits') >= 0, r3.filled.join(','));

  // 4) 没有密码框：报告 missing
  env = fakeDom.install([
    { tag: 'div' },
    { tag: 'input', type: 'text', attrs: { autocomplete: 'one-time-code' } }
  ]);
  var r4 = fill.fill({ username: 'x', password: 'y', secret: 'JBSWY3DPEHPK3PXP' });
  check('缺密码框·报告 missing password', r4.missing.indexOf('password') >= 0, r4.missing.join(','));

  // 5) 隐藏的密码框不填
  env = fakeDom.install([
    { tag: 'div' },
    { tag: 'input', type: 'password', hidden: true }
  ]);
  var r5 = fill.fill({ username: 'a', password: 'b' });
  check('隐藏密码框·不填', r5.filled.indexOf('password') < 0, r5.filled.join(','));

  // 6) 注册页确认密码
  env = fakeDom.install([
    { tag: 'div' },
    { tag: 'input', type: 'password', group: 'form' },
    { tag: 'input', type: 'password', name: 'confirm_password', group: 'form' }
  ]);
  var r6 = fill.fill({ username: 'a', password: 'p' });
  check('确认密码·一并填入', env.inputs[2]._value === 'p', env.inputs[2]._value);
  check('确认密码·报告含 password-confirm', r6.filled.indexOf('password-confirm') >= 0, r6.filled.join(','));

  // 7) 自动填阈值
  check('worthFilling·账号密码通过', fill.worthFilling({ username: 'a', password: 'b', confidence: 0.8 }) === true);
  check('worthFilling·低置信拒绝', fill.worthFilling({ username: 'a', password: 'b', confidence: 0.3 }) === false);
  check('worthFilling·仅密钥通过', fill.worthFilling({ secret: 'JBSWY3DPEHPK3PXP', confidence: 1 }) === true);

  return results;
}

module.exports = { run: run };
