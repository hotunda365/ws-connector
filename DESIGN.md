# 企業內部多帳號 WhatsApp Connector 架構規格書

> **技術棧：** 純 Cloudflare 全家桶 — Cloudflare Workers + Durable Objects（內置 SQLite）+ Cloudflare Containers（Node.js / TypeScript / Baileys）+ D1（SQLite）+ R2（Object Storage）  
> **目標：** 零外部資料庫依賴、無需屋企長開電腦、支援多部門／多帳戶權限隔離、GOWA 風格 Web 管理控制台、綁定多個 WhatsApp 帳號、並提供穩定 HTTP / WebSocket / Webhook API 俾內部系統（n8n / ERP / AI Agents）使用。

---

## 1. 系統總覽（System Architecture）

```mermaid
flowchart LR
    UI["Web 控制台 UI (GOWA 風格)"] <-->|"HTTPS / WSS (Session / API Key)"| Worker["Cloudflare Worker (API Gateway)"]
    Clients["內部系統 / n8n / AI Agents"] <-->|"HTTPS / WSS (Bearer API Key)"| Worker
    Worker <--> DO["Durable Object (WhatsAppHub + DO SQLite)"]
    DO <-->|"Keep-Alive Alarm + Internal HTTP"| Container["Cloudflare Container (Node.js + Baileys)"]
    Container <-->|"Multi-Account Sockets"| WA["WhatsApp Servers"]
    DO -->|"歷史訊息 / Chats"| D1["Cloudflare D1 (SQLite)"]
    DO -->|"圖片 / 語音 / 文件"| R2["Cloudflare R2"]
    DO -->|"HMAC Webhook (3x Retry)"| Webhooks["外部 Webhook (n8n / ERP)"]
```

### 各層職責
1. **Cloudflare Worker（入口閘道 & Web UI）**
   - 於 `/` 及 `/ui` 提供 GOWA 風格單頁式管理控制台（無外部 CDN 依賴，支援淺色／深色模式）。
   - 驗證內部橋接請求（`INTERNAL_TOKEN`）及提供租戶隔離嘅 R2 媒體代理下載（`/media/:key`）。
   - 將認證、帳戶管理、WhatsApp API 與 WebSocket 請求轉發至 `WhatsAppHub` Durable Object。
   - 提供每 2 分鐘執行一次嘅 Cron Trigger（`*/2 * * * *`），透過 `/internal/keepalive` 保持運作中帳號嘅 Container 長連。
2. **Durable Object — `WhatsAppHub`（狀態中樞、RBAC & DO SQLite）**
   - **多用戶權限隔離（RBAC）：** 內建 `admin`（由 `ADMIN_PASSWORD` / `API_TOKEN` 登入）及 `panel_users` 子帳戶（PBKDF2-SHA256 100,000 次雜湊密碼、HMAC 簽名 7 日 `sess_...` Session Token、獨立 `wsa_...` API Key、以及 WhatsApp 裝置數量配額）。
   - **WebSocket Hibernation Hub：** 支援按 `role:admin`、`owner:<username>` 及 `acct:<accountId>` 標籤精準廣播事件，確保子帳戶只收到自己名下裝置嘅事件。
   - **DO 內置 SQLite：** 儲存 `panel_users`、`wa_accounts`（含 `owner_id` 與 Webhook 設定）、`wa_auth_state`（Baileys Signal 金鑰）及 `wa_outbox`（指令隊列 & 冪等性去重）。
   - **Outbound Webhook 投遞：** 支援為每個 WhatsApp 裝置設定獨立 `webhook_url` 與 `webhook_secret`，以 `X-WS-Signature: sha256=...` 簽章並最多自動重試 3 次。
   - **QR Code 伺服器端 SVG 生成：** 使用 `uqr` 即時將 WhatsApp QR 字串轉為 SVG，無需依賴第三方瀏覽器 CDN。
3. **Cloudflare Container（Node.js 20+ / TypeScript + `@whiskeysockets/baileys`）**
   - 單一 `lite` Container 內以 `Map<accountId, AccountSession>` 管理多個 WhatsApp 帳號。
   - 每個帳號各有獨立嘅發送限流隊列（FIFO + 800–1500ms 隨機延遲）與指數退避重連機制。
   - 支援 **QR Code 配對** 及 **8 位數電話配對碼（Pairing Code）**，以及查詢已加入群組清單（`@g.us` JID）。
   - 透過 Internal Bridge API 向 `WhatsAppHub` DO SQLite 讀寫 Signal Auth 金鑰（配合 Memory Write-Through Cache），**不依賴 Container 本機臨時磁碟**。
