// content.js - 划词翻译内容脚本

(function () {
  'use strict';

  // 防止重复注入
  if (window.__translateExtensionInjected) return;
  window.__translateExtensionInjected = true;

  let settings = {};
  let popup = null;
  let copyToast = null;
  let currentTranslation = null;
  let isPopupVisible = false;
  let hideTimer = null;

  // 初始化：获取设置
  async function init() {
    try {
      settings = await sendMessage({ type: 'getSettings' });
    } catch {
      settings = {};
    }
    bindEvents();
  }

  // 向 background 发送消息
  function sendMessage(msg) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(msg, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    });
  }

  // 检测是否是暗色页面
  function isDarkPage() {
    if (settings.theme === 'light') return false;
    if (settings.theme === 'dark') return true;
    // auto 模式：检测页面背景色
    const bgColor = getComputedStyle(document.documentElement).backgroundColor;
    if (!bgColor) return false;
    const match = bgColor.match(/\d+/g);
    if (!match || match.length < 3) return false;
    const [r, g, b] = match.map(Number);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  }

  // 获取当前主题 class
  function getThemeClass() {
    return isDarkPage() ? 'theme-dark' : 'theme-light';
  }

  // 语言代码转显示名
  function langDisplayName(code) {
    const map = {
      'auto': '自动检测',
      'zh-CN': '中文',
      'zh-TW': '繁中',
      'en': '英语',
      'ja': '日语',
      'ko': '韩语',
      'fr': '法语',
      'de': '德语',
      'es': '西班牙语',
      'pt': '葡萄牙语',
      'ru': '俄语',
      'it': '意大利语',
      'ar': '阿拉伯语',
      'th': '泰语',
      'vi': '越南语',
      'id': '印尼语',
      'nl': '荷兰语',
      'pl': '波兰语',
      'tr': '土耳其语',
      'sv': '瑞典语',
      'da': '丹麦语',
      'fi': '芬兰语',
      'nb': '挪威语',
      'cs': '捷克语',
      'el': '希腊语',
      'he': '希伯来语',
      'hi': '印地语',
      'hu': '匈牙利语',
      'ro': '罗马尼亚语',
      'sk': '斯洛伐克语',
      'uk': '乌克兰语',
    };
    return map[code] || code;
  }

  // 创建弹出框 DOM
  function createPopup() {
    if (popup) return popup;

    popup = document.createElement('div');
    popup.className = `translate-popup ${getThemeClass()}`;
    popup.innerHTML = `
      <div class="popup-header">
        <span class="lang-badge source-lang"></span>
        <span class="lang-arrow">→</span>
        <span class="lang-badge target-lang"></span>
        <button class="close-btn" title="关闭">✕</button>
      </div>
      <div class="source-text"></div>
      <div class="result-area">
        <div class="loading" style="display:none;">
          <div class="spinner"></div>
          <span>翻译中...</span>
        </div>
        <div class="result-text"></div>
        <div class="definitions"></div>
        <div class="error-msg" style="display:none;"></div>
      </div>
      <div class="popup-footer">
        <button class="action-btn copy-btn" title="复制翻译">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          复制
        </button>
        <button class="action-btn swap-btn" title="互换语言并翻译">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          换译
        </button>
        <button class="action-btn tts-btn" title="朗读翻译">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
          朗读
        </button>
      </div>
    `;

    // 关闭按钮
    popup.querySelector('.close-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      hidePopup();
    });

    // 复制按钮
    popup.querySelector('.copy-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      copyTranslation();
    });

    // 换译按钮
    popup.querySelector('.swap-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      swapAndTranslate();
    });

    // 朗读按钮
    popup.querySelector('.tts-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      speakTranslation();
    });

    // 阻止弹出框内的选择事件冒泡
    popup.addEventListener('mouseup', (e) => e.stopPropagation());
    popup.addEventListener('mousedown', (e) => e.stopPropagation());

    document.body.appendChild(popup);
    return popup;
  }

  // 创建复制提示
  function createCopyToast() {
    if (copyToast) return copyToast;
    copyToast = document.createElement('div');
    copyToast.className = `copy-toast ${getThemeClass()}`;
    copyToast.textContent = '已复制到剪贴板';
    document.body.appendChild(copyToast);
    return copyToast;
  }

  // 显示弹出框
  function showPopup(x, y) {
    const el = createPopup();
    el.className = `translate-popup ${getThemeClass()}`;

    // 先显示以获取尺寸
    el.style.visibility = 'hidden';
    el.style.display = 'block';
    el.classList.add('visible');

    const rect = el.getBoundingClientRect();
    const padding = 12;

    // 计算位置，确保不超出视口
    let left = x;
    let top = y + padding;

    if (left + rect.width > window.innerWidth - padding) {
      left = window.innerWidth - rect.width - padding;
    }
    if (left < padding) left = padding;
    if (top + rect.height > window.innerHeight - padding) {
      top = y - rect.height - padding;
    }
    if (top < padding) top = padding;

    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.visibility = 'visible';

    isPopupVisible = true;
  }

  // 隐藏弹出框
  function hidePopup() {
    if (popup) {
      popup.classList.remove('visible');
      setTimeout(() => {
        if (popup && !popup.classList.contains('visible')) {
          popup.style.display = 'none';
        }
      }, 200);
    }
    isPopupVisible = false;
    currentTranslation = null;
  }

  // 显示加载状态
  function showLoading(text) {
    if (!popup) return;
    popup.querySelector('.source-text').textContent = text;
    popup.querySelector('.loading').style.display = 'flex';
    popup.querySelector('.result-text').style.display = 'none';
    popup.querySelector('.definitions').style.display = 'none';
    popup.querySelector('.error-msg').style.display = 'none';
    popup.querySelector('.popup-footer').style.display = 'none';
  }

  // 显示翻译结果
  function showResult(data, sourceText, fromLang, toLang) {
    if (!popup) return;

    popup.querySelector('.loading').style.display = 'none';
    popup.querySelector('.popup-footer').style.display = 'flex';

    // 更新语言标签
    const detectedLang = data.detectedLang || fromLang;
    popup.querySelector('.source-lang').textContent = langDisplayName(detectedLang);
    popup.querySelector('.target-lang').textContent = langDisplayName(toLang);

    // 显示原文
    popup.querySelector('.source-text').textContent = sourceText;

    // 显示翻译
    const resultEl = popup.querySelector('.result-text');
    resultEl.textContent = data.translatedText;
    resultEl.style.display = 'block';

    // 显示词典释义
    const defEl = popup.querySelector('.definitions');
    if (data.definitions && data.definitions.length > 0) {
      defEl.style.display = 'block';
      defEl.innerHTML = data.definitions.map(def => `
        <div class="def-item">
          <div class="def-pos">${def.pos}</div>
          <div class="def-entry">${def.entry}</div>
          ${def.reverse ? `<div class="def-reverse">${def.reverse}</div>` : ''}
        </div>
      `).join('');
    } else {
      defEl.style.display = 'none';
    }

    // 保存当前翻译信息
    currentTranslation = {
      sourceText,
      translatedText: data.translatedText,
      fromLang: detectedLang,
      toLang,
    };

    // 记录历史
    sendMessage({
      type: 'addHistory',
      text: sourceText,
      translation: data.translatedText,
      from: detectedLang,
      to: toLang,
    }).catch(() => {});
  }

  // 显示错误
  function showError(msg) {
    if (!popup) return;
    popup.querySelector('.loading').style.display = 'none';
    popup.querySelector('.result-text').style.display = 'none';
    popup.querySelector('.definitions').style.display = 'none';
    popup.querySelector('.popup-footer').style.display = 'none';
    const errEl = popup.querySelector('.error-msg');
    errEl.textContent = msg;
    errEl.style.display = 'block';
  }

  // 执行翻译
  async function doTranslate(text, from, to) {
    showLoading(text);

    try {
      // 刷新设置
      settings = await sendMessage({ type: 'getSettings' });

      const provider = settings.apiProvider || 'google';
      const apiKey = settings.deeplApiKey || '';

      const result = await sendMessage({
        type: 'translate',
        text,
        from: from || settings.sourceLang || 'auto',
        to: to || settings.targetLang || 'zh-CN',
        provider,
        apiKey,
      });

      if (result.success) {
        showResult(result.data, text, from || settings.sourceLang, to || settings.targetLang);
      } else {
        showError(result.error || '翻译失败，请稍后重试');
      }
    } catch (err) {
      showError('翻译请求失败: ' + err.message);
    }
  }

  // 复制翻译结果
  function copyTranslation() {
    if (!currentTranslation) return;
    const text = currentTranslation.translatedText;
    navigator.clipboard.writeText(text).then(() => {
      const toast = createCopyToast();
      toast.className = `copy-toast ${getThemeClass()} show`;
      const rect = popup.getBoundingClientRect();
      toast.style.left = rect.left + rect.width / 2 - 50 + 'px';
      toast.style.top = rect.top - 36 + 'px';
      setTimeout(() => toast.classList.remove('show'), 1500);
    }).catch(() => {
      // fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    });
  }

  // 互换语言并翻译
  async function swapAndTranslate() {
    if (!currentTranslation) return;
    const { sourceText, fromLang, toLang } = currentTranslation;
    hidePopup();
    // 短暂延迟后用翻译结果作为新的源文本
    setTimeout(() => {
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
      doTranslate(currentTranslation.translatedText, toLang, fromLang);
      // 显示弹出框在页面中央
      showPopup(window.innerWidth / 2 - 100, window.innerHeight / 2 - 50);
    }, 250);
  }

  // 朗读翻译
  function speakTranslation() {
    if (!currentTranslation) return;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentTranslation.translatedText);
      utterance.lang = currentTranslation.toLang;
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  }

  // 获取选中文本
  function getSelectedText() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return '';
    const text = sel.toString().trim();
    // 过滤过长的文本
    if (text.length > 5000) return '';
    return text;
  }

  // 获取选区的位置
  function getSelectionPosition() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.bottom,
    };
  }

  // 绑定事件
  function bindEvents() {
    // 鼠标释放时检测选中文本
    document.addEventListener('mouseup', (e) => {
      // 忽略在弹出框内的事件
      if (e.target.closest('.translate-popup')) return;

      // 清除之前的定时器
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }

      // 延迟检测，等待选择完成
      setTimeout(() => {
        const text = getSelectedText();
        if (!text) {
          // 没有选中文本，延迟隐藏
          hideTimer = setTimeout(() => {
            if (!getSelectedText()) hidePopup();
          }, 300);
          return;
        }

        // 检查是否启用
        if (settings.enabled === false) return;

        const pos = getSelectionPosition();
        if (!pos) return;

        showPopup(pos.x, pos.y);
        doTranslate(text);
      }, 150);
    });

    // 点击空白处关闭
    document.addEventListener('mousedown', (e) => {
      if (e.target.closest('.translate-popup')) return;
      hideTimer = setTimeout(() => {
        if (!getSelectedText()) hidePopup();
      }, 200);
    });

    // ESC 关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isPopupVisible) {
        hidePopup();
      }
    });

    // 监听设置变化
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.settings) {
        settings = changes.settings.newValue || {};
        // 更新弹出框主题
        if (popup) {
          popup.className = `translate-popup ${getThemeClass()} visible`;
        }
      }
    });
  }

  // 启动
  init();
})();
