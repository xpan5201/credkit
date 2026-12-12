/*!
 * CredKit - Node 单测。用法：node tests/run.js
 * 覆盖 Base32 / HMAC-SHA1 / TOTP（RFC 6238 官方向量）/ 粘贴解析 / 格式化。
 */
'use strict';

var path = require('path');
var LIB = path.join(__dirname, '..', 'src', 'lib');

var b32 = require(path.join(LIB, 'base32.js'));
var sha = require(path.join(LIB, 'crypto-sha1.js'));
var totp = require(path.join(LIB, 'totp.js'));
var parse = require(path.join(LIB, 'parse.js'));

var pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; return; }
  fail++;
  console.log('FAIL  ' + name + (extra ? '  → ' + extra : ''));
}
function eq(name, actual, expected) {
  ok(name, actual === expected, 'got ' + JSON.stringify(actual) + ' want ' + JSON.stringify(expected));
}

// ---------- Base32 ----------
eq('base32.normalize 带分组空格', b32.normalize('jbsw y3dp ehpk 3pxp'), 'JBSWY3DPEHPK3PXP');
eq('base32.normalize 连字符+padding', b32.normalize('JBSW-Y3DP-EHPK-3PXP===='), 'JBSWY3DPEHPK3PXP');
eq('base32.normalize 修正 OCR 混淆', b32.normalize('JBSWY3DPEHPK3P0P', { fixConfusables: true }), 'JBSWY3DPEHPK3POP');
eq('base32.encode 与 decode 互逆', b32.encode(b32.decode('JBSWY3DPEHPK3PXP')), 'JBSWY3DPEHPK3PXP');
eq('base32.group', b32.group('JBSWY3DPEHPK3PXP'), 'JBSW Y3DP EHPK 3PXP');
eq('base32.looksLikeSecret 拒绝短串', b32.looksLikeSecret('ABCD', 16), false);
eq('base32.looksLikeSecret 接受 16 位', b32.looksLikeSecret('JBSWY3DPEHPK3PXP', 16), true);

