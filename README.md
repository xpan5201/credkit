# CredKit

> 粘贴一段账号 / 密码 / 2FA 密钥，自动识别、归一化并填进登录页。多条目队列、自定义格式化、会话级存储、站点排除。零网络请求。

[![Manifest V3](https://img.shields.io/badge/manifest-v3-1a73e8)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![License: MIT](https://img.shields.io/badge/license-MIT-1a73e8)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-179%20passing-137333)](tests/run.js)

![CredKit 面板](docs/screenshots/popup-filled.png)

## 它解决什么

| 痛点 | 做法 |
|---|---|
| 凭据散在各处，格式五花八门 | 8 类粘贴格式都能解析（标签行 / 分隔符 / JSON / otpauth / URL 串…） |
| 2FA 密钥得手动换码 | Base32 密钥直接算当前 6 位验证码，到期自动刷新 |
| 一次要对多组账号 | 队列模式：空行分组或每行一组，逐条切换填入 |
| 不想把密码交给云端 | 全程本地解析，`storage.session` 存储，关浏览器即清 |

## 安装

| 步骤 | 动作 |
|---|---|
| 1 | 下载本仓库（`Code → Download ZIP`）或 `git clone` |
| 2 | 打开 `chrome://extensions`（Edge 为 `edge://extensions`） |
| 3 | 打开右上角「开发者模式」 |
| 4 | 点「加载已解压的扩展程序」，选仓库根目录 |

无需构建、无需 `npm install`。空状态与高级设置见 [overview](docs/screenshots/popup-empty.png)。

## 使用

| 入口 | 动作 |
|---|---|
| 页面内粘贴 | 任意位置 `Ctrl+V` → 自动填第一条 + 右上角浮层（`‹ ›` 切条） |
| 工具栏面板 | 粘贴 / 读剪贴板 → 识别 → 选条 → 「填入当前标签页」 |
| 右键菜单 | 「CredKit：粘贴并填入本页」 → 浮层输入框 |

队列排序：未用 → 已填入 → 已登录，用过的自动沉底，选中项跟着走。

## 支持的粘贴格式

| 格式 | 例子 |
|---|---|
| 中文标签 | `账号：alice@example.com` + `密码：P@ssw0rd` + `2FA密钥：jbsw y3dp ehpk 3pxp` |
| 英文标签 | `username=alice` / `password=p` / `secret=JBSWY3DPEHPK3PXP`（也认 `2FA:` `otp:` `mfa:`） |
| 分隔符 | `https://x.com----alice----p@ss----JBSWY3DPEHPK3PXP`（`----` / `\|` / Tab / 空格） |
| 单行 / 多行 | `alice@example.com:p@ss`；或账号、密码、密钥各一行按顺序推断 |
| JSON / 数组 | `{"username":"a","password":"p","secret":"JBSW…"}`，数组即队列 |
| URL 查询串 | `account=alice&password=p%40ss`（自动 URL 解码） |
| otpauth | `otpauth://totp/Acme:alice?secret=JBSWY3DPEHPK3PXP&issuer=Acme` |
| 纯密钥 | `JBSW Y3DP EHPK 3PXP`（去空格、纠正 `0/1` 混淆） |

## 安全设计

| 项 | 做法 |
|---|---|
| 存储 | 仅 `chrome.storage.session`，不进磁盘；关闭浏览器即清，也可一键「清除本会话数据」 |
| 明文 | 面板与浮层密码默认打码，点「显示」展开 |
| 站点排除 | 内置银行 / 支付 / 政务 / 税务关键词 + 自定义域名；命中时 content script **完全不挂载** |
| 二次拦截 | 设置变更后，填充入口会重新判断域名 |
| 网络 | 零请求；不 eval、不注入 `<script>`、无第三方依赖 |
| 权限 | 仅 `storage`、`contextMenus`、`clipboardRead` |
| 页面影响 | 只追加 `credkit-` 前缀的浮层节点，不改页面 DOM、不劫持事件、不写全局变量 |

## 自定义格式化

模板占位符 `{user}` `{pass}` `{secret}`（另支持 `{url}` `{otp}`），可配自定义分隔符，内置 7 个预设（`----` / `\|` / Tab / 逗号 / 冒号 / 空格 / 换行），空字段自动去掉多余分隔符。

![高级设置](docs/screenshots/popup-advanced.jpg)

## 验证

```powershell
node tests\run.js
```

179 项断言：Base32、HMAC-SHA1、TOTP（RFC 6238 六组向量）、23 组粘贴矩阵、队列切分、自定义格式化、字段填充逻辑（最小 DOM 桩）、站点排除判定。

## 已知限制

| 项 | 说明 |
|---|---|
| 权限提示 | content script 匹配全站，安装时显示「读取和更改您在所有网站上的数据」——填充功能的前提 |
| 排除误伤 | 关键词匹配域名，`mybank-demo.com` 也会被跳过；可关开关只留自定义列表 |
| 队列存活 | 只在当前浏览器会话内保留 |
| 登录标记 | 靠「填充后 6 秒内页面跳转」推断，不代表服务端真的登录成功 |
| 桩测试边界 | `tests/dom.js` 验证逻辑路径，真实站点布局仍需浏览器内验证 |
| 受限页面 | `chrome://`、扩展商店无法注入，面板会提示「本页不可填」 |

## 目录

```
manifest.json      MV3 清单
src/lib/           Base32 / HMAC-SHA1 / TOTP / 解析器 / 站点排除（UMD，Node 可测）
src/content/       字段嗅探填充、浮层、入口
src/popup/         工具栏面板
src/background.js  右键菜单、frame 身份、session 权限
docs/              界面预览页与截图
icons/             16 / 32 / 48 / 128
tools/             图标生成脚本（Pillow）
tests/             Node 测试与本地登录页
```

## License

[MIT](LICENSE) © 2026 [悠纪互联](https://yukinoo.com)