4. **Cloudflare D1 & R2（長期儲存）**
   - **D1（SQLite）：** 儲存收發雙向歷史訊息 `wa_messages`，支援 Chats 對話列表及按對話／時間分頁查詢。
   - **R2：** 儲存收發嘅圖片、語音、文件（無 Egress 流出流量費）。

---

## 2. 專案目錄結構

```text
ws-connector/
├── DESIGN.md
├── Dockerfile                  # Node.js 20-slim + git（供 Baileys 依賴安裝）
├── .dockerignore
├── package.json                # Worker 依賴（@cloudflare/containers, uqr, wrangler）
├── tsconfig.json
├── wrangler.jsonc              # Worker + DO SQLite + Container + D1 + R2 + Cron 設定
├── migrations/
│   └── 0001_d1_init.sql        # D1 歷史訊息表結構與索引
├── src/
│   ├── gateway/                # 跑喺 Cloudflare Worker + DO
│   │   ├── index.ts            # Worker fetch / scheduled 入口、UI 路由、R2 媒體代理
│   │   ├── hub.ts              # WhatsAppHub Durable Object（RBAC + WS + DO SQLite + Webhooks）
│   │   ├── do-schema.ts        # DO 內置 SQLite 初始化與自動欄位升級
│   │   ├── crypto-auth.ts      # PBKDF2 密碼雜湊、HMAC Session Token & Webhook 簽章
│   │   └── ui.ts               # GOWA 風格企業內部多帳戶 Web 控制台
│   └── shared/
│       └── types.ts            # 共用 API / Auth / WebSocket 型別定義
└── container/                  # 跑喺 Cloudflare Container（Node.js）
    ├── package.json            # Container 依賴（@whiskeysockets/baileys, pino, tsx）
    ├── tsconfig.json
    └── src/
        ├── server.ts           # Internal HTTP Server（Port 8080）
        ├── manager.ts          # Multi-Account Baileys Manager（QR / Pairing Code / Groups / Send）
        ├── auth-bridge.ts      # useBridgeAuthState（Memory Cache + 同步寫入 DO SQLite）
        ├── send-queue.ts       # 每帳號獨立限流隊列（Rate Limit + Jitter）
        └── media.ts            # 下載 WhatsApp 媒體並經 Worker 上傳至 R2
```

---

## 3. SQLite 資料庫 Schema

### 3.1 Durable Object 內置 SQLite（低延遲核心狀態）

#### `panel_users`（控制台內部帳戶與 API Key）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `username` | `TEXT PRIMARY KEY` | 登入帳號名稱（不可為 `admin`） |
| `display_name` | `TEXT` | 部門或同事顯示名稱 |
| `password_hash` | `TEXT NOT NULL` | PBKDF2-SHA256（100,000 次）雜湊 |
| `password_salt` | `TEXT NOT NULL` | 隨機 16-byte Salt（Hex） |
| `api_key` | `TEXT NOT NULL UNIQUE` | 專屬 `wsa_...` Bearer API Key |
| `max_wa_accounts` | `INTEGER NOT NULL DEFAULT 5` | 允許綁定嘅 WhatsApp 裝置數量上限 |
| `active` | `INTEGER NOT NULL DEFAULT 1` | `1` 啟用 / `0` 停用 |
| `created_at` | `INTEGER NOT NULL` | 建立時間（Unix ms） |

#### `wa_accounts`（已綁定 WhatsApp 裝置）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `id` | `TEXT PRIMARY KEY` | 裝置代號（例如 `hotunda`、`sales_hk`） |
| `owner_id` | `TEXT NOT NULL DEFAULT 'admin'` | 所屬帳戶名稱（`admin` 或 `panel_users.username`） |
| `label` | `TEXT` | 顯示名稱 |
| `phone_number` | `TEXT` | 配對成功後寫入嘅電話號碼 |
| `status` | `TEXT NOT NULL` | `disconnected` \| `qr_required` \| `connecting` \| `connected` \| `logged_out` |
| `webhook_url` | `TEXT` | 裝置專屬 Outbound Webhook URL（可空） |
| `webhook_secret` | `TEXT` | HMAC-SHA256 簽章密鑰（可空） |
| `last_connected_at` | `INTEGER` | 最近成功連線時間（Unix ms） |
| `created_at` | `INTEGER NOT NULL` | 建立時間（Unix ms） |