// ---------- SHA1 / HMAC ----------
var hex = function (u8) { return Array.prototype.map.call(u8, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); };
eq('sha1("abc")', hex(sha.sha1('abc')), 'a9993e364706816aba3e25717850c26c9cd0d89d');
eq('sha1("")', hex(sha.sha1('')), 'da39a3ee5e6b4b0d3255bfef95601890afd80709');
eq('sha256("abc")', hex(sha.sha256('abc')),
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
eq('hmac-sha1 RFC 2202 case 2', hex(sha.hmac('Jefe', 'what do ya want for nothing?')),
  'effcdf6ae5eb2fa2d27416d5f184df9c259a7c79');

// ---------- TOTP RFC 6238 官方向量 ----------
// seed = ASCII "12345678901234567890" → Base32
var SEED = b32.encode(new TextEncoder().encode('12345678901234567890'));
eq('RFC6238 seed base32', SEED, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');

var vectors = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130']
];
vectors.forEach(function (v) {
  var r = totp.generate(SEED, { now: v[0] * 1000, digits: 6, period: 30 });
  eq('TOTP T=' + v[0], r.code, v[1]);
});
eq('TOTP 8 位 T=59', totp.generate(SEED, { now: 59000, digits: 8 }).code, '94287082');

// ---------- otpauth ----------
var ot = totp.parseOtpauth('otpauth://totp/Acme:alice@acme.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme&period=30&digits=6');
eq('otpauth.secret', ot.secret, 'JBSWY3DPEHPK3PXP');
eq('otpauth.issuer', ot.issuer, 'Acme');
eq('otpauth.account', ot.account, 'alice@acme.com');
eq('otpauth 回写', totp.toOtpauth({ secret: 'jbsw y3dp ehpk 3pxp', issuer: 'Acme', account: 'alice@acme.com' }),
  'otpauth://totp/Acme:alice%40acme.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme');

// ---------- 粘贴解析 ----------
function expect(name, text, want) {
  var c = parse.parse(text);
  ok(name + '（有结果）', !!c, 'null');
  if (!c) return;
  Object.keys(want).forEach(function (k) { eq(name + '.' + k, c[k], want[k]); });
}

expect('中文标签多行',
  '网址：https://example.com/login\n账号：alice@example.com\n密码：P@ssw0rd!\n2FA密钥：jbsw y3dp ehpk 3pxp',
  { url: 'https://example.com/login', username: 'alice@example.com', password: 'P@ssw0rd!', secret: 'JBSWY3DPEHPK3PXP' });

expect('英文标签 = 号',
  'url=https://example.com\nusername=bob\npassword=hunter2\nsecret=JBSWY3DPEHPK3PXP',
  { url: 'https://example.com', username: 'bob', password: 'hunter2', secret: 'JBSWY3DPEHPK3PXP' });

expect('四段 ---- 分隔',
  'https://example.com----bob----hunter2----JBSWY3DPEHPK3PXP',
  { url: 'https://example.com', username: 'bob', password: 'hunter2', secret: 'JBSWY3DPEHPK3PXP' });

expect('邮箱----密码',
  'bob@example.com----hunter2',
  { username: 'bob@example.com', password: 'hunter2' });

expect('账号:密码 单行',
  'bob@example.com:P@ssw0rd',
  { username: 'bob@example.com', password: 'P@ssw0rd' });

expect('两行无标签',
  'bob@example.com\nhunter2',
  { username: 'bob@example.com', password: 'hunter2' });

expect('JSON',
  '{"url":"https://example.com","username":"bob","password":"hunter2","secret":"JBSWY3DPEHPK3PXP"}',
  { url: 'https://example.com', username: 'bob', password: 'hunter2', secret: 'JBSWY3DPEHPK3PXP' });

expect('otpauth URI',
  'otpauth://totp/Example:bob@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Example',
  { secret: 'JBSWY3DPEHPK3PXP', username: 'bob@example.com', issuer: 'Example' });

var onlySecret = parse.parse('JBSW Y3DP EHPK 3PXP');
ok('纯密钥仅识别 secret', onlySecret && onlySecret.secret === 'JBSWY3DPEHPK3PXP' && !onlySecret.password);

var chat = parse.parse('今天天气不错，晚上吃点什么好呢');
ok('普通聊天文本不误判', chat === null, JSON.stringify(chat));

var six = parse.parse('123456');
ok('裸 6 位数字不误判', six === null, JSON.stringify(six));

// ---------- 格式化 ----------
var c = parse.parse('bob@example.com----hunter2----JBSWY3DPEHPK3PXP');
eq('format line', parse.format(c, 'line'), 'bob@example.com----hunter2----JBSWY3DPEHPK3PXP');
eq('format json 可回读', JSON.parse(parse.format(c, 'json')).secret, 'JBSWY3DPEHPK3PXP');
ok('format csv 表头', parse.format(c, 'csv').indexOf('url,username,password,secret,otp') === 0);
ok('format otpauth', parse.format(c, 'otpauth').indexOf('otpauth://totp/') === 0);
ok('format text 含分组密钥', parse.format(c, 'text').indexOf('JBSW Y3DP EHPK 3PXP') > 0);

// ---------- 真实粘贴矩阵 ----------
var cases = require('./cases.js');
cases.forEach(function (c) {
  var got = parse.parse(c.text);
  if (c.want === null) {
    ok('矩阵/' + c.name + ' 应无结果', got === null, JSON.stringify(got));
    return;
  }
  ok('矩阵/' + c.name + ' 有结果', !!got, 'null');
  if (!got) return;
  Object.keys(c.want).forEach(function (k) {
    eq('矩阵/' + c.name + '.' + k, got[k], c.want[k]);
  });
});

// ---------- 多条目队列 ----------
var multi = parse.parseAll('alice@x.com----p1----JBSWY3DPEHPK3PXP\nbob@x.com----p2----GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
eq('队列条数', multi.length, 2);
eq('队列[0].username', multi[0].username, 'alice@x.com');
eq('队列[1].username', multi[1].username, 'bob@x.com');
eq('队列[1].password', multi[1].password, 'p2');

var multiBlank = parse.parseAll('账号：a\n密码：1\n\n账号：b\n密码：2');
eq('空行分块队列', multiBlank.length, 2);

var multiJson = parse.parseAll('[{"username":"a","password":"1"},{"username":"b","password":"2"}]');
eq('JSON 数组队列', multiJson.length, 2);

// ---------- 自定义格式化 ----------
var cc = parse.parse('alice@x.com----p@ss----JBSWY3DPEHPK3PXP');
eq('模板两占位符', parse.formatCustom(cc, { template: '{user}:{pass}' }), 'alice@x.com:p@ss');
eq('自定义分隔符', parse.formatCustom(cc, { sep: ' | ' }), 'alice@x.com | p@ss | JBSW Y3DP EHPK 3PXP');
eq('Tab 分隔符', parse.formatCustom(cc, { sep: '\t' }), 'alice@x.com\tp@ss\tJBSW Y3DP EHPK 3PXP');
eq('缺字段不留尾巴',
  parse.formatCustom(parse.parse('alice@x.com----p@ss'), { template: '{user}----{pass}----{secret}' }),
  'alice@x.com----p@ss');

// ---------- 站点排除 ----------
var guard = require(path.join(LIB, 'siteguard.js'));
ok('排除·银行关键词命中', guard.isBlockedHost('mybank.com', { blockSensitive: true }) === true);
ok('排除·支付关键词命中', guard.isBlockedHost('www.paypal.com', { blockSensitive: true }) === true);
ok('排除·政务域名命中', guard.isBlockedHost('xzfw.gov.cn', { blockSensitive: true }) === true);
ok('排除·中文关键词命中', guard.isBlockedHost('支付.example.com', { blockSensitive: true }) === true);
ok('排除·自定义域后缀命中', guard.isBlockedHost('login.example.com', { customList: ['example.com'] }) === true);
ok('排除·自定义精确命中', guard.isBlockedHost('example.com', { customList: ['example.com'] }) === true);
ok('排除·子域不反向命中', guard.isBlockedHost('example.com', { customList: ['login.example.com'] }) === false);
ok('排除·普通站点放行', guard.isBlockedHost('github.com', { blockSensitive: true }) === false);
ok('排除·关闭敏感词后放行', guard.isBlockedHost('mybank.com', { blockSensitive: false }) === false);
ok('排除·大小写不敏感', guard.isBlockedHost('A.B.Example.COM', { customList: ['example.com'] }) === true);
ok('排除·空 host 放行', guard.isBlockedHost('', { blockSensitive: true }) === false);

// ---------- DOM 逻辑（最小桩） ----------
require('./dom.js').run().forEach(function (r) {
  ok('DOM/' + r.name, r.ok, r.extra);
});

// ---------- 汇总 ----------
console.log('');
console.log('通过 ' + pass + ' / ' + (pass + fail) + '，失败 ' + fail);
process.exit(fail === 0 ? 0 : 1);
