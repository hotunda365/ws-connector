export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="zh-HK" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ws-connector · WhatsApp Multi-Device Console</title>
  <style>
    :root {
      --topbar-bg: #ffffff;
      --sidebar-bg: #ffffff;
      --canvas-bg: #f3f6f8;
      --card-bg: #ffffff;
      --card-sub-bg: #f8fafc;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --primary: #1f7a96;
      --primary-hover: #176279;
      --nav-active-bg: #d7ebf2;
      --nav-active-text: #0f4c5c;
      --badge-ok-bg: #cffafe;
      --badge-ok-text: #0369a1;
      --badge-warn-bg: #fef3c7;
      --badge-warn-text: #b45309;
      --badge-err-bg: #fee2e2;
      --badge-err-text: #b91c1c;
      --shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
      --modal-backdrop: rgba(15, 23, 42, 0.45);
    }
    [data-theme="dark"] {
      --topbar-bg: #0f172a;
      --sidebar-bg: #0f172a;
      --canvas-bg: #090e1a;
      --card-bg: #111827;
      --card-sub-bg: #1e293b;
      --border: #263248;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --primary: #0ea5e9;
      --primary-hover: #0284c7;
      --nav-active-bg: rgba(14, 165, 233, 0.18);
      --nav-active-text: #7dd3fc;
      --badge-ok-bg: rgba(34, 197, 94, 0.16);
      --badge-ok-text: #86efac;
      --badge-warn-bg: rgba(245, 158, 11, 0.16);
      --badge-warn-text: #fcd34d;
      --badge-err-bg: rgba(239, 68, 68, 0.16);
      --badge-err-text: #fca5a5;
      --shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
      --modal-backdrop: rgba(0, 0, 0, 0.65);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
      background: var(--canvas-bg);
      color: var(--text);
      min-height: 100vh;
    }

    /* Top Header */
    .topbar {
      height: 58px;
      background: var(--topbar-bg);
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 20px;
      position: sticky;
      top: 0;
      z-index: 40;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 750;
      font-size: 18px;
      letter-spacing: -0.3px;
    }
    .brand-logo {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: linear-gradient(135deg, #1f7a96, #38bdf8);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 15px;
    }
    .topbar-right {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .device-pill-wrap {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: var(--card-sub-bg);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 13px;
    }
    .device-pill-wrap select {
      border: none;
      background: transparent;
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      outline: none;
      cursor: pointer;
      padding: 0 4px 0 0;
      width: auto;
    }
    .sel-account {
      font-size: 12.5px;
      color: var(--muted);
      margin-top: 2px;
    }
    .sel-account b {
      color: var(--text);
      font-weight: 600;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #94a3b8;
      display: inline-block;
    }
    .dot.ok { background: #10b981; box-shadow: 0 0 6px rgba(16,185,129,0.6); }
    .dot.warn { background: #f59e0b; }
    .dot.err { background: #ef4444; }

    .icon-btn {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--muted);
      width: 34px;
      height: 34px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
    }
    .icon-btn:hover { background: var(--card-sub-bg); color: var(--text); }

    /* App Shell Layout */
    .shell {
      display: flex;
      min-height: calc(100vh - 58px);
    }
    .sidebar {
      width: 236px;
      flex-shrink: 0;
      background: var(--sidebar-bg);
      border-right: 1px solid var(--border);
      padding: 18px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    @media (max-width: 840px) {
      .shell { flex-direction: column; }
      .sidebar {
        width: 100%;
        border-right: none;
        border-bottom: 1px solid var(--border);
        padding: 10px 12px;
      }
      .nav-group-label { display: none; }
      .nav-list { display: flex; flex-wrap: wrap; gap: 4px; }
    }
    .nav-group { margin-bottom: 18px; }
    .nav-group-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.6px;
      color: var(--muted);
      padding: 0 12px;
      margin-bottom: 6px;
      text-transform: uppercase;
    }
    .nav-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 14px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: var(--text);
      font-size: 13.5px;
      font-weight: 550;
      cursor: pointer;
      text-align: left;
      margin-bottom: 2px;
    }
    .nav-item svg { width: 17px; height: 17px; color: var(--muted); flex-shrink: 0; }
    .nav-item:hover { background: var(--card-sub-bg); }
    .nav-item.active {
      background: var(--nav-active-bg);
      color: var(--nav-active-text);
      font-weight: 650;
    }
    .nav-item.active svg { color: var(--nav-active-text); }

    .content {
      flex: 1;
      padding: 32px 38px;
      max-width: 1220px;
    }
    @media (max-width: 840px) {
      .content { padding: 20px 16px; }
    }

    .page-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 24px;
    }
    .page-title h1 { margin: 0; font-size: 24px; font-weight: 750; letter-spacing: -0.3px; }
    .page-title p { margin: 4px 0 0; font-size: 13.5px; color: var(--muted); }

    /* Buttons */
    .btn {
      cursor: pointer;
      border: 1px solid transparent;
      border-radius: 999px;
      padding: 9px 18px;
      font-size: 13.5px;
      font-weight: 600;
      color: #fff;
      background: var(--primary);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: 0.15s ease;
    }
    .btn:hover { background: var(--primary-hover); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-outline {
      background: var(--card-bg);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 10px;
      padding: 7px 13px;
      font-size: 12.5px;
    }
    .btn-outline:hover { background: var(--card-sub-bg); }
    .btn-pill-muted {
      background: var(--card-sub-bg);
      border: 1px solid transparent;
      color: var(--muted);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12.5px;
      font-weight: 600;
    }
    .btn-selected {
      background: var(--primary);
      border: 1px solid var(--primary);
      color: #ffffff;
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12.5px;
      font-weight: 650;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .btn-select {
      cursor: pointer;
      background: rgba(14, 165, 233, 0.12);
      border: 1px solid rgba(14, 165, 233, 0.45);
      color: var(--primary);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12.5px;
      font-weight: 650;
      transition: 0.15s ease;
    }
    .btn-select:hover {
      background: var(--primary);
      border-color: var(--primary);
      color: #ffffff;
    }
    .btn-danger {
      background: var(--badge-err-bg);
      color: var(--badge-err-text);
      border: 1px solid transparent;
      border-radius: 10px;
      padding: 7px 13px;
      font-size: 12.5px;
    }

    /* Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 650;
    }
    .badge.ok { background: var(--badge-ok-bg); color: var(--badge-ok-text); }
    .badge.warn { background: var(--badge-warn-bg); color: var(--badge-warn-text); }
    .badge.err { background: var(--badge-err-bg); color: var(--badge-err-text); }
    .badge.neutral { background: var(--card-sub-bg); color: var(--muted); border: 1px solid var(--border); }

    /* GOWA Device Cards */
    .devices-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 350px));
      gap: 18px;
    }
    .gowa-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow);
      overflow: visible;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      height: 100%;
    }
    .gowa-card.selected-card {
      border-color: rgba(31, 122, 150, 0.55);
      box-shadow: 0 0 0 1px rgba(31, 122, 150, 0.25), var(--shadow);
    }
    .gowa-card-body { padding: 18px 20px 14px; flex: 1; display: flex; flex-direction: column; justify-content: space-between; }
    .device-stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-top: 14px;
      padding: 10px;
      border-radius: 12px;
      background: var(--card-sub-bg);
      border: 1px solid var(--border);
    }
    .stat-cell {
      text-align: center;
      cursor: pointer;
      padding: 2px 4px;
      border-radius: 8px;
    }
    .stat-cell:hover { background: rgba(148, 163, 184, 0.12); }
    .stat-val { font-size: 15px; font-weight: 750; color: var(--text); }
    .stat-lbl { font-size: 11px; color: var(--muted); margin-top: 1px; }
    .gowa-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .avatar-circle {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--card-sub-bg);
      border: 1px solid var(--border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--muted);
      flex-shrink: 0;
      overflow: hidden;
    }
    .avatar-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
    }
    .device-name { font-weight: 700; font-size: 15px; margin-bottom: 2px; }
    .device-phone { font-size: 12.5px; color: var(--muted); }
    .device-meta {
      margin-top: 14px;
      font-size: 12px;
      color: var(--muted);
      line-height: 1.6;
    }
    .gowa-card-footer {
      border-top: 1px solid var(--border);
      padding: 11px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: rgba(148, 163, 184, 0.03);
      border-bottom-left-radius: 16px;
      border-bottom-right-radius: 16px;
    }

    /* Card Dropdown Menu */
    .menu-wrap { position: relative; }
    .dropdown-menu {
      position: absolute;
      right: 0;
      top: 34px;
      width: 170px;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.14);
      padding: 5px;
      z-index: 30;
    }
    .dropdown-item {
      width: 100%;
      text-align: left;
      background: transparent;
      border: none;
      color: var(--text);
      padding: 8px 10px;
      font-size: 12.5px;
      border-radius: 8px;
      cursor: pointer;
      display: block;
    }
    .dropdown-item:hover { background: var(--card-sub-bg); }
    .dropdown-item.danger { color: #ef4444; }

    /* Standard Panel Card */
    .panel-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 22px;
      box-shadow: var(--shadow);
      margin-bottom: 20px;
    }
    .panel-card h3 { margin: 0 0 14px; font-size: 16px; font-weight: 700; }

    label { display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); margin-bottom: 6px; }
    input, select, textarea {
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--card-bg);
      color: var(--text);
      font-size: 13.5px;
      outline: none;
    }
    input:focus, select:focus, textarea:focus { border-color: var(--primary); }
    textarea { resize: vertical; min-height: 90px; font-family: inherit; }
    .row { display: flex; gap: 12px; flex-wrap: wrap; }
    .row > * { flex: 1; min-width: 160px; }

    /* Chats 2-pane Inbox */
    .chats-layout {
      display: grid;
      grid-template-columns: 300px 1fr;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--card-bg);
      height: 560px;
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    @media (max-width: 820px) {
      .chats-layout { grid-template-columns: 1fr; height: auto; }
    }
    .chat-sidebar {
      border-right: 1px solid var(--border);
      overflow-y: auto;
    }
    .chat-list-item {
      padding: 13px 16px;
      border-bottom: 1px solid var(--border);
      cursor: pointer;
    }
    .chat-list-item:hover { background: var(--card-sub-bg); }
    .chat-list-item.active { background: var(--nav-active-bg); }
    .chat-jid { font-weight: 650; font-size: 13.5px; word-break: break-all; }
    .chat-preview { font-size: 12px; color: var(--muted); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chat-thread {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .chat-thread-header {
      padding: 13px 18px;
      border-bottom: 1px solid var(--border);
      font-weight: 700;
      font-size: 14px;
      background: var(--card-sub-bg);
    }
    .chat-messages {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: var(--canvas-bg);
    }
    .bubble {
      max-width: 74%;
      padding: 9px 13px;
      border-radius: 12px;
      font-size: 13.5px;
      line-height: 1.45;
      word-break: break-word;
    }
    .bubble.in {
      align-self: flex-start;
      background: var(--card-bg);
      border: 1px solid var(--border);
    }
    .bubble.out {
      align-self: flex-end;
      background: var(--primary);
      color: #fff;
    }
    .bubble-time {
      font-size: 10.5px;
      opacity: 0.7;
      margin-top: 4px;
      text-align: right;
    }
    .chat-composer {
      padding: 12px;
      border-top: 1px solid var(--border);
      display: flex;
      gap: 8px;
      background: var(--card-bg);
    }

    /* Tables / Lists */
    .table-list { display: flex; flex-direction: column; gap: 10px; }
    .table-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--card-sub-bg);
    }
    .code-inline {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: var(--canvas-bg);
      border: 1px solid var(--border);
      padding: 3px 8px;
      border-radius: 6px;
      font-size: 12px;
    }
    pre.code-block {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      background: #0f172a;
      color: #e2e8f0;
      padding: 14px;
      border-radius: 12px;
      font-size: 12.5px;
      line-height: 1.5;
      overflow-x: auto;
      margin: 6px 0 0;
    }

    /* Login Card */
    .login-wrap {
      min-height: calc(100vh - 58px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .login-card {
      width: 100%;
      max-width: 410px;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 30px;
      box-shadow: var(--shadow);
    }
    .login-card h2 { margin: 0 0 6px; font-size: 21px; }
    .login-card p { margin: 0 0 20px; font-size: 13.5px; color: var(--muted); line-height: 1.5; }

    /* Modal Overlay */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: var(--modal-backdrop);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 60;
    }
    .modal-card {
      width: 100%;
      max-width: 440px;
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 24px;
      box-shadow: 0 20px 50px rgba(0,0,0,0.25);
    }
    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    .modal-header h3 { margin: 0; font-size: 17px; }
    .qr-wrap {
      display: inline-block;
      background: #ffffff;
      padding: 14px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      margin: 10px 0;
    }
    .pair-code-box {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: 3px;
      color: var(--primary);
      background: var(--card-sub-bg);
      border: 1px solid var(--border);
      padding: 10px 18px;
      border-radius: 12px;
      display: inline-block;
      margin-top: 10px;
    }

    .hidden { display: none !important; }
    .toast { font-size: 13px; color: var(--muted); margin-top: 8px; }
  </style>
</head>
<body onclick="closeAllMenus()">
  <!-- Top Bar -->
  <header class="topbar">
    <div class="brand">
      <span class="brand-logo">W</span>
      <span>ws-connector</span>
    </div>

    <div class="topbar-right">
      <div id="topDeviceBar" class="device-pill-wrap hidden">
        <span style="font-size:14px;">📱</span>
        <span id="topDeviceDot" class="dot"></span>
        <select id="globalDeviceSelect" onchange="selectDevice(this.value)">
          <option value="">No device</option>
        </select>
      </div>
      <span id="wsDot" class="dot hidden" title="WebSocket Status"></span>
      <span id="topUserBadge" class="badge neutral hidden">admin</span>
      <button class="icon-btn" onclick="toggleTheme()" title="切換淺色 / 深色模式">☀</button>
    </div>
  </header>

  <!-- Login View -->
  <div id="loginView" class="login-wrap">
    <div class="login-card">
      <h2>登入內部控制台</h2>
      <p>管理員請用 <code>admin</code> 登入；各部門或同事可使用獨立帳號登入管理所屬 WhatsApp 裝置。</p>
      <form onsubmit="handleLogin(event)">
        <div style="margin-bottom: 12px;">
          <label>帳戶名稱 (Username)</label>
          <input id="loginUser" type="text" value="admin" required autocomplete="username" />
        </div>
        <div style="margin-bottom: 18px;">
          <label>密碼 (Password)</label>
          <input id="loginPass" type="password" placeholder="輸入登入密碼" required autocomplete="current-password" />
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between;">
          <label style="display:flex; align-items:center; gap:6px; margin:0; cursor:pointer;">
            <input id="rememberMe" type="checkbox" style="width:auto;" checked />
            保持登入 7 日
          </label>
          <button type="submit" id="loginBtn" class="btn">登入</button>
        </div>
        <div id="loginErr" class="toast" style="color:#ef4444;"></div>
      </form>
    </div>
  </div>

  <!-- Authenticated App Shell -->
  <div id="appShell" class="shell hidden">
    <!-- Left Sidebar (GOWA structure) -->
    <aside class="sidebar">
      <div class="nav-list">
        <div class="nav-group">
          <div class="nav-group-label">Overview</div>
          <button class="nav-item active" data-page="devices" onclick="goPage('devices')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
            <span>Devices</span>
          </button>
        </div>

        <div class="nav-group">
          <div class="nav-group-label">Messaging</div>
          <button class="nav-item" data-page="messaging" onclick="goPage('messaging')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2L11 13"/><path d="M22 2L15 22L11 13L2 9L22 2Z"/></svg>
            <span>Messaging</span>
          </button>
          <button class="nav-item" data-page="chats" onclick="goPage('chats')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span>Chats</span>
          </button>
        </div>

        <div class="nav-group">
          <div class="nav-group-label">Directory</div>
          <button class="nav-item" data-page="contacts" onclick="goPage('contacts')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
            <span>Contacts</span>
          </button>
          <button class="nav-item" data-page="groups" onclick="goPage('groups')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <span>Groups</span>
          </button>
          <button class="nav-item" data-page="accounts" onclick="goPage('accounts')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span id="accountsNavLabel">Accounts</span>
          </button>
        </div>

        <div class="nav-group">
          <div class="nav-group-label">System</div>
          <button class="nav-item" data-page="webhooks" onclick="goPage('webhooks')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            <span>Webhooks & API</span>
          </button>
          <button class="nav-item" data-page="settings" onclick="goPage('settings')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            <span>Settings</span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Main Content Area -->
    <main class="content">
      <!-- PAGE 1: DEVICES -->
      <section id="page-devices">
        <div class="page-header">
          <div class="page-title">
            <h1>Devices</h1>
            <p id="devicesSubtitle">WhatsApp accounts connected to this server</p>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <select id="adminOwnerFilter" class="hidden" style="width:auto;" onchange="refreshAll()">
              <option value="">All accounts</option>
            </select>
            <button class="btn" onclick="openAddDeviceModal()">+ Add device</button>
          </div>
        </div>
        <div id="devicesGrid" class="devices-grid"></div>
      </section>

      <!-- PAGE 2: MESSAGING -->
      <section id="page-messaging" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Messaging</h1>
            <p>透過右上角已選取裝置發送文字、圖片/文件或 Emoji Reaction</p>
            <p class="sel-account" data-sel-account></p>
          </div>
        </div>
        <div class="panel-card" style="max-width:680px;">
          <form onsubmit="handleSendMessage(event)">
            <div class="row" style="margin-bottom:14px;">
              <div>
                <label>收件電話（連國碼，如 85291234567）或群組 JID（...@g.us）</label>
                <input id="msgTo" type="text" placeholder="85291234567 或 120363...@g.us" required />
              </div>
              <div style="max-width:200px;">
                <label>發送類型</label>
                <select id="msgMode" onchange="toggleMsgMode()">
                  <option value="text">文字 / 媒體訊息</option>
                  <option value="react">Emoji Reaction</option>
                </select>
              </div>
            </div>

            <div id="msgTextSection">
              <div style="margin-bottom:14px;">
                <label>文字內容 / 媒體 Caption</label>
                <textarea id="msgText" placeholder="輸入要發送嘅內容..."></textarea>
              </div>
              <div style="margin-bottom:16px;">
                <label>媒體檔案 URL（選填：圖片 / PDF / 影片 / 音訊直連網址）</label>
                <input id="msgMediaUrl" type="url" placeholder="https://..." />
              </div>
            </div>

            <div id="msgReactSection" class="hidden">
              <div class="row" style="margin-bottom:16px;">
                <div>
                  <label>目標 WhatsApp Message ID</label>
                  <input id="msgReactId" type="text" placeholder="3EB0..." />
                </div>
                <div style="max-width:140px;">
                  <label>Emoji</label>
                  <input id="msgReactEmoji" type="text" value="👍" />
                </div>
              </div>
            </div>

            <button type="submit" id="sendMsgBtn" class="btn">Send Message</button>
            <span id="sendMsgToast" class="toast" style="margin-left:12px;"></span>
          </form>
        </div>
      </section>

      <!-- PAGE 3: CHATS -->
      <section id="page-chats" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Chats</h1>
            <p>即時收發對話視窗（自動同步 WebSocket 新訊息與 D1 歷史紀錄）</p>
            <p class="sel-account" data-sel-account></p>
          </div>
          <button class="btn-outline" onclick="loadChatsList()">重新載入對話</button>
        </div>

        <div class="chats-layout">
          <div id="chatSidebar" class="chat-sidebar">
            <div style="padding:18px; color:var(--muted); font-size:13px;">尚無對話紀錄</div>
          </div>
          <div class="chat-thread">
            <div id="chatThreadHeader" class="chat-thread-header">請在左側選擇對話</div>
            <div id="chatMessagesBox" class="chat-messages"></div>
            <form class="chat-composer" onsubmit="handleQuickChatReply(event)">
              <input id="quickReplyInput" type="text" placeholder="輸入回覆訊息..." disabled />
              <button id="quickReplyBtn" type="submit" class="btn" disabled>發送</button>
            </form>
          </div>
        </div>
      </section>

      <!-- PAGE 4B: CONTACTS -->
      <section id="page-contacts" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Contacts</h1>
            <p>自動同步已連線 WhatsApp 裝置嘅聯絡人清單、大頭貼與 LID 映射</p>
            <p class="sel-account" data-sel-account></p>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <input id="contactSearchInput" type="text" placeholder="搜尋名稱或電話..." style="width:210px;" oninput="loadContactsPage()" />
            <button id="syncContactsBtn" class="btn" onclick="syncContactsNow()">↻ 同步聯絡人 & 大頭貼</button>
          </div>
        </div>
        <div class="panel-card">
          <div id="contactsSyncToast" class="toast" style="margin:0 0 12px;"></div>
          <div id="contactsContainer" class="table-list">
            <div style="color:var(--muted); font-size:13.5px;">載入中...</div>
          </div>
        </div>
      </section>

      <!-- PAGE 4: GROUPS -->
      <section id="page-groups" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Groups</h1>
            <p>列出右上角已選取裝置所加入嘅內部 WhatsApp 群組及 JID</p>
            <p class="sel-account" data-sel-account></p>
          </div>
          <button class="btn-outline" onclick="loadGroupsPage()">重新讀取群組</button>
        </div>
        <div class="panel-card">
          <div id="groupsContainer" class="table-list">
            <div style="color:var(--muted); font-size:13.5px;">請確保已選取已連線（Connected）嘅裝置。</div>
          </div>
        </div>
      </section>

      <!-- PAGE 5: ACCOUNTS (Admin Multi-User Management / Self Profile) -->
      <section id="page-accounts" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1 id="accountsPageTitle">Accounts</h1>
            <p id="accountsPageDesc">管理公司內部部門或同事獨立登入帳戶、配額及專屬 API Key</p>
          </div>
        </div>

        <!-- Admin Create User Panel -->
        <div id="adminUsersPanel" class="hidden">
          <div class="panel-card">
            <h3>新增內部帳戶 (Create Account)</h3>
            <form onsubmit="handleCreateUser(event)">
              <div class="row" style="margin-bottom:14px;">
                <div>
                  <label>登入帳號（小寫英文/數字/-/_）</label>
                  <input id="uName" type="text" pattern="[a-z0-9_-]{2,32}" placeholder="sales_hk" required />
                </div>
                <div>
                  <label>部門 / 同事名稱</label>
                  <input id="uDisplay" type="text" placeholder="香港銷售部" />
                </div>
                <div>
                  <label>初始密碼（至少 6 字元）</label>
                  <input id="uPass" type="text" minlength="6" placeholder="輸入密碼" required />
                </div>
                <div style="max-width:160px;">
                  <label>裝置數量上限</label>
                  <input id="uQuota" type="number" min="1" max="50" value="3" required />
                </div>
              </div>
              <button type="submit" class="btn">+ 建立帳戶</button>
              <span id="uCreateToast" class="toast" style="margin-left:10px;"></span>
            </form>
          </div>

          <div class="panel-card">
            <h3>已建立嘅內部帳戶</h3>
            <div id="usersListBox" class="table-list"></div>
          </div>
        </div>

        <!-- Sub-user Self Password Panel -->
        <div id="selfPasswordPanel" class="panel-card hidden" style="max-width:460px;">
          <h3>更改登入密碼</h3>
          <form onsubmit="handleChangeOwnPassword(event)">
            <div style="margin-bottom:12px;">
              <label>現有密碼</label>
              <input id="selfCurPw" type="password" required />
            </div>
            <div style="margin-bottom:16px;">
              <label>新密碼（至少 6 字元）</label>
              <input id="selfNewPw" type="password" minlength="6" required />
            </div>
            <button type="submit" class="btn">更新密碼</button>
            <span id="selfPwToast" class="toast" style="margin-left:10px;"></span>
          </form>
        </div>
      </section>

      <!-- PAGE 6: WEBHOOKS & API -->
      <section id="page-webhooks" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Webhooks & API</h1>
            <p>設定已選取裝置嘅事件推送網址（如 n8n / 內部 ERP）及查閱專屬 API Key</p>
          </div>
        </div>

        <div class="panel-card">
          <h3 id="whCardHeading">Outbound Webhook（針對目前已選取裝置）</h3>
          <form onsubmit="saveWebhookPage(event)">
            <div class="row" style="margin-bottom:14px;">
              <div>
                <label>Webhook URL（留空即停用）</label>
                <input id="whPageUrl" type="url" placeholder="https://n8n.company.internal/webhook/whatsapp" />
              </div>
              <div>
                <label>HMAC Signing Secret（選填，產生 X-WS-Signature）</label>
                <input id="whPageSecret" type="text" placeholder="留空代表不變更現有 Secret" />
              </div>
            </div>
            <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
              <button type="submit" class="btn">Save Webhook</button>
              <button type="button" class="btn-outline" onclick="testWebhookPage()">Send Test Ping</button>
              <span id="whPageToast" class="toast" style="margin:0;"></span>
            </div>
          </form>
        </div>

        <div class="panel-card">
          <h3>你的專屬 API Key & 接入範例</h3>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:16px;">
            <code id="apiKeyDisplay" class="code-inline" style="font-size:13.5px; padding:7px 12px;">...</code>
            <button class="btn-outline" onclick="copyText(currentUser?.apiKey || '')">複製 API Key</button>
            <button id="selfRotateKeyBtn" class="btn-danger hidden" onclick="rotateMyApiKey()">重新產生 Key</button>
          </div>
          <label>HTTP 發送訊息 (cURL)</label>
          <pre id="apiCurlSnippet" class="code-block"></pre>
          <div style="margin-top:14px;">
            <label>WebSocket 即時事件串流</label>
            <pre id="apiWsSnippet" class="code-block"></pre>
          </div>
        </div>
      </section>

      <!-- PAGE 7: SETTINGS -->
      <section id="page-settings" class="hidden">
        <div class="page-header">
          <div class="page-title">
            <h1>Settings</h1>
            <p>系統運行狀態與登入階段管理</p>
          </div>
        </div>
        <div class="panel-card" style="max-width:560px;">
          <h3>系統與容器狀態</h3>
          <div id="settingsStatusText" style="font-size:13.5px; line-height:1.8; color:var(--muted); margin-bottom:18px;"></div>
          <div style="display:flex; gap:10px;">
            <button class="btn-outline" onclick="refreshAll()">重新檢查狀態</button>
            <button class="btn-danger" onclick="logoutSession()">登出控制台 (Sign out)</button>
          </div>
        </div>
      </section>
    </main>
  </div>

  <!-- MODAL 1: + Add Device -->
  <div id="addDeviceModal" class="modal-backdrop hidden" onclick="if(event.target===this)closeAddDeviceModal()">
    <div class="modal-card">
      <div class="modal-header">
        <h3>Add WhatsApp Device</h3>
        <button class="icon-btn" onclick="closeAddDeviceModal()">✕</button>
      </div>
      <form onsubmit="submitAddDevice(event)">
        <div style="margin-bottom:12px;">
          <label>Device ID（小寫英文/數字/-/_，例如 sales-hk、personal）</label>
          <input id="modalDevId" type="text" pattern="[a-z0-9_-]{1,32}" placeholder="sales-hk" required />
        </div>
        <div style="margin-bottom:12px;">
          <label>Display Label（選填）</label>
          <input id="modalDevLabel" type="text" placeholder="香港銷售部 WhatsApp" />
        </div>
        <div id="modalOwnerGroup" class="hidden" style="margin-bottom:16px;">
          <label>指派給內部帳戶 (Owner)</label>
          <select id="modalDevOwner"></select>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:18px;">
          <button type="button" class="btn-outline" onclick="closeAddDeviceModal()">取消</button>
          <button type="submit" id="modalAddBtn" class="btn">建立並開始配對</button>
        </div>
        <div id="modalAddToast" class="toast"></div>
      </form>
    </div>
  </div>

  <!-- MODAL 2: Pair Device (QR + 8-Digit Code) -->
  <div id="pairModal" class="modal-backdrop hidden" onclick="if(event.target===this)closePairModal()">
    <div class="modal-card" style="text-align:center;">
      <div class="modal-header">
        <h3 id="pairModalTitle">Pair Device</h3>
        <button class="icon-btn" onclick="closePairModal()">✕</button>
      </div>
      <p style="font-size:12.5px; color:var(--muted); margin:0 0 8px;">
        打開手機 WhatsApp → 設定 → 已連結裝置 → 連結裝置
      </p>
      <div class="qr-wrap">
        <div id="qrSvgBox" style="width:224px; height:224px; display:flex; align-items:center; justify-content:center; color:#94a3b8; font-size:12px;">載入中...</div>
      </div>
      <div style="display:flex; align-items:center; justify-content:center; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
        <span id="pairStatusText" style="font-size:13px; color:var(--primary); font-weight:600;">
          正在等待容器回傳 QR Code...
        </span>
        <button type="button" class="btn-outline" style="padding:4px 10px; font-size:12px;" onclick="reconnectPairing()">重新連線</button>
      </div>

      <div style="border-top:1px solid var(--border); padding-top:14px; text-align:left;">
        <label>或改用 8 位數手機配對碼（輸入連國碼電話）</label>
        <div style="display:flex; gap:8px;">
          <input id="pairPhoneInput" type="text" placeholder="例如 85291234567" />
          <button type="button" class="btn-outline" style="white-space:nowrap;" onclick="requestPhonePairCode()">取得代碼</button>
        </div>
        <div id="pairCodeOut" style="text-align:center;"></div>
      </div>
    </div>
  </div>

  <script>
    // Theme Init
    const savedTheme = localStorage.getItem('ws_theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);

    function toggleTheme() {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      localStorage.setItem('ws_theme', cur);
    }

    let sessionToken =
      localStorage.getItem('ws_connector_session') ||
      sessionStorage.getItem('ws_connector_session') ||
      '';
    let currentUser = null;
    let devices = [];
    let users = [];
    let selectedDeviceId = localStorage.getItem('ws_selected_device') || '';
    let activePage = 'devices';
    let activeChatJid = '';
    let chatNamesMap = {};
    let activePairDeviceId = null;
    let qrPollTimer = null;
    let ws = null;
    let lastContainerState = 'unknown';

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function formatDate(ts) {
      if (!ts) return '';
      return new Date(ts).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }

    function statusBadgeHtml(status) {
      const map = {
        connected: ['ok', 'Connected'],
        qr_required: ['warn', 'Pair required'],
        connecting: ['warn', 'Connecting'],
        disconnected: ['err', 'Disconnected'],
        logged_out: ['err', 'Logged out'],
      };
      const [cls, label] = map[status] || ['neutral', status];
      return '<span class="badge ' + cls + '">' + escapeHtml(label) + '</span>';
    }

    async function copyText(txt) {
      if (!txt) return;
      await navigator.clipboard.writeText(txt);
      alert('已複製：' + txt);
    }

    async function apiFetch(path, options = {}) {
      const headers = Object.assign(
        sessionToken ? { Authorization: 'Bearer ' + sessionToken } : {},
        options.body ? { 'Content-Type': 'application/json' } : {},
        options.headers || {}
      );
      const res = await fetch(path, Object.assign({}, options, { headers }));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    }

    // --- Auth ---

    async function handleLogin(e) {
      e.preventDefault();
      const username = document.getElementById('loginUser').value.trim().toLowerCase();
      const password = document.getElementById('loginPass').value;
      const remember = document.getElementById('rememberMe').checked;
      const btn = document.getElementById('loginBtn');
      const errEl = document.getElementById('loginErr');

      errEl.textContent = '';
      btn.disabled = true;
      try {
        const res = await fetch('/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));

        sessionToken = data.token;
        currentUser = data.user;
        if (remember) localStorage.setItem('ws_connector_session', sessionToken);
        else sessionStorage.setItem('ws_connector_session', sessionToken);

        document.getElementById('loginPass').value = '';
        await enterApp();
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    }

    function logoutSession() {
      sessionToken = '';
      currentUser = null;
      localStorage.removeItem('ws_connector_session');
      sessionStorage.removeItem('ws_connector_session');
      if (ws) { ws.close(); ws = null; }
      closePairModal();
      document.getElementById('appShell').classList.add('hidden');
      document.getElementById('topDeviceBar').classList.add('hidden');
      document.getElementById('wsDot').classList.add('hidden');
      document.getElementById('topUserBadge').classList.add('hidden');
      document.getElementById('loginView').classList.remove('hidden');
    }

    async function enterApp() {
      if (!currentUser) {
        const me = await apiFetch('/auth/me');
        currentUser = me.user;
      }

      document.getElementById('loginView').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      document.getElementById('topDeviceBar').classList.remove('hidden');
      document.getElementById('wsDot').classList.remove('hidden');
      document.getElementById('topUserBadge').classList.remove('hidden');

      const isAdmin = currentUser.role === 'admin';
      document.getElementById('topUserBadge').textContent =
        currentUser.username + (isAdmin ? ' · Admin' : '');
      document.getElementById('adminOwnerFilter').classList.toggle('hidden', !isAdmin);
      document.getElementById('modalOwnerGroup').classList.toggle('hidden', !isAdmin);
      document.getElementById('adminUsersPanel').classList.toggle('hidden', !isAdmin);
      document.getElementById('selfPasswordPanel').classList.toggle('hidden', isAdmin);
      document.getElementById('selfRotateKeyBtn').classList.toggle('hidden', isAdmin);
      document.getElementById('accountsNavLabel').textContent = isAdmin ? 'Accounts (內部帳戶)' : 'My Account';

      if (isAdmin) await loadUsers();
      await refreshAll();
      goPage('devices');
      connectWebSocket();
    }

    // --- Navigation ---

    function goPage(page) {
      activePage = page;
      for (const p of ['devices', 'messaging', 'chats', 'contacts', 'groups', 'accounts', 'webhooks', 'settings']) {
        document.getElementById('page-' + p).classList.toggle('hidden', p !== page);
      }
      document.querySelectorAll('.nav-item').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.page === page);
      });

      if (page === 'chats') loadChatsList();
      if (page === 'contacts') loadContactsPage();
      if (page === 'groups') loadGroupsPage();
      if (page === 'accounts' && currentUser?.role === 'admin') loadUsers();
      if (page === 'webhooks') syncWebhooksPage();
      if (page === 'settings') renderSettingsPage();
    }

    function selectDevice(id) {
      selectedDeviceId = id;
      localStorage.setItem('ws_selected_device', id);
      updateTopDeviceIndicator();
      renderDevicesGrid();
      if (activePage === 'chats') loadChatsList();
      if (activePage === 'contacts') loadContactsPage();
      if (activePage === 'groups') loadGroupsPage();
      if (activePage === 'webhooks') syncWebhooksPage();
    }

    function deviceDisplayLabel(id) {
      const d = devices.find((x) => x.id === id);
      if (!d) return id || '';
      const nm = d.label || d.wa_name || d.id;
      return d.phone_number ? (nm + ' · +' + d.phone_number) : nm;
    }

    function updateSelectedAccountLabels() {
      const txt = selectedDeviceId ? deviceDisplayLabel(selectedDeviceId) : '未選取裝置';
      document.querySelectorAll('[data-sel-account]').forEach((el) => {
        el.innerHTML = '目前 WhatsApp 帳號：<b>' + escapeHtml(txt) + '</b>';
      });
    }

    function updateTopDeviceIndicator() {
      const sel = document.getElementById('globalDeviceSelect');
      const dot = document.getElementById('topDeviceDot');

      if (devices.length === 0) {
        sel.innerHTML = '<option value="">No devices</option>';
        dot.className = 'dot';
        selectedDeviceId = '';
        updateSelectedAccountLabels();
        return;
      }

      if (!selectedDeviceId || !devices.some((d) => d.id === selectedDeviceId)) {
        selectedDeviceId = devices[0].id;
        localStorage.setItem('ws_selected_device', selectedDeviceId);
      }

      sel.innerHTML = devices
        .map((d) => '<option value="' + escapeHtml(d.id) + '">' + escapeHtml(deviceDisplayLabel(d.id)) + '</option>')
        .join('');
      sel.value = selectedDeviceId;

      const cur = devices.find((d) => d.id === selectedDeviceId);
      dot.className = 'dot ' + (cur?.status === 'connected' ? 'ok' : cur?.status === 'connecting' || cur?.status === 'qr_required' ? 'warn' : 'err');
      updateSelectedAccountLabels();
    }

    // --- Devices Page (GOWA Card Style) ---

    async function refreshAll() {
      try {
        const ownerFilter =
          currentUser?.role === 'admin'
            ? document.getElementById('adminOwnerFilter').value
            : '';
        const q = ownerFilter ? ('?owner=' + encodeURIComponent(ownerFilter)) : '';
        const health = await apiFetch('/health' + q);

        lastContainerState = health.containerState?.status || 'unknown';
        devices = health.accounts || [];

        if (currentUser?.role !== 'admin' && currentUser?.maxWaAccounts) {
          document.getElementById('devicesSubtitle').textContent =
            'WhatsApp accounts connected (' + devices.length + ' / ' + currentUser.maxWaAccounts + ' quota used)';
        } else {
          document.getElementById('devicesSubtitle').textContent =
            'WhatsApp accounts connected to this server (' + devices.length + ')';
        }

        updateTopDeviceIndicator();
        renderDevicesGrid();
        if (activePage === 'settings') renderSettingsPage();
      } catch (err) {
        console.error(err);
      }
    }

    function renderDevicesGrid() {
      const grid = document.getElementById('devicesGrid');
      const isAdmin = currentUser?.role === 'admin';

      if (devices.length === 0) {
        grid.innerHTML =
          '<div class="panel-card" style="grid-column: 1 / -1; text-align:center; color:var(--muted);">' +
            '尚未建立任何 WhatsApp 裝置，請撳右上方 <strong>+ Add device</strong> 開始綁定。' +
          '</div>';
        return;
      }

      grid.innerHTML = devices.map((d) => {
        const isSelected = d.id === selectedDeviceId;
        const title = d.label || d.wa_name || d.id;
        const waProfileSub = (d.wa_name && d.wa_name !== title) ? (' (' + d.wa_name + ')') : '';
        const subtitle = d.phone_number ? ('+' + d.phone_number + waProfileSub) : 'not paired yet';

        const initials = title.slice(0, 2).toUpperCase();
        const avatarHtml = d.avatar_url
          ? '<img src="' + escapeHtml(d.avatar_url) + '" alt="" onerror="this.parentElement.textContent=\\'' + escapeHtml(initials) + '\\'" />'
          : '<span style="font-weight:750;font-size:14px;color:var(--primary);">' + escapeHtml(initials) + '</span>';

        const chatsCnt = d.chats_count ?? 0;
        const msgsCnt = d.messages_count ?? 0;
        const contactsCnt = d.contacts_count ?? 0;
        const whBadge = d.webhook_url
          ? '<span class="badge ok" title="' + escapeHtml(d.webhook_url) + '">Webhook: On</span>'
          : '<span class="badge neutral">Webhook: Off</span>';
        const lastOnlineText = d.last_connected_at
          ? ('Last online ' + escapeHtml(formatDate(d.last_connected_at)))
          : ('Created ' + escapeHtml(formatDate(d.created_at)));

        return (
          '<div class="gowa-card ' + (isSelected ? 'selected-card' : '') + '">' +
            '<div class="gowa-card-body">' +
              '<div>' +
                '<div class="gowa-card-top">' +
                  '<div style="display:flex; gap:12px; align-items:center; min-width:0;">' +
                    '<div class="avatar-circle">' + avatarHtml + '</div>' +
                    '<div style="min-width:0;">' +
                      '<div class="device-name" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</div>' +
                      '<div class="device-phone" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(subtitle) + '</div>' +
                    '</div>' +
                  '</div>' +
                  statusBadgeHtml(d.status) +
                '</div>' +
                '<div class="device-stats">' +
                  '<div class="stat-cell" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'chats\\')" title="查看對話">' +
                    '<div class="stat-val">' + chatsCnt + '</div>' +
                    '<div class="stat-lbl">Chats</div>' +
                  '</div>' +
                  '<div class="stat-cell" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'chats\\')" title="查看訊息">' +
                    '<div class="stat-val">' + msgsCnt + '</div>' +
                    '<div class="stat-lbl">Messages</div>' +
                  '</div>' +
                  '<div class="stat-cell" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'contacts\\')" title="查看聯絡人">' +
                    '<div class="stat-val">' + contactsCnt + '</div>' +
                    '<div class="stat-lbl">Contacts</div>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="device-meta">' +
                '<div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap;">' +
                  '<span>ID: <code class="code-inline">' + escapeHtml(d.id) + '</code>' + (isAdmin ? (' · ' + escapeHtml(d.owner_id || 'admin')) : '') + '</span>' +
                  whBadge +
                '</div>' +
                '<div style="margin-top:6px;">' + lastOnlineText + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="gowa-card-footer">' +
              (isSelected
                ? '<span class="btn-selected">✓ Selected</span>'
                : '<button class="btn-select" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\')">Select</button>') +
              '<div style="display:flex; align-items:center; gap:6px;">' +
                (d.status === 'connected'
                  ? '<button class="btn-outline" onclick="syncDeviceQuick(\\'' + escapeHtml(d.id) + '\\')" title="同步大頭貼及聯絡人">↻ Sync</button>'
                  : '<button class="btn-outline" onclick="openPairModal(\\'' + escapeHtml(d.id) + '\\')">⌗ Pair</button>') +
                '<div class="menu-wrap" onclick="event.stopPropagation()">' +
                  '<button class="icon-btn" style="width:30px; height:30px; border-radius:8px;" onclick="toggleCardMenu(\\'' + escapeHtml(d.id) + '\\')">⋮</button>' +
                  '<div id="menu-' + escapeHtml(d.id) + '" class="dropdown-menu hidden">' +
                    '<button class="dropdown-item" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'messaging\\')">發送測試訊息</button>' +
                    '<button class="dropdown-item" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'contacts\\')">查看聯絡人</button>' +
                    '<button class="dropdown-item" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'groups\\')">查看 WhatsApp 群組</button>' +
                    '<button class="dropdown-item" onclick="selectDevice(\\'' + escapeHtml(d.id) + '\\'); goPage(\\'webhooks\\')">設定 Webhook</button>' +
                    '<button class="dropdown-item" onclick="reconnectDevice(\\'' + escapeHtml(d.id) + '\\')">重新連線 (Reconnect)</button>' +
                    '<button class="dropdown-item danger" onclick="deleteDevice(\\'' + escapeHtml(d.id) + '\\')">登出並刪除裝置</button>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    async function syncDeviceQuick(id) {
      try {
        await apiFetch('/accounts/' + encodeURIComponent(id) + '/contacts/sync', { method: 'POST' });
        await refreshAll();
      } catch (err) {
        await refreshAll();
        alert('同步失敗：' + err.message);
      }
    }

    function toggleCardMenu(id) {
      closeAllMenus();
      const el = document.getElementById('menu-' + id);
      if (el) el.classList.toggle('hidden');
    }

    function closeAllMenus() {
      document.querySelectorAll('.dropdown-menu').forEach((m) => m.classList.add('hidden'));
    }

    // --- Add & Pair Modals ---

    function openAddDeviceModal() {
      document.getElementById('modalDevId').value = '';
      document.getElementById('modalDevLabel').value = '';
      document.getElementById('modalAddToast').textContent = '';
      document.getElementById('addDeviceModal').classList.remove('hidden');
    }

    function closeAddDeviceModal() {
      document.getElementById('addDeviceModal').classList.add('hidden');
    }

    async function submitAddDevice(e) {
      e.preventDefault();
      const id = document.getElementById('modalDevId').value.trim().toLowerCase();
      const label = document.getElementById('modalDevLabel').value.trim();
      const ownerId =
        currentUser?.role === 'admin'
          ? document.getElementById('modalDevOwner').value
          : undefined;
      const btn = document.getElementById('modalAddBtn');
      const toast = document.getElementById('modalAddToast');

      btn.disabled = true;
      toast.textContent = '正在啟動雲端容器（首次約需 5–12 秒）...';
      try {
        await apiFetch('/accounts', {
          method: 'POST',
          body: JSON.stringify({ id, label: label || undefined, ownerId }),
        });
        selectedDeviceId = id;
        localStorage.setItem('ws_selected_device', id);
        closeAddDeviceModal();
        await refreshAll();
        if (currentUser?.role === 'admin') loadUsers();
        openPairModal(id);
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    function openPairModal(deviceId) {
      closeAllMenus();
      activePairDeviceId = deviceId;
      document.getElementById('pairModalTitle').textContent = 'Pair · ' + deviceId;
      document.getElementById('pairStatusText').textContent = '正在向 WhatsApp 取得最新 QR Code...';
      document.getElementById('pairCodeOut').innerHTML = '';
      document.getElementById('pairModal').classList.remove('hidden');

      document.getElementById('qrSvgBox').innerHTML = '載入中...';

      if (qrPollTimer) clearInterval(qrPollTimer);
      let pollFailures = 0;
      const poll = async () => {
        if (activePairDeviceId !== deviceId) return;
        try {
          const data = await apiFetch('/accounts/' + encodeURIComponent(deviceId) + '/qr');
          if (data.svg) {
            pollFailures = 0;
            renderQrSvg(data.svg);
          } else {
            throw new Error('伺服器未回傳 QR Code');
          }
        } catch (err) {
          pollFailures += 1;
          await refreshAll();
          const d = devices.find((x) => x.id === deviceId);
          if (d?.status === 'connected') {
            document.getElementById('pairStatusText').textContent = '✅ 已成功配對並連線！';
            setTimeout(closePairModal, 1400);
            return;
          }
          if (activePairDeviceId === deviceId) {
            const statusEl = document.getElementById('pairStatusText');
            if (d?.status === 'logged_out') {
              statusEl.textContent = '此裝置已登出，請先登出並刪除裝置，再重新新增配對。';
            } else {
              statusEl.textContent =
                '正在等待 QR Code…' +
                (pollFailures > 2 ? '（如持續冇反應，請撳「重新連線」）' : '');
            }
          }
        }
      };
      poll();
      qrPollTimer = setInterval(poll, 3000);
    }

    function closePairModal() {
      activePairDeviceId = null;
      if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null; }
      document.getElementById('pairModal').classList.add('hidden');
    }

    function renderQrSvg(svgMarkup) {
      const box = document.getElementById('qrSvgBox');
      if (!svgMarkup || svgMarkup.indexOf('<svg') === -1) {
        box.innerHTML = '<span style="color:#ef4444; font-size:12px;">QR Code 載入失敗，請撳「重新連線」</span>';
        return;
      }
      box.innerHTML = svgMarkup;
      const svgEl = box.querySelector('svg');
      if (!svgEl) {
        box.innerHTML = '<span style="color:#ef4444; font-size:12px;">QR Code 載入失敗，請撳「重新連線」</span>';
        return;
      }
      svgEl.setAttribute('width', '224');
      svgEl.setAttribute('height', '224');
      document.getElementById('pairStatusText').textContent = '請用手機 WhatsApp 掃描 QR Code（約每 20 秒自動更新）';
    }

    async function reconnectPairing() {
      const deviceId = activePairDeviceId;
      if (!deviceId) return;
      const statusEl = document.getElementById('pairStatusText');
      statusEl.textContent = '正在重新啟動配對連線...';
      try {
        await apiFetch('/accounts/' + encodeURIComponent(deviceId) + '/reconnect', { method: 'POST' });
        await refreshAll();
        statusEl.textContent = '正在重新取得 QR Code...';
      } catch (err) {
        statusEl.textContent = '重新連線失敗：' + err.message;
      }
    }

    async function refreshQrFromServer(deviceId) {
      try {
        const data = await apiFetch('/accounts/' + encodeURIComponent(deviceId) + '/qr');
        if (data.svg && activePairDeviceId === deviceId) renderQrSvg(data.svg);
      } catch {}
    }

    async function requestPhonePairCode() {
      if (!activePairDeviceId) return;
      const phone = document.getElementById('pairPhoneInput').value.trim();
      const out = document.getElementById('pairCodeOut');
      if (!phone) {
        out.innerHTML = '<div class="toast" style="color:#ef4444;">請輸入連國碼電話（如 85291234567）</div>';
        return;
      }
      out.innerHTML = '<div class="toast">正在產生 8 位數配對碼...</div>';
      try {
        const res = await apiFetch('/accounts/' + encodeURIComponent(activePairDeviceId) + '/pair-code', {
          method: 'POST',
          body: JSON.stringify({ phoneNumber: phone }),
        });
        out.innerHTML = '<div class="pair-code-box">' + escapeHtml(res.code) + '</div>';
      } catch (err) {
        out.innerHTML = '<div class="toast" style="color:#ef4444;">' + escapeHtml(err.message) + '</div>';
      }
    }

    async function reconnectDevice(id) {
      closeAllMenus();
      try {
        await apiFetch('/accounts/' + encodeURIComponent(id) + '/reconnect', { method: 'POST' });
        await refreshAll();
      } catch (err) {
        alert('重連失敗：' + err.message);
      }
    }

    async function deleteDevice(id) {
      closeAllMenus();
      if (!confirm('確定要登出並刪除裝置 "' + id + '" 嗎？')) return;
      try {
        await apiFetch('/accounts/' + encodeURIComponent(id), { method: 'DELETE' });
        await refreshAll();
        if (currentUser?.role === 'admin') loadUsers();
      } catch (err) {
        alert('刪除失敗：' + err.message);
      }
    }

    // --- Messaging Page ---

    function toggleMsgMode() {
      const mode = document.getElementById('msgMode').value;
      document.getElementById('msgTextSection').classList.toggle('hidden', mode !== 'text');
      document.getElementById('msgReactSection').classList.toggle('hidden', mode !== 'react');
    }

    async function handleSendMessage(e) {
      e.preventDefault();
      if (!selectedDeviceId) { alert('請先在右上角選取裝置'); return; }
      const to = document.getElementById('msgTo').value.trim();
      const mode = document.getElementById('msgMode').value;
      const btn = document.getElementById('sendMsgBtn');
      const toast = document.getElementById('sendMsgToast');

      const payload = { to };
      if (mode === 'react') {
        payload.reactMessageId = document.getElementById('msgReactId').value.trim();
        payload.reactEmoji = document.getElementById('msgReactEmoji').value.trim();
      } else {
        payload.text = document.getElementById('msgText').value.trim() || undefined;
        payload.mediaUrl = document.getElementById('msgMediaUrl').value.trim() || undefined;
      }

      btn.disabled = true;
      toast.textContent = '發送中...';
      try {
        const res = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/messages/send', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast.textContent = '✅ 已發送 (' + (res.waMessageId || 'OK') + ')';
        document.getElementById('msgText').value = '';
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    // --- Chats Inbox Page ---

    function formatChatTitle(jid, name) {
      if (name) {
        if (jid && jid.endsWith('@s.whatsapp.net')) {
          return name + ' (+' + jid.split('@')[0] + ')';
        }
        return name;
      }
      if (!jid) return '';
      if (jid.endsWith('@s.whatsapp.net')) return '+' + jid.split('@')[0];
      return jid;
    }

    function formatChatSub(jid) {
      if (!jid) return '';
      if (jid.endsWith('@s.whatsapp.net')) return '+' + jid.split('@')[0];
      if (jid.endsWith('@g.us')) return 'Group';
      if (jid.endsWith('@lid')) return 'LID · ' + jid.split('@')[0];
      return jid;
    }

    async function loadChatsList() {
      const sidebar = document.getElementById('chatSidebar');
      if (!selectedDeviceId) {
        sidebar.innerHTML = '<div style="padding:18px; color:var(--muted); font-size:13px;">尚未選取裝置</div>';
        return;
      }
      try {
        const data = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/chats');
        const chats = data.chats || [];
        chatNamesMap = {};
        for (const c of chats) {
          if (c.chat_name) chatNamesMap[c.chat_jid] = c.chat_name;
        }
        if (chats.length === 0) {
          sidebar.innerHTML = '<div style="padding:18px; color:var(--muted); font-size:13px;">此裝置暫無訊息紀錄</div>';
          return;
        }
        sidebar.innerHTML = chats.map((c) => {
          const title = formatChatTitle(c.chat_jid, c.chat_name);
          const sub = c.chat_name ? formatChatSub(c.chat_jid) + ' · ' : '';
          const avatarThumb = c.avatar_url
            ? '<img src="' + escapeHtml(c.avatar_url) + '" style="width:32px;height:32px;border-radius:50%;object-fit:cover;flex-shrink:0;" onerror="this.remove()" />'
            : '';
          return (
            '<div class="chat-list-item ' + (c.chat_jid === activeChatJid ? 'active' : '') + '" data-jid="' + escapeHtml(c.chat_jid) + '" onclick="openChatThread(\\'' + escapeHtml(c.chat_jid) + '\\')" style="display:flex;align-items:center;gap:10px;">' +
              avatarThumb +
              '<div style="min-width:0;flex:1;">' +
                '<div class="chat-jid">' + escapeHtml(title) + '</div>' +
                '<div class="chat-preview">' + escapeHtml(sub + (c.last_text || '[媒體訊息]')) + '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');

        if (!activeChatJid || !chats.some((c) => c.chat_jid === activeChatJid)) {
          openChatThread(chats[0].chat_jid);
        } else {
          openChatThread(activeChatJid);
        }
      } catch (err) {
        sidebar.innerHTML = '<div style="padding:18px; color:#ef4444; font-size:13px;">' + escapeHtml(err.message) + '</div>';
      }
    }

    async function openChatThread(chatJid) {
      activeChatJid = chatJid;
      const friendly = chatNamesMap[chatJid];
      const headerLabel = friendly
        ? (deviceDisplayLabel(selectedDeviceId) + ' · ' + friendly + ' (' + formatChatSub(chatJid) + ')')
        : (deviceDisplayLabel(selectedDeviceId) + ' · ' + formatChatTitle(chatJid, null));
      document.getElementById('chatThreadHeader').textContent = headerLabel;
      document.getElementById('quickReplyInput').disabled = false;
      document.getElementById('quickReplyBtn').disabled = false;

      document.querySelectorAll('.chat-list-item').forEach((el) => {
        el.classList.toggle('active', el.dataset.jid === chatJid);
      });

      const box = document.getElementById('chatMessagesBox');
      try {
        const data = await apiFetch(
          '/accounts/' + encodeURIComponent(selectedDeviceId) + '/messages?chatJid=' + encodeURIComponent(chatJid) + '&limit=60'
        );
        const msgs = (data.messages || []).reverse();
        box.innerHTML = msgs.map((m) => {
          const sourceTag = m.sent_by ? (escapeHtml(m.sent_by) + ' · ') : '';
          return (
            '<div class="bubble ' + (m.direction === 'out' ? 'out' : 'in') + '">' +
              '<div>' + escapeHtml(m.text || (m.media_key ? '[附件: ' + m.media_key + ']' : '')) + '</div>' +
              '<div class="bubble-time">' + sourceTag + escapeHtml(new Date(m.raw_timestamp).toLocaleTimeString('zh-HK', { hour12: false })) + '</div>' +
            '</div>'
          );
        }).join('');
        box.scrollTop = box.scrollHeight;
      } catch (err) {
        box.innerHTML = '<div style="color:#ef4444;">' + escapeHtml(err.message) + '</div>';
      }
    }

    async function handleQuickChatReply(e) {
      e.preventDefault();
      if (!selectedDeviceId || !activeChatJid) return;
      const input = document.getElementById('quickReplyInput');
      const text = input.value.trim();
      if (!text) return;

      input.value = '';
      try {
        await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/messages/send', {
          method: 'POST',
          body: JSON.stringify({ to: activeChatJid, text }),
        });
        await openChatThread(activeChatJid);
      } catch (err) {
        alert('發送失敗：' + err.message);
      }
    }

    // --- Contacts Page ---

    async function loadContactsPage() {
      const box = document.getElementById('contactsContainer');
      if (!selectedDeviceId) {
        box.innerHTML = '<div style="color:var(--muted);">請先選取裝置</div>';
        return;
      }
      const q = document.getElementById('contactSearchInput').value.trim();
      const qs = q ? ('?q=' + encodeURIComponent(q)) : '';
      try {
        const data = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/contacts' + qs);
        const contacts = data.contacts || [];
        if (contacts.length === 0) {
          box.innerHTML = '<div style="color:var(--muted);">暫無聯絡人資料，可點擊右上方「同步聯絡人 & 大頭貼」立即從 WhatsApp 同步。</div>';
          return;
        }
        box.innerHTML = contacts.map((c) => {
          const avatarHtml = c.avatar_url
            ? '<img src="' + escapeHtml(c.avatar_url) + '" alt="" onerror="this.remove()" />'
            : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
          const title = formatChatTitle(c.jid, c.name);
          const lidTag = c.lid ? ' <span class="badge neutral">LID: ' + escapeHtml(c.lid.split('@')[0]) + '</span>' : '';
          return (
            '<div class="table-row">' +
              '<div style="display:flex;align-items:center;gap:12px;">' +
                '<div class="avatar-circle" style="width:38px;height:38px;">' + avatarHtml + '</div>' +
                '<div>' +
                  '<div style="font-weight:700; font-size:14.5px;">' + escapeHtml(title) + lidTag + '</div>' +
                  '<div style="margin-top:4px;"><code class="code-inline">' + escapeHtml(c.jid) + '</code></div>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex; gap:8px;">' +
                '<button class="btn-outline" onclick="copyText(\\'' + escapeHtml(c.jid) + '\\')">複製 JID</button>' +
                '<button class="btn-outline" onclick="jumpSendToGroup(\\'' + escapeHtml(c.jid) + '\\')">發訊息</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      } catch (err) {
        box.innerHTML = '<div style="color:#ef4444;">讀取失敗：' + escapeHtml(err.message) + '</div>';
      }
    }

    async function syncContactsNow() {
      if (!selectedDeviceId) return;
      const btn = document.getElementById('syncContactsBtn');
      const toast = document.getElementById('contactsSyncToast');
      btn.disabled = true;
      toast.textContent = '正在向 WhatsApp 同步聯絡人、群組與大頭貼...';
      try {
        const res = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/contacts/sync', {
          method: 'POST',
        });
        toast.textContent = '✅ 同步完成（共 ' + (res.synced ?? 0) + ' 筆聯絡人／群組）';
        await refreshAll();
        await loadContactsPage();
      } catch (err) {
        toast.textContent = '❌ 同步失敗：' + err.message;
      } finally {
        btn.disabled = false;
      }
    }

    // --- Groups Page ---

    async function loadGroupsPage() {
      const box = document.getElementById('groupsContainer');
      if (!selectedDeviceId) {
        box.innerHTML = '<div style="color:var(--muted);">請先選取裝置</div>';
        return;
      }
      box.innerHTML = '<div style="color:var(--muted);">正在向 WhatsApp 讀取群組清單...</div>';
      try {
        const data = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/groups');
        const groups = data.groups || [];
        if (groups.length === 0) {
          box.innerHTML = '<div style="color:var(--muted);">此號碼目前未加入任何 WhatsApp 群組。</div>';
          return;
        }
        box.innerHTML = groups.map((g) =>
          '<div class="table-row">' +
            '<div>' +
              '<div style="font-weight:700; font-size:14.5px;">' + escapeHtml(g.subject) + ' <span class="badge neutral">' + g.size + ' 人</span></div>' +
              '<div style="margin-top:4px;"><code class="code-inline">' + escapeHtml(g.jid) + '</code></div>' +
            '</div>' +
            '<div style="display:flex; gap:8px;">' +
              '<button class="btn-outline" onclick="copyText(\\'' + escapeHtml(g.jid) + '\\')">複製 JID</button>' +
              '<button class="btn-outline" onclick="jumpSendToGroup(\\'' + escapeHtml(g.jid) + '\\')">發訊息到此群組</button>' +
            '</div>' +
          '</div>'
        ).join('');
      } catch (err) {
        box.innerHTML = '<div style="color:#ef4444;">無法讀取群組（請確認裝置為 Connected）：' + escapeHtml(err.message) + '</div>';
      }
    }

    function jumpSendToGroup(jid) {
      goPage('messaging');
      document.getElementById('msgTo').value = jid;
      document.getElementById('msgText').focus();
    }

    // --- Accounts (Admin Multi-User Management) ---

    async function loadUsers() {
      try {
        const data = await apiFetch('/users');
        users = data.users || [];
        syncOwnerSelects();
        renderUsersList();
      } catch {}
    }

    function syncOwnerSelects() {
      if (currentUser?.role !== 'admin') return;
      const owners = ['admin', ...users.map((u) => u.username)];
      document.getElementById('modalDevOwner').innerHTML = owners
        .map((o) => '<option value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</option>')
        .join('');

      const filter = document.getElementById('adminOwnerFilter');
      const prev = filter.value;
      filter.innerHTML =
        '<option value="">All accounts</option>' +
        owners.map((o) => '<option value="' + escapeHtml(o) + '">Account: ' + escapeHtml(o) + '</option>').join('');
      if (prev && owners.includes(prev)) filter.value = prev;
    }

    function renderUsersList() {
      const box = document.getElementById('usersListBox');
      if (users.length === 0) {
        box.innerHTML = '<div style="color:var(--muted); font-size:13.5px;">尚未建立任何內部子帳戶。</div>';
        return;
      }
      box.innerHTML = users.map((u) =>
        '<div class="table-row">' +
          '<div>' +
            '<div style="font-weight:700; font-size:15px; display:flex; align-items:center; gap:8px;">' +
              '<span>' + escapeHtml(u.username + (u.display_name ? ' · ' + u.display_name : '')) + '</span>' +
              '<span class="badge ' + (u.active ? 'ok' : 'err') + '">' + (u.active ? 'Active' : 'Disabled') + '</span>' +
              '<span class="badge neutral">Devices: ' + u.wa_account_count + ' / ' + u.max_wa_accounts + '</span>' +
            '</div>' +
            '<div style="margin-top:6px; font-size:12.5px; color:var(--muted);">' +
              'API Key: <code class="code-inline">' + escapeHtml(u.api_key) + '</code> ' +
              '<button class="btn-outline" style="padding:2px 8px;" onclick="copyText(\\'' + escapeHtml(u.api_key) + '\\')">複製</button>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '<button class="btn-outline" onclick="promptResetPw(\\'' + escapeHtml(u.username) + '\\')">重設密碼</button>' +
            '<button class="btn-outline" onclick="promptQuota(\\'' + escapeHtml(u.username) + '\\', ' + u.max_wa_accounts + ')">改配額</button>' +
            '<button class="btn-outline" onclick="rotateSubKey(\\'' + escapeHtml(u.username) + '\\')">換 Key</button>' +
            '<button class="btn-outline" onclick="toggleSubActive(\\'' + escapeHtml(u.username) + '\\', ' + (!u.active) + ')">' + (u.active ? '停用' : '啟用') + '</button>' +
            '<button class="btn-danger" onclick="deleteSubUser(\\'' + escapeHtml(u.username) + '\\')">刪除</button>' +
          '</div>' +
        '</div>'
      ).join('');
    }

    async function handleCreateUser(e) {
      e.preventDefault();
      const username = document.getElementById('uName').value.trim().toLowerCase();
      const displayName = document.getElementById('uDisplay').value.trim();
      const password = document.getElementById('uPass').value;
      const maxWaAccounts = Number(document.getElementById('uQuota').value);
      const toast = document.getElementById('uCreateToast');

      toast.textContent = '建立中...';
      try {
        await apiFetch('/users', {
          method: 'POST',
          body: JSON.stringify({ username, displayName, password, maxWaAccounts }),
        });
        toast.textContent = '✅ 已建立帳戶 ' + username;
        document.getElementById('uName').value = '';
        document.getElementById('uDisplay').value = '';
        document.getElementById('uPass').value = '';
        await loadUsers();
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      }
    }

    async function promptResetPw(username) {
      const pw = prompt('輸入帳戶 "' + username + '" 的新密碼（至少 6 字元）：');
      if (!pw) return;
      try {
        await apiFetch('/users/' + encodeURIComponent(username), {
          method: 'PATCH',
          body: JSON.stringify({ password: pw }),
        });
        alert('已更新密碼！');
      } catch (err) { alert(err.message); }
    }

    async function promptQuota(username, cur) {
      const val = prompt('設定 "' + username + '" 可綁定嘅裝置上限 (1–50)：', String(cur));
      if (!val) return;
      try {
        await apiFetch('/users/' + encodeURIComponent(username), {
          method: 'PATCH',
          body: JSON.stringify({ maxWaAccounts: Number(val) }),
        });
        await loadUsers();
      } catch (err) { alert(err.message); }
    }

    async function rotateSubKey(username) {
      if (!confirm('重新產生 "' + username + '" 的 API Key？舊 Key 會即時失效。')) return;
      try {
        await apiFetch('/users/' + encodeURIComponent(username) + '/rotate-key', { method: 'POST' });
        await loadUsers();
      } catch (err) { alert(err.message); }
    }

    async function toggleSubActive(username, active) {
      try {
        await apiFetch('/users/' + encodeURIComponent(username), {
          method: 'PATCH',
          body: JSON.stringify({ active }),
        });
        await loadUsers();
      } catch (err) { alert(err.message); }
    }

    async function deleteSubUser(username) {
      if (!confirm('確定要刪除帳戶 "' + username + '" 及其名下所有 WhatsApp 裝置嗎？')) return;
      try {
        await apiFetch('/users/' + encodeURIComponent(username), { method: 'DELETE' });
        await loadUsers();
        await refreshAll();
      } catch (err) { alert(err.message); }
    }

    async function handleChangeOwnPassword(e) {
      e.preventDefault();
      const currentPassword = document.getElementById('selfCurPw').value;
      const newPassword = document.getElementById('selfNewPw').value;
      const toast = document.getElementById('selfPwToast');
      try {
        await apiFetch('/auth/password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        toast.textContent = '✅ 密碼已更新';
        document.getElementById('selfCurPw').value = '';
        document.getElementById('selfNewPw').value = '';
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      }
    }

    // --- Webhooks & API Page ---

    function syncWebhooksPage() {
      const dev = devices.find((d) => d.id === selectedDeviceId);
      document.getElementById('whCardHeading').textContent =
        dev ? ('Outbound Webhook · 裝置：' + dev.id) : 'Outbound Webhook（請先選取裝置）';
      document.getElementById('whPageUrl').value = dev?.webhook_url || '';
      document.getElementById('whPageSecret').value = '';
      document.getElementById('whPageToast').textContent = '';

      const key = currentUser?.apiKey || '<YOUR_API_KEY>';
      const devId = selectedDeviceId || 'sales-hk';
      document.getElementById('apiKeyDisplay').textContent = key;
      document.getElementById('apiCurlSnippet').textContent = [
        'curl -X POST "' + location.origin + '/accounts/' + devId + '/messages/send" \\\\',
        '  -H "Authorization: Bearer ' + key + '" \\\\',
        '  -H "Content-Type: application/json" \\\\',
        "  -d '" + JSON.stringify({ to: '85291234567', text: 'Hello from internal ws-connector!' }) + "'",
      ].join('\\n');

      const wsProto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      document.getElementById('apiWsSnippet').textContent =
        wsProto + location.host + '/ws?token=' + key;
    }

    async function saveWebhookPage(e) {
      e.preventDefault();
      if (!selectedDeviceId) { alert('請先建立並選取裝置'); return; }
      const urlVal = document.getElementById('whPageUrl').value.trim();
      const secVal = document.getElementById('whPageSecret').value;
      const toast = document.getElementById('whPageToast');

      toast.textContent = '儲存中...';
      try {
        const body = { webhookUrl: urlVal || null };
        if (secVal !== '') body.webhookSecret = secVal;
        await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/webhook', {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        toast.textContent = '✅ 已儲存';
        await refreshAll();
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      }
    }

    async function testWebhookPage() {
      if (!selectedDeviceId) return;
      const toast = document.getElementById('whPageToast');
      toast.textContent = '發送測試 Ping 中...';
      try {
        const res = await apiFetch('/accounts/' + encodeURIComponent(selectedDeviceId) + '/webhook/test', {
          method: 'POST',
        });
        toast.textContent = res.ok ? ('✅ 成功 (HTTP ' + res.status + ')') : ('⚠️ HTTP ' + res.status);
      } catch (err) {
        toast.textContent = '❌ ' + err.message;
      }
    }

    async function rotateMyApiKey() {
      if (!confirm('重新產生你的 API Key？舊 Key 會即時失效。')) return;
      try {
        const res = await apiFetch('/auth/rotate-key', { method: 'POST' });
        currentUser.apiKey = res.apiKey;
        syncWebhooksPage();
      } catch (err) { alert(err.message); }
    }

    // --- Settings Page ---

    function renderSettingsPage() {
      document.getElementById('settingsStatusText').innerHTML =
        '<div><strong>登入身分：</strong> ' + escapeHtml(currentUser?.username) + ' (' + escapeHtml(currentUser?.role) + ')</div>' +
        '<div><strong>Cloudflare Container 狀態：</strong> ' + escapeHtml(lastContainerState) + '</div>' +
        '<div><strong>已註冊 WhatsApp 裝置數：</strong> ' + devices.length + '</div>' +
        '<div><strong>版本 (Version)：</strong> <code class="code-inline">v__APP_VERSION__</code> · commit <code class="code-inline">__BUILD_TAG__</code></div>' +
        '<div style="font-size:12px; opacity:.75;"><strong>Worker version ID：</strong> __BUILD_ID__ · 部署 __BUILD_TIME__</div>';
    }

    // --- Live WebSocket ---

    function connectWebSocket() {
      if (ws) { try { ws.close(); } catch {} }
      if (!sessionToken) return;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const dot = document.getElementById('wsDot');
      dot.className = 'dot warn';

      ws = new WebSocket(proto + '//' + location.host + '/ws?token=' + encodeURIComponent(sessionToken));
      ws.onopen = () => { dot.className = 'dot ok'; };
      ws.onmessage = async (ev) => {
        try {
          const event = JSON.parse(ev.data);
          if (event.type === 'connection.update') {
            if (event.data.qr && activePairDeviceId === event.accountId) {
              await refreshQrFromServer(event.accountId);
            }
            if (event.data.status === 'connected' && activePairDeviceId === event.accountId) {
              document.getElementById('pairStatusText').textContent = '✅ 已成功配對並連線！';
              setTimeout(closePairModal, 1300);
            }
            await refreshAll();
          } else if (event.type === 'message.received') {
            if (activePage === 'chats' && event.accountId === selectedDeviceId) {
              await loadChatsList();
            }
          }
        } catch {}
      };
      ws.onclose = () => {
        dot.className = 'dot err';
        if (sessionToken) setTimeout(connectWebSocket, 3000);
      };
    }

    // Auto-restore session
    if (sessionToken) {
      apiFetch('/auth/me')
        .then((res) => {
          currentUser = res.user;
          enterApp();
        })
        .catch(() => {
          sessionToken = '';
          localStorage.removeItem('ws_connector_session');
          sessionStorage.removeItem('ws_connector_session');
        });
    }
  </script>
</body>
</html>
`;
