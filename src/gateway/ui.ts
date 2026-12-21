export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="zh-HK">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WS-Connector · 多帳號 WhatsApp 控制台</title>
  <script src="https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js"></script>
  <style>
    :root {
      --bg: #0b1120;
      --panel: #111827;
      --panel-2: #1e293b;
      --border: #283548;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #22c55e;
      --accent-hover: #16a34a;
      --warn: #f59e0b;
      --danger: #ef4444;
      --info: #38bdf8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
      background: radial-gradient(circle at top, #132038 0%, var(--bg) 60%);
      color: var(--text);
      min-height: 100vh;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 24px;
      background: rgba(17, 24, 39, 0.85);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 18px;
    }
    .brand-dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 10px var(--accent);
    }
    .status-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--panel-2);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 12px;
      font-weight: 600;
    }
    .pill.ok { color: #86efac; border-color: rgba(34,197,94,0.4); background: rgba(34,197,94,0.12); }
    .pill.warn { color: #fcd34d; border-color: rgba(245,158,11,0.4); background: rgba(245,158,11,0.12); }
    .pill.err { color: #fca5a5; border-color: rgba(239,68,68,0.4); background: rgba(239,68,68,0.12); }

    main {
      max-width: 1240px;
      margin: 24px auto;
      padding: 0 20px 48px;
    }
    .auth-box {
      max-width: 460px;
      margin: 80px auto;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 28px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.4);
    }
    .auth-box h2 { margin: 0 0 8px; font-size: 20px; }
    .auth-box p { margin: 0 0 18px; color: var(--muted); font-size: 14px; line-height: 1.5; }

    .grid {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 20px;
    }
    @media (max-width: 920px) {
      .grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 20px;
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 16px;
    }
    .card-header h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 650;
    }
    label {
      display: block;
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 6px;
    }
    input, select, textarea {
      width: 100%;
      padding: 9px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: #0f172a;
      color: var(--text);
      font-size: 14px;
      outline: none;
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--info);
    }
    textarea { resize: vertical; min-height: 76px; font-family: inherit; }

    .row { display: flex; gap: 10px; flex-wrap: wrap; }
    .row > * { flex: 1; min-width: 140px; }

    button {
      cursor: pointer;
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 9px 14px;
      font-size: 13px;
      font-weight: 600;
      color: #fff;
      background: var(--accent);
      transition: 0.15s ease;
    }
    button:hover { background: var(--accent-hover); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.secondary {
      background: var(--panel-2);
      border-color: var(--border);
      color: var(--text);
    }
    button.secondary:hover { background: #273549; }
    button.danger {
      background: rgba(239, 68, 68, 0.16);
      border-color: rgba(239, 68, 68, 0.4);
      color: #fca5a5;
    }
    button.danger:hover { background: rgba(239, 68, 68, 0.28); }
    button.sm { padding: 5px 10px; font-size: 12px; }

    .account-list { display: flex; flex-direction: column; gap: 10px; }
    .account-item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px;
      border-radius: 10px;
      background: #0f172a;
      border: 1px solid var(--border);
    }
    .account-meta { display: flex; flex-direction: column; gap: 4px; }
    .account-title { font-weight: 650; font-size: 15px; display: flex; align-items: center; gap: 8px; }
    .account-sub { font-size: 12px; color: var(--muted); }
    .account-actions { display: flex; gap: 6px; flex-wrap: wrap; }

    .qr-modal {
      margin-top: 16px;
      padding: 18px;
      border-radius: 12px;
      background: #0f172a;
      border: 1px dashed var(--info);
      text-align: center;
    }
    .qr-canvas-wrap {
      display: inline-block;
      background: #ffffff;
      padding: 14px;
      border-radius: 12px;
      margin: 10px 0;
    }
    .log-box {
      background: #070b14;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      height: 330px;
      overflow-y: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.55;
    }
    .log-entry {
      padding: 6px 0;
      border-bottom: 1px solid rgba(40,53,72,0.5);
      word-break: break-all;
    }
    .log-time { color: var(--muted); margin-right: 8px; }
    .log-tag { font-weight: 700; margin-right: 8px; }
    .tag-in { color: #38bdf8; }
    .tag-out { color: #4ade80; }
    .tag-sys { color: #fbbf24; }
    .hidden { display: none !important; }
    .toast {
      margin-top: 10px;
      font-size: 13px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span class="brand-dot"></span>
      <span>WS-Connector 控制台</span>
    </div>
    <div id="statusBar" class="status-bar hidden">
      <span id="containerPill" class="pill">Container: 檢查中</span>
      <span id="wsPill" class="pill">WS: 未連線</span>
      <button class="secondary sm" onclick="refreshAll()">重新整理</button>
      <button class="danger sm" onclick="logoutToken()">登出</button>
    </div>
  </header>

  <!-- Unlock Screen -->
  <div id="authSection" class="auth-box">
    <h2>輸入 API Token 解鎖</h2>
    <p>Token 只會儲存在你瀏覽器本地，所有 QR Code 均在瀏覽器本地繪製，不會傳送至第三方伺服器。</p>
    <form onsubmit="handleUnlock(event)">
      <div style="margin-bottom: 14px;">
        <label for="tokenInput">Bearer API_TOKEN</label>
        <input id="tokenInput" type="password" placeholder="wsa_..." required autocomplete="current-password" />
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
        <label style="display:flex; align-items:center; gap:6px; margin:0; cursor:pointer;">
          <input id="rememberCheck" type="checkbox" style="width:auto;" checked />
          記住在此瀏覽器
        </label>
        <button type="submit" id="unlockBtn">連線解鎖</button>
      </div>
      <div id="authError" class="toast" style="color:#fca5a5;"></div>
    </form>
  </div>

  <!-- Main Dashboard -->
  <main id="appSection" class="hidden">
    <div class="grid">
      <!-- Left Column: Accounts & QR -->
      <div>
        <div class="card">
          <div class="card-header">
            <h3>新增 / 綁定 WhatsApp 帳號</h3>
          </div>
          <form onsubmit="handleAddAccount(event)">
            <div class="row" style="margin-bottom: 12px;">
              <div>
                <label>帳號 ID（小寫英文/數字，例如 personal、work）</label>
                <input id="newAccId" type="text" pattern="[a-z0-9_-]{1,32}" placeholder="personal" required />
              </div>
              <div>
                <label>顯示名稱（選填）</label>
                <input id="newAccLabel" type="text" placeholder="個人 WhatsApp" />
              </div>
            </div>
            <button type="submit" id="addAccBtn">+ 建立並產生 QR Code</button>
            <span id="addAccHint" class="toast" style="margin-left:10px;"></span>
          </form>

          <!-- QR Pairing Box -->
          <div id="qrBox" class="qr-modal hidden">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong id="qrTitle">請用手機 WhatsApp 掃描 QR Code</strong>
              <button class="secondary sm" onclick="closeQrBox()">關閉</button>
            </div>
            <p style="font-size:12px; color:var(--muted); margin:6px 0;">
              打開手機 WhatsApp → 設定 → 已連結裝置 → 連結裝置
            </p>
            <div class="qr-canvas-wrap">
              <canvas id="qrCanvas"></canvas>
            </div>
            <div id="qrStatusText" style="font-size:13px; color:#fcd34d;">等待 QR Code 產生中...</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>已註冊帳號清單</h3>
            <span id="accCount" style="font-size:12px; color:var(--muted);">0 個帳號</span>
          </div>
          <div id="accountList" class="account-list">
            <div style="color:var(--muted); font-size:13px;">載入中...</div>
          </div>
        </div>
      </div>

      <!-- Right Column: Send Message & Live Stream -->
      <div>
        <div class="card">
          <div class="card-header">
            <h3>測試發送訊息</h3>
          </div>
          <form onsubmit="handleSendMessage(event)">
            <div class="row" style="margin-bottom: 10px;">
              <div>
                <label>發送帳號</label>
                <select id="sendAccountSelect" required>
                  <option value="">-- 請先連線帳號 --</option>
                </select>
              </div>
              <div>
                <label>收件人電話（含國碼，例如 85291234567）或 JID</label>
                <input id="sendTo" type="text" placeholder="85291234567" required />
              </div>
            </div>
            <div style="margin-bottom: 10px;">
              <label>訊息內容</label>
              <textarea id="sendText" placeholder="輸入測試訊息..."></textarea>
            </div>
            <div style="margin-bottom: 12px;">
              <label>多媒體 URL（選填，圖片/文件直連網址）</label>
              <input id="sendMediaUrl" type="url" placeholder="https://..." />
            </div>
            <button type="submit" id="sendBtn">發送 WhatsApp 訊息</button>
            <span id="sendFeedback" class="toast" style="margin-left:10px;"></span>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <h3>即時 WebSocket 事件 & 訊息紀錄</h3>
            <div style="display:flex; gap:6px;">
              <button class="secondary sm" onclick="loadHistoryForSelected()">載入歷史</button>
              <button class="secondary sm" onclick="clearLogs()">清空畫面</button>
            </div>
          </div>
          <div id="logBox" class="log-box"></div>
        </div>
      </div>
    </div>
  </main>

  <script>
    let apiToken = localStorage.getItem('ws_connector_token') || sessionStorage.getItem('ws_connector_token') || '';
    let ws = null;
    let qrPollTimer = null;
    let activeQrAccount = null;

    function statusBadge(status) {
      const map = {
        connected: ['ok', '已連線'],
        qr_required: ['warn', '等待掃碼'],
        connecting: ['warn', '連線中'],
        disconnected: ['err', '已斷線'],
        logged_out: ['err', '已登出'],
      };
      const [cls, text] = map[status] || ['', status];
      return '<span class="pill ' + cls + '">' + escapeHtml(text) + '</span>';
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function appendLog(tagClass, tagText, message) {
      const box = document.getElementById('logBox');
      const div = document.createElement('div');
      div.className = 'log-entry';
      const time = new Date().toLocaleTimeString('zh-HK', { hour12: false });
      div.innerHTML =
        '<span class="log-time">' + time + '</span>' +
        '<span class="log-tag ' + tagClass + '">[' + escapeHtml(tagText) + ']</span>' +
        '<span>' + escapeHtml(message) + '</span>';
      box.prepend(div);
    }

    function clearLogs() {
      document.getElementById('logBox').innerHTML = '';
    }

    async function apiFetch(path, options = {}) {
      const headers = Object.assign(
        { Authorization: 'Bearer ' + apiToken },
        options.body ? { 'Content-Type': 'application/json' } : {},
        options.headers || {}
      );
      const res = await fetch(path, Object.assign({}, options, { headers }));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || ('HTTP ' + res.status));
      }
      return data;
    }

    async function handleUnlock(e) {
      e.preventDefault();
      const input = document.getElementById('tokenInput').value.trim();
      const remember = document.getElementById('rememberCheck').checked;
      const errEl = document.getElementById('authError');
      const btn = document.getElementById('unlockBtn');
      errEl.textContent = '';
      btn.disabled = true;
      btn.textContent = '驗證中...';

      apiToken = input;
      try {
        await apiFetch('/health');
        if (remember) {
          localStorage.setItem('ws_connector_token', apiToken);
        } else {
          sessionStorage.setItem('ws_connector_token', apiToken);
        }
        enterApp();
      } catch (err) {
        apiToken = '';
        errEl.textContent = '驗證失敗：' + err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = '連線解鎖';
      }
    }

    function logoutToken() {
      apiToken = '';
      localStorage.removeItem('ws_connector_token');
      sessionStorage.removeItem('ws_connector_token');
      if (ws) { ws.close(); ws = null; }
      closeQrBox();
      document.getElementById('appSection').classList.add('hidden');
      document.getElementById('statusBar').classList.add('hidden');
      document.getElementById('authSection').classList.remove('hidden');
    }

    function enterApp() {
      document.getElementById('authSection').classList.add('hidden');
      document.getElementById('appSection').classList.remove('hidden');
      document.getElementById('statusBar').classList.remove('hidden');
      refreshAll();
      connectWebSocket();
    }

    async function refreshAll() {
      try {
        const health = await apiFetch('/health');
        const cStatus = health.containerState?.status || 'unknown';
        const pill = document.getElementById('containerPill');
        pill.textContent = 'Container: ' + cStatus;
        pill.className = 'pill ' + (cStatus === 'running' || cStatus === 'healthy' ? 'ok' : 'warn');
        renderAccounts(health.accounts || []);
      } catch (err) {
        appendLog('tag-sys', 'ERROR', '讀取狀態失敗: ' + err.message);
      }
    }

    function renderAccounts(accounts) {
      document.getElementById('accCount').textContent = accounts.length + ' 個帳號';
      const list = document.getElementById('accountList');
      const select = document.getElementById('sendAccountSelect');
      const prevSelected = select.value;

      if (accounts.length === 0) {
        list.innerHTML = '<div style="color:var(--muted); font-size:13px;">尚未綁定任何 WhatsApp 帳號，請在上方新增。</div>';
        select.innerHTML = '<option value="">-- 尚無帳號 --</option>';
        return;
      }

      list.innerHTML = accounts.map(acc => {
        const phone = acc.phone_number ? ('+' + acc.phone_number) : '尚未配對號碼';
        const label = acc.label ? (' · ' + acc.label) : '';
        return (
          '<div class="account-item">' +
            '<div class="account-meta">' +
              '<div class="account-title">' +
                '<span>' + escapeHtml(acc.id + label) + '</span>' +
                statusBadge(acc.status) +
              '</div>' +
              '<div class="account-sub">' + escapeHtml(phone) + '</div>' +
            '</div>' +
            '<div class="account-actions">' +
              (acc.status !== 'connected'
                ? '<button class="secondary sm" onclick="openQrForAccount(\\'' + escapeHtml(acc.id) + '\\')">顯示 QR</button>'
                : '') +
              '<button class="secondary sm" onclick="reconnectAccount(\\'' + escapeHtml(acc.id) + '\\')">重連</button>' +
              '<button class="danger sm" onclick="deleteAccount(\\'' + escapeHtml(acc.id) + '\\')">刪除/登出</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');

      select.innerHTML = accounts.map(acc =>
        '<option value="' + escapeHtml(acc.id) + '">' +
        escapeHtml(acc.id + (acc.phone_number ? ' (+' + acc.phone_number + ')' : ' [' + acc.status + ']')) +
        '</option>'
      ).join('');

      if (prevSelected && accounts.some(a => a.id === prevSelected)) {
        select.value = prevSelected;
      }
    }

    async function handleAddAccount(e) {
      e.preventDefault();
      const id = document.getElementById('newAccId').value.trim().toLowerCase();
      const label = document.getElementById('newAccLabel').value.trim();
      const btn = document.getElementById('addAccBtn');
      const hint = document.getElementById('addAccHint');

      btn.disabled = true;
      hint.textContent = '正在喚醒 Container 並初始化 Baileys（首次約需 5–12 秒）...';
      openQrBoxUI(id);

      try {
        await apiFetch('/accounts', {
          method: 'POST',
          body: JSON.stringify({ id, label: label || undefined }),
        });
        hint.textContent = '已啟動配對，正在等待 QR Code...';
        document.getElementById('newAccId').value = '';
        document.getElementById('newAccLabel').value = '';
        await refreshAll();
        startQrPolling(id);
      } catch (err) {
        hint.textContent = '建立失敗：' + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    function openQrBoxUI(accountId) {
      activeQrAccount = accountId;
      document.getElementById('qrBox').classList.remove('hidden');
      document.getElementById('qrTitle').textContent = '掃描 QR Code 綁定帳號：' + accountId;
      document.getElementById('qrStatusText').textContent = '正在等待 WhatsApp 伺服器回傳 QR Code...';
      const canvas = document.getElementById('qrCanvas');
      const ctx = canvas.getContext('2d');
      canvas.width = 220;
      canvas.height = 220;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 220, 220);
    }

    function openQrForAccount(accountId) {
      openQrBoxUI(accountId);
      startQrPolling(accountId);
    }

    function closeQrBox() {
      activeQrAccount = null;
      if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null; }
      document.getElementById('qrBox').classList.add('hidden');
    }

    async function drawQr(qrString) {
      const canvas = document.getElementById('qrCanvas');
      if (window.QRCode && window.QRCode.toCanvas) {
        await window.QRCode.toCanvas(canvas, qrString, { width: 240, margin: 1 });
        document.getElementById('qrStatusText').textContent = '請用手機 WhatsApp 掃描上方 QR Code（每約 20 秒自動刷新）';
      } else {
        document.getElementById('qrStatusText').textContent = 'QR 字串：' + qrString;
      }
    }

    function startQrPolling(accountId) {
      if (qrPollTimer) clearInterval(qrPollTimer);
      const poll = async () => {
        if (activeQrAccount !== accountId) return;
        try {
          const data = await apiFetch('/accounts/' + encodeURIComponent(accountId) + '/qr');
          if (data.qr) {
            await drawQr(data.qr);
          }
        } catch {
          // Check if already connected
          const health = await apiFetch('/health').catch(() => null);
          const acc = (health?.accounts || []).find(a => a.id === accountId);
          if (acc?.status === 'connected') {
            document.getElementById('qrStatusText').textContent = '✅ 綁定成功！已連線。';
            setTimeout(closeQrBox, 1800);
            renderAccounts(health.accounts);
          }
        }
      };
      poll();
      qrPollTimer = setInterval(poll, 3000);
    }

    async function reconnectAccount(accountId) {
      appendLog('tag-sys', accountId, '正在觸發重連...');
      try {
        await apiFetch('/accounts/' + encodeURIComponent(accountId) + '/reconnect', { method: 'POST' });
        await refreshAll();
      } catch (err) {
        appendLog('tag-sys', accountId, '重連失敗: ' + err.message);
      }
    }

    async function deleteAccount(accountId) {
      if (!confirm('確定要登出並刪除帳號 "' + accountId + '" 嗎？')) return;
      try {
        await apiFetch('/accounts/' + encodeURIComponent(accountId), { method: 'DELETE' });
        if (activeQrAccount === accountId) closeQrBox();
        appendLog('tag-sys', accountId, '帳號已登出並移除');
        await refreshAll();
      } catch (err) {
        alert('刪除失敗：' + err.message);
      }
    }

    async function handleSendMessage(e) {
      e.preventDefault();
      const accountId = document.getElementById('sendAccountSelect').value;
      const to = document.getElementById('sendTo').value.trim();
      const text = document.getElementById('sendText').value.trim();
      const mediaUrl = document.getElementById('sendMediaUrl').value.trim();
      const btn = document.getElementById('sendBtn');
      const fb = document.getElementById('sendFeedback');

      if (!accountId) { fb.textContent = '請先選擇帳號'; return; }
      if (!text && !mediaUrl) { fb.textContent = '請輸入文字或 Media URL'; return; }

      btn.disabled = true;
      fb.textContent = '發送中...';
      try {
        const res = await apiFetch('/accounts/' + encodeURIComponent(accountId) + '/messages/send', {
          method: 'POST',
          body: JSON.stringify({
            to,
            text: text || undefined,
            mediaUrl: mediaUrl || undefined,
          }),
        });
        fb.textContent = '✅ 已發送 (' + (res.waMessageId || 'OK') + ')';
        appendLog('tag-out', accountId + ' → ' + to, text || ('[Media] ' + mediaUrl));
        document.getElementById('sendText').value = '';
      } catch (err) {
        fb.textContent = '❌ ' + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    async function loadHistoryForSelected() {
      const accountId = document.getElementById('sendAccountSelect').value;
      if (!accountId) return;
      try {
        const data = await apiFetch('/accounts/' + encodeURIComponent(accountId) + '/messages?limit=20');
        const msgs = data.messages || [];
        if (msgs.length === 0) {
          appendLog('tag-sys', accountId, 'D1 暫無歷史訊息紀錄');
          return;
        }
        for (const m of msgs.reverse()) {
          appendLog(
            m.direction === 'out' ? 'tag-out' : 'tag-in',
            accountId + ' · ' + m.chat_jid,
            (m.text || '') + (m.media_key ? ' [媒體: ' + m.media_key + ']' : '')
          );
        }
      } catch (err) {
        appendLog('tag-sys', 'ERROR', '讀取歷史失敗: ' + err.message);
      }
    }

    function connectWebSocket() {
      if (ws) { try { ws.close(); } catch {} }
      if (!apiToken) return;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = proto + '//' + location.host + '/ws?token=' + encodeURIComponent(apiToken);
      const pill = document.getElementById('wsPill');
      pill.textContent = 'WS: 連線中...';
      pill.className = 'pill warn';

      ws = new WebSocket(url);
      ws.onopen = () => {
        pill.textContent = 'WS: 即時連線中';
        pill.className = 'pill ok';
        appendLog('tag-sys', 'WS', '已連接即時事件串流');
      };
      ws.onmessage = async (ev) => {
        try {
          const event = JSON.parse(ev.data);
          if (event.type === 'connection.update') {
            appendLog('tag-sys', event.accountId, '狀態更新 → ' + event.data.status);
            if (event.data.qr && activeQrAccount === event.accountId) {
              await drawQr(event.data.qr);
            }
            if (event.data.status === 'connected' && activeQrAccount === event.accountId) {
              document.getElementById('qrStatusText').textContent = '✅ 綁定成功！已連線。';
              setTimeout(closeQrBox, 1500);
            }
            refreshAll();
          } else if (event.type === 'message.received') {
            const d = event.data;
            appendLog(
              'tag-in',
              event.accountId + ' ← ' + d.senderJid,
              (d.text || '') + (d.media ? ' [附件: ' + d.media.key + ']' : '')
            );
          } else if (event.type === 'message.ack') {
            appendLog('tag-sys', event.accountId, '訊息狀態 ' + event.data.waMessageId + ' → ' + event.data.status);
          }
        } catch {}
      };
      ws.onclose = () => {
        pill.textContent = 'WS: 已斷線（3秒後重連）';
        pill.className = 'pill err';
        if (apiToken) setTimeout(connectWebSocket, 3000);
      };
    }

    // Auto-unlock if saved token exists
    if (apiToken) {
      document.getElementById('tokenInput').value = apiToken;
      apiFetch('/health')
        .then(() => enterApp())
        .catch(() => { apiToken = ''; });
    }
  </script>
</body>
</html>
`;