#### `wa_auth_state`（Baileys Signal 金鑰持久化）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `account_id` | `TEXT NOT NULL` | 對應 `wa_accounts(id)` |
| `key_type` | `TEXT NOT NULL` | `'creds'` 或 Signal key 類型（`'pre-key'`、`'session'`、`'sender-key'` 等） |
| `key_id` | `TEXT NOT NULL` | 金鑰 ID（`creds` 固定為 `'default'`） |
| `data` | `TEXT NOT NULL` | 經 Baileys `BufferJSON` 序列化後嘅 JSON 字串 |
| `updated_at` | `INTEGER NOT NULL` | 更新時間（Unix ms） |
| **PRIMARY KEY** | `(account_id, key_type, key_id)` | 複合主鍵，支援高頻單筆 Upsert |

#### `wa_outbox`（發送冪等性 & 緩衝隊列）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `idempotency_key` | `TEXT PRIMARY KEY` | Client 提供嘅唯一鍵，防止重試重複發送 |
| `account_id` | `TEXT NOT NULL` | 發送裝置 |
| `payload` | `TEXT NOT NULL` | JSON：`{ to, text, mediaUrl, reactEmoji, reactMessageId, replyToId }` |
| `status` | `TEXT NOT NULL` | `'queued'` \| `'sent'` \| `'failed'` |
| `wa_message_id` | `TEXT` | 發送成功後取得嘅 WhatsApp Message ID |
| `error` | `TEXT` | 失敗原因（如有） |
| `created_at` | `INTEGER NOT NULL` | 建立時間（Unix ms） |

---

### 3.2 Cloudflare D1 SQLite（`0001_d1_init.sql` — 歷史訊息與對話紀錄）

#### `wa_messages`
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `id` | `TEXT PRIMARY KEY` | 系統內部 UUID |
| `account_id` | `TEXT NOT NULL` | 所屬裝置 |
| `wa_message_id` | `TEXT NOT NULL` | WhatsApp 原生 Message ID（配合 `account_id` 設 `UNIQUE` 索引去重） |
| `chat_jid` | `TEXT NOT NULL` | 對話 JID（個人或群組） |
| `sender_jid` | `TEXT NOT NULL` | 發送者 JID（發出訊息為 `'me'`） |
| `is_group` | `INTEGER NOT NULL` | `0` 或 `1` |
| `direction` | `TEXT NOT NULL` | `'in'` \| `'out'` |
| `text` | `TEXT` | 文字內容 / Caption |
| `media_key` | `TEXT` | Cloudflare R2 Object Key 或媒體 URL（如有） |
| `media_mime` | `TEXT` | MIME Type（如有） |
| `quoted_id` | `TEXT` | 回覆嘅原生 Message ID（如有） |
| `status` | `TEXT NOT NULL` | `'received'` \| `'sent'` \| `'delivered'` \| `'read'` |
| `raw_timestamp` | `INTEGER NOT NULL` | WhatsApp 訊息 Unix 時間戳（ms） |
| `created_at` | `INTEGER NOT NULL` | 寫入時間（Unix ms） |

- 去重索引：`CREATE UNIQUE INDEX idx_wa_msg_dedup ON wa_messages(account_id, wa_message_id);`
- 查詢索引：`CREATE INDEX idx_wa_msg_chat ON wa_messages(account_id, chat_jid, raw_timestamp DESC);`

---

## 4. 對外 API 規格

除 `GET /`、`GET /ui` 及 `POST /auth/login` 外，所有請求均須帶 `Authorization: Bearer <TOKEN>`（支援 `API_TOKEN`、子帳戶 `wsa_...` API Key 或 7 日 `sess_...` Session Token；WebSocket 可用 `?token=<TOKEN>`）。

### 4.1 認證與內部帳戶管理（Auth & Multi-User RBAC）

