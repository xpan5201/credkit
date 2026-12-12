'use strict';

/**
 * 真实粘贴样例矩阵。
 * want = null 表示期望「识别不出」（防误判）；否则逐字段比对。
 */
module.exports = [
  { name: '中文标签·双字段单行', text: '账号：alice 密码：p@ss', want: { username: 'alice', password: 'p@ss' } },
  { name: '中文标签·多行', text: '网址：https://x.com/login\n账号：a@b.com\n密码：p@ss', want: { url: 'https://x.com/login', username: 'a@b.com', password: 'p@ss' } },
  { name: '2FA 简写标签', text: '账号：alice\n密码：p@ss\n2FA: JBSWY3DPEHPK3PXP', want: { username: 'alice', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '英文标签·等号', text: 'username=alice\npassword=p@ss\nsecret=JBSWY3DPEHPK3PXP', want: { username: 'alice', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '分隔符四段', text: 'https://x.com----alice----p@ss----JBSWY3DPEHPK3PXP', want: { url: 'https://x.com', username: 'alice', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '分隔符三段', text: 'https://x.com----alice----p@ss', want: { url: 'https://x.com', username: 'alice', password: 'p@ss' } },
  { name: '空格分隔三段', text: 'alice@x.com p@ss JBSWY3DPEHPK3PXP', want: { username: 'alice@x.com', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: 'Tab 分隔三段', text: 'alice@x.com\tp@ss\tJBSWY3DPEHPK3PXP', want: { username: 'alice@x.com', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '竖线分隔', text: 'x.com | alice | p@ss', want: { url: 'https://x.com', username: 'alice', password: 'p@ss' } },
  { name: '冒号单行', text: 'alice@x.com:p@ss', want: { username: 'alice@x.com', password: 'p@ss' } },
  { name: '两行无标签', text: 'alice@x.com\np@ss', want: { username: 'alice@x.com', password: 'p@ss' } },
  { name: '三行含密钥', text: 'alice@x.com\np@ss\nJBSW Y3DP EHPK 3PXP', want: { username: 'alice@x.com', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '中文标签·验证码', text: '账号：alice\n密码：p@ss\n验证码：123456', want: { username: 'alice', password: 'p@ss', otp: '123456' } },
  { name: '中文标签·谷歌验证', text: '邮箱：a@b.com\n密码：p@ss\n谷歌验证：JBSWY3DPEHPK3PXP', want: { username: 'a@b.com', password: 'p@ss', secret: 'JBSWY3DPEHPK3PXP' } },
  { name: 'JSON 英文键', text: '{"email":"a@b.com","password":"p@ss"}', want: { username: 'a@b.com', password: 'p@ss' } },
  { name: 'otpauth URI', text: 'otpauth://totp/Acme:a@b.com?secret=JBSWY3DPEHPK3PXP&issuer=Acme', want: { secret: 'JBSWY3DPEHPK3PXP', username: 'a@b.com' } },
  { name: 'URL 查询串', text: 'account=alice&password=p%40ss', want: { username: 'alice', password: 'p@ss' } },
  { name: '空格标签', text: '登录名 alice\n登录密码 p@ss', want: { username: 'alice', password: 'p@ss' } },
  { name: '全角冒号带空格', text: '帐号 ： alice\n密 码 ： p@ss', want: { username: 'alice', password: 'p@ss' } },
  { name: '备注行干扰', text: '账号：alice\n密码：p@ss\n备注：测试号', want: { username: 'alice', password: 'p@ss' } },
  { name: '纯密钥', text: 'JBSW Y3DP EHPK 3PXP', want: { secret: 'JBSWY3DPEHPK3PXP' } },
  { name: '聊天文本不误判', text: '今天天气不错，晚上吃点什么好呢', want: null },
  { name: '裸 6 位数字不误判', text: '123456', want: null }
];
