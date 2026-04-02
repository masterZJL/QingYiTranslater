// popup.js - 设置页面逻辑

document.addEventListener('DOMContentLoaded', () => {
  const elements = {
    apiProvider: document.getElementById('apiProvider'),
    deeplApiKey: document.getElementById('deeplApiKey'),
    deeplKeyGroup: document.getElementById('deeplKeyGroup'),
    sourceLang: document.getElementById('sourceLang'),
    targetLang: document.getElementById('targetLang'),
    theme: document.getElementById('theme'),
    fontSize: document.getElementById('fontSize'),
    enabled: document.getElementById('enabled'),
    historyEnabled: document.getElementById('historyEnabled'),
    saveBtn: document.getElementById('saveBtn'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    historyList: document.getElementById('historyList'),
  };

  // Tab 切换
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');

      // 切换到历史记录时加载数据
      if (btn.dataset.tab === 'history') {
        loadHistory();
      }
    });
  });

  // API Provider 切换时显示/隐藏 DeepL Key 输入框
  elements.apiProvider.addEventListener('change', () => {
    elements.deeplKeyGroup.style.display =
      elements.apiProvider.value === 'deepl' ? 'block' : 'none';
  });

  // 加载设置
  loadSettings();

  // 保存设置
  elements.saveBtn.addEventListener('click', saveSettings);

  // 清除历史
  elements.clearHistoryBtn.addEventListener('click', clearHistory);

  function loadSettings() {
    chrome.storage.local.get('settings', (data) => {
      const s = data.settings || {};
      elements.apiProvider.value = s.apiProvider || 'google';
      elements.deeplApiKey.value = s.deeplApiKey || '';
      elements.sourceLang.value = s.sourceLang || 'auto';
      elements.targetLang.value = s.targetLang || 'zh-CN';
      elements.theme.value = s.theme || 'auto';
      elements.fontSize.value = s.fontSize || 14;
      elements.enabled.checked = s.enabled !== false;
      elements.historyEnabled.checked = s.historyEnabled !== false;

      // 触发 provider 切换
      elements.deeplKeyGroup.style.display =
        elements.apiProvider.value === 'deepl' ? 'block' : 'none';
    });
  }

  function saveSettings() {
    const settings = {
      apiProvider: elements.apiProvider.value,
      deeplApiKey: elements.deeplApiKey.value.trim(),
      sourceLang: elements.sourceLang.value,
      targetLang: elements.targetLang.value,
      theme: elements.theme.value,
      fontSize: parseInt(elements.fontSize.value) || 14,
      enabled: elements.enabled.checked,
      historyEnabled: elements.historyEnabled.checked,
    };

    chrome.storage.local.set({ settings }, () => {
      // 保存成功反馈
      const btn = elements.saveBtn;
      const originalText = btn.textContent;
      btn.textContent = '✓ 已保存';
      btn.style.background = '#4caf50';
      setTimeout(() => {
        btn.textContent = originalText;
        btn.style.background = '';
      }, 1500);
    });
  }

  function loadHistory() {
    chrome.storage.local.get('history', (data) => {
      const history = data.history || [];
      if (history.length === 0) {
        elements.historyList.innerHTML = '<div class="empty-state">暂无翻译记录</div>';
        return;
      }

      elements.historyList.innerHTML = history.map(item => {
        const time = new Date(item.timestamp);
        const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${time.getHours().toString().padStart(2, '0')}:${time.getMinutes().toString().padStart(2, '0')}`;
        return `
          <div class="history-item">
            <div class="history-source" title="${escapeHtml(item.text)}">${escapeHtml(item.text)}</div>
            <div class="history-result" title="${escapeHtml(item.translation)}">${escapeHtml(item.translation)}</div>
            <div class="history-meta">${item.from || 'auto'} → ${item.to || 'zh-CN'} · ${timeStr}</div>
          </div>
        `;
      }).join('');
    });
  }

  function clearHistory() {
    if (!confirm('确定要清除所有翻译记录吗？')) return;
    chrome.storage.local.set({ history: [] }, () => {
      elements.historyList.innerHTML = '<div class="empty-state">暂无翻译记录</div>';
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
});