| Method | Path | 權限 | 說明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | 公開 | 以 `{ username, password }` 登入，回傳 7 日 `sess_...` Token 與使用者資訊 |
| `GET` | `/auth/me` | 已登入 | 取得當前登入身分、角色、配額與 API Key |
| `POST` | `/auth/password` | 子帳戶 | 更改自己嘅登入密碼（`{ currentPassword, newPassword }`） |
| `POST` | `/auth/rotate-key` | 子帳戶 | 重新產生自己嘅 `wsa_...` API Key |
| `GET` | `/users` | Admin | 列出所有子帳戶、裝置用量與 API Key |
| `POST` | `/users` | Admin | 建立子帳戶（`{ username, displayName?, password, maxWaAccounts? }`） |
| `PATCH` | `/users/:username` | Admin | 重設密碼、改配額、或停用／啟用帳戶 |
| `POST` | `/users/:username/rotate-key` | Admin | 重新產生指定子帳戶嘅 API Key |
| `DELETE` | `/users/:username` | Admin | 刪除子帳戶並登出清除其名下所有 WhatsApp 裝置 |

### 4.2 WhatsApp 裝置、配對、收發與 Webhook Endpoints

| Method | Path | 說明 |
| :--- | :--- | :--- |
| `GET` | `/health` | 回傳 Gateway、Container 同權限範圍內所有裝置狀態（Admin 可加 `?owner=` 篩選） |
| `GET` | `/accounts` | 列出權限範圍內已註冊裝置 |
| `POST` | `/accounts` | 新增裝置並啟動配對（Body: `{ id, label?, ownerId? }`） |
| `GET` | `/accounts/:accountId/qr` | 取得最新 QR 字串及 **伺服器端生成嘅 SVG**（`{ qr, svg, updatedAt }`） |
| `POST` | `/accounts/:accountId/pair-code` | 以電話號碼取得 8 位數 WhatsApp 配對碼（Body: `{ phoneNumber }`） |
| `POST` | `/accounts/:accountId/reconnect` | 手動觸發重連（無需重新掃碼） |
| `DELETE` | `/accounts/:accountId` | 登出 WhatsApp 並清除該裝置嘅 `wa_auth_state` |
| `GET` | `/accounts/:accountId/groups` | 列出該裝置已加入嘅所有 WhatsApp 群組（`jid`, `subject`, `size`） |
| `PUT` | `/accounts/:accountId/webhook` | 設定裝置專屬 `webhookUrl` 與 `webhookSecret` |
| `POST` | `/accounts/:accountId/webhook/test` | 發送測試 Ping 到已設定嘅 Webhook URL |
| `POST` | `/accounts/:accountId/messages/send` | 發送文字、媒體或 Reaction（`{ to, text?, mediaUrl?, mediaMime?, reactEmoji?, reactMessageId?, replyToId?, idempotencyKey? }`） |
| `GET` | `/accounts/:accountId/chats` | 從 D1 列出最近對話清單 |
| `GET` | `/accounts/:accountId/messages` | 從 D1 查詢歷史訊息（Query: `chatJid`, `limit`, `before`） |
| `GET` | `/media/:key` | 經 Worker + DO 權限驗證後從 R2 串流讀取多媒體檔案 |

### 4.3 WebSocket 串流（`wss://<worker-domain>/ws`）

- **全帳號匯流：** `wss://<worker-domain>/ws?token=<TOKEN>`（自動按登入身分過濾所屬裝置）
- **單裝置訂閱：** `wss://<worker-domain>/ws?accountId=hotunda&token=<TOKEN>`

---

## 5. Secrets 與穩定性機制

1. **Cloudflare Secrets（不存於 Git）：**
   - `API_TOKEN`：管理員 Master API Key。
   - `ADMIN_PASSWORD`：控制台 `admin` 登入密碼。
   - `INTERNAL_TOKEN`：Worker/DO 與 Container 內部通訊密鑰，同時用作 Session HMAC 簽章密鑰。
2. **Auth State 雙層保護：** Container 記憶體快取 + DO SQLite 同步持久化，部署或重啟後唔使重掃 QR Code。
3. **斷線分類重連 & Keep-Alive：** 正常斷線指數退避（1s → 最大 30s）；`401 loggedOut` 停止重連並通知重新配對；2 分鐘 Cron + DO `onActivityExpired` 保持運作中帳號長開。
4. **防封號與安全：** 每帳號獨立 FIFO 發送限流（800–1500ms 隨機延遲）；建議於正式環境前面加上 **Cloudflare Access（Zero Trust）** 並將 GitHub Repo 設為 Private。
