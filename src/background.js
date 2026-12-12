/*!
 * CredKit - MV3 service worker：右键菜单、frame 身份应答、顶层兜底填充。
 */
'use strict';

// storage.session 默认只对扩展页面开放；content script 要写「已用 / 已登录」标记，放开到不受信上下文。
try {
  chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });
} catch (e) { /* 老版本 Chrome 没有该方法 */ }

const MENU_ID = 'credkit-fill';

function ensureMenu() {
  try {
    chrome.contextMenus.removeAll(function () {
      chrome.contextMenus.create({
        id: MENU_ID,
        title: 'CredKit：粘贴并填入本页',
        contexts: ['page', 'editable', 'selection']
      });
    });
  } catch (e) { /* noop */ }
}

chrome.runtime.onInstalled.addListener(ensureMenu);
chrome.runtime.onStartup.addListener(ensureMenu);

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId !== MENU_ID || !tab || tab.id == null) return;
  chrome.tabs.sendMessage(tab.id, { type: 'CREDKIT_OPEN_INPUT' }, function () { void chrome.runtime.lastError; });
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg) return undefined;

  if (msg.type === 'CREDKIT_WHOAMI') {
    sendResponse({
      tabId: sender.tab && sender.tab.id != null ? sender.tab.id : -1,
      frameId: sender.frameId || 0,
      url: sender.tab ? sender.tab.url || '' : ''
    });
    return true;
  }

  if (msg.type === 'CREDKIT_FILL_TAB' && msg.tabId != null && msg.credential) {
    chrome.tabs.sendMessage(msg.tabId, { type: 'CREDKIT_FILL', credential: msg.credential, nonce: msg.nonce }, function () {
      void chrome.runtime.lastError;
    });
    sendResponse({ ok: true });
    return true;
  }

  return undefined;
});
