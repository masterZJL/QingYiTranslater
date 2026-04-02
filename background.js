// background.js - Service Worker

// 默认设置
const DEFAULT_SETTINGS = {
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  apiProvider: 'google',  // google | mymemory | deepl
  deeplApiKey: '',
  fontSize: 14,
  theme: 'auto',  // auto | light | dark
  enabled: true,
  historyEnabled: true,
  maxHistory: 100,
  shortcutEnabled: true,
};

// 安装时初始化设置
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get('settings', (data) => {
    if (!data.settings) {
      chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
    }
  });
  chrome.storage.local.get('history', (data) => {
    if (!data.history) {
      chrome.storage.local.set({ history: [] });
    }
  });
});

// 监听来自 content script 的翻译请求
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'translate') {
    handleTranslate(message.text, message.from, message.to, message.provider, message.apiKey)
      .then(result => sendResponse({ success: true, data: result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // 保持消息通道开放以支持异步响应
  }

  if (message.type === 'getSettings') {
    chrome.storage.local.get('settings', (data) => {
      sendResponse(data.settings || DEFAULT_SETTINGS);
    });
    return true;
  }

  if (message.type === 'saveSettings') {
    chrome.storage.local.set({ settings: message.settings }, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.type === 'addHistory') {
    chrome.storage.local.get(['settings', 'history'], (data) => {
      const settings = data.settings || DEFAULT_SETTINGS;
      if (!settings.historyEnabled) {
        sendResponse({ success: true });
        return;
      }
      const history = data.history || [];
      const entry = {
        id: Date.now(),
        text: message.text,
        translation: message.translation,
        from: message.from,
        to: message.to,
        timestamp: new Date().toISOString(),
      };
      history.unshift(entry);
      // 限制历史记录数量
      const maxHistory = settings.maxHistory || 100;
      if (history.length > maxHistory) {
        history.length = maxHistory;
      }
      chrome.storage.local.set({ history }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.type === 'getHistory') {
    chrome.storage.local.get('history', (data) => {
      sendResponse(data.history || []);
    });
    return true;
  }

  if (message.type === 'clearHistory') {
    chrome.storage.local.set({ history: [] }, () => {
      sendResponse({ success: true });
    });
    return true;
  }
});

// 翻译处理
async function handleTranslate(text, from, to, provider, apiKey) {
  switch (provider) {
    case 'google':
      return translateGoogle(text, from, to);
    case 'mymemory':
      return translateMyMemory(text, from, to);
    case 'deepl':
      return translateDeepL(text, from, to, apiKey);
    default:
      return translateGoogle(text, from, to);
  }
}

// Google 翻译（使用免费接口）
async function translateGoogle(text, from, to) {
  const langPair = from === 'auto' ? `${to}` : `${from}|${to}`;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&dt=rm&dt=bd&q=${encodeURIComponent(text)}`;

  const response = await fetch(url);
  if (!response.ok) throw new Error('Google 翻译请求失败');

  const data = await response.json();

  // 解析翻译结果
  let translatedText = '';
  let detectedLang = '';

  if (data[0]) {
    for (const segment of data[0]) {
      if (segment[0]) {
        translatedText += segment[0];
      }
    }
  }

  // 检测到的语言
  if (data[2]) {
    detectedLang = data[2];
  }

  // 提取词典释义
  const definitions = [];
  if (data[1] && Array.isArray(data[1])) {
    for (const entry of data[1]) {
      if (entry && entry[1] && entry[2]) {
        definitions.push({
          pos: entry[0] || '',
          entry: entry[1],
          reverse: entry[2],
        });
      }
    }
  }

  return {
    translatedText,
    detectedLang,
    definitions,
    raw: data,
  };
}

// MyMemory 翻译
async function translateMyMemory(text, from, to) {
  const langPair = from === 'auto' ? `en|${to}` : `${from}|${to}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${langPair}`;

  const response = await fetch(url);
  if (!response.ok) throw new Error('MyMemory 翻译请求失败');

  const data = await response.json();

  return {
    translatedText: data.responseData.translatedText,
    detectedLang: from === 'auto' ? 'en' : from,
    definitions: [],
    raw: data,
  };
}

// DeepL 翻译
async function translateDeepL(text, from, to, apiKey) {
  if (!apiKey) throw new Error('请先在设置中配置 DeepL API Key');

  const url = 'https://api-free.deepl.com/v2/translate';
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: `text=${encodeURIComponent(text)}&source_lang=${from === 'auto' ? '' : from}&target_lang=${to}`,
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.message || 'DeepL 翻译请求失败');
  }

  const data = await response.json();

  return {
    translatedText: data.translations?.[0]?.text || '',
    detectedLang: data.translations?.[0]?.detected_source_language || from,
    definitions: [],
    raw: data,
  };
}
