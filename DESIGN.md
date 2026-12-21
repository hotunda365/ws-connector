# 個人多帳號 WhatsApp Connector 架構規格書

> **技術棧：** 純 Cloudflare 全家桶 — Cloudflare Workers + Durable Objects（內置 SQLite）+ Cloudflare Containers（Node.js / TypeScript / Baileys）+ D1（SQLite）+ R2（Object Storage）  
> **目標：** 零外部資料庫依賴、無需屋企長開電腦、支援綁定多個個人 WhatsApp 帳號、提供穩定 HTTP / WebSocket API 俾外部 Apps 或 AI Agents 呼叫。

---

## 1. 系統總覽（System Architecture）

```mermaid
flowchart LR
    Clients["Apps / AI Agents"] <-->|"HTTPS / WSS (Bearer Token)"| Worker["Cloudflare Worker (API Gateway)"]
    Worker <--> DO["Durable Object (WhatsAppHub + DO SQLite)"]
    DO <-->|"Keep-Alive Alarm + Internal HTTP/WS"| Container["Cloudflare Container (Node.js + Baileys)"]
    Container <-->|"Multi-Account Sockets"| WA["WhatsApp Servers"]
    DO -->|"歷史訊息紀錄"| D1["Cloudflare D1 (SQLite)"]
    DO -->|"圖片 / 語音 / 文件"| R2["Cloudflare R2"]
```

### 各層職責
1. **Cloudflare Worker（入口閘道）**
   - 驗證外部 Client 嘅 `Authorization: Bearer <API_TOKEN>`。
   - 將 HTTP / WebSocket 請求路由至 `WhatsAppHub` Durable Object。
   - 提供媒體代理下載 Endpoint（從 R2 安全讀取檔案，唔使公開 Bucket）。
   - 提供 Cron Trigger 作為外部健康檢查（Dead-man's Switch），斷線超時可發告警。
2. **Durable Object — `WhatsAppHub`（狀態中樞 & DO SQLite）**
   - 管理所有已連線嘅外部 WebSocket Clients（Apps / Agents），將 WhatsApp 事件即時廣播（Fan-out）。
   - 使用 **DO 內置 SQLite** 儲存 `wa_accounts`、`wa_auth_state`（高頻讀寫 Signal 金鑰）同 `wa_outbox`（指令隊列 & 冪等性去重），零外部網絡延遲。
   - 透過 **DO Alarm** 定時（例如每 60 秒）喚醒／Ping 住 Container，防止 Container 因閒置而休眠。
   - 維護短期指令隊列：當 Container 剛好重連緊（1–2 秒）時，暫存發送請求，連返後即刻補發。
3. **Cloudflare Container（Node.js 20+ / TypeScript + `@whiskeysockets/baileys`）**
   - 單一 Container 內以 `Map<accountId, WASocket>` 管理多個 WhatsApp 帳號。
   - 每個帳號各有獨立嘅發送限流隊列（Rate Limiter + Jitter）與重連機制。
   - 透過 Internal Bridge API 向 `WhatsAppHub` DO 讀寫 Signal Auth 金鑰（Container 內配合 Memory Write-Through Cache 加速），**完全不依賴 Container 本機臨時磁碟**。
4. **Cloudflare D1 & R2（長期儲存）**
   - **D1（SQLite）：** 儲存長期歷史訊息紀錄 `wa_messages`，方便按對話、時間分頁查詢。
   - **R2：** 儲存收發嘅圖片、語音、文件（無 Egress 流出流量費）。

---

## 2. 專案目錄結構（建議）

```text
WS-Server/
├── DESIGN.md
├── package.json
├── tsconfig.json
├── wrangler.jsonc              # Worker + DO SQLite + Container + D1 + R2 設定
├── Dockerfile                  # Cloudflare Container 映像檔（Node.js 20-slim）
├── migrations/
│   └── 0001_d1_init.sql        # D1 歷史訊息表結構與索引
└── src/
    ├── gateway/                # 跑喺 Cloudflare Worker + DO
    │   ├── index.ts            # Worker fetch / scheduled 入口、Bearer Auth、R2 媒體讀取
    │   ├── hub.ts              # WhatsAppHub Durable Object（WS Fan-out + DO SQLite + Alarm）
    │   └── do-schema.ts        # DO 內置 SQLite 初始化（wa_accounts / wa_auth_state / wa_outbox）
    ├── container/              # 跑喺 Cloudflare Container（Node.js）
    │   ├── server.ts           # Internal HTTP / WS Server（對接 DO）
    │   ├── manager.ts          # Multi-Account Baileys Socket Manager
    │   ├── auth-bridge.ts      # useDOAuthState（Memory Cache + 同步寫入 DO SQLite）
    │   ├── send-queue.ts       # 每帳號獨立限流隊列（Rate Limit + Jitter）
    │   └── media.ts            # 下載 WhatsApp 媒體並經 DO/Worker 寫入 R2
    └── shared/
        └── types.ts            # 共用 API / WebSocket 事件型別定義
```

---

## 3. SQLite 資料庫 Schema

### 3.1 Durable Object 內置 SQLite（低延遲核心狀態）

#### `wa_accounts`（已綁定帳號）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `id` | `TEXT PRIMARY KEY` | 帳號代號（例如 `personal`、`work`） |
| `label` | `TEXT` | 顯示名稱 |
| `phone_number` | `TEXT` | 配對成功後寫入嘅電話號碼 |
| `status` | `TEXT NOT NULL` | `disconnected` \| `qr_required` \| `connecting` \| `connected` \| `logged_out` |
| `last_connected_at` | `INTEGER` | 最近成功連線時間（Unix ms） |
| `created_at` | `INTEGER NOT NULL` | 建立時間（Unix ms） |

#### `wa_auth_state`（Baileys Signal 金鑰持久化）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `account_id` | `TEXT NOT NULL` | 對應 `wa_accounts(id)`（`ON DELETE CASCADE`） |
| `key_type` | `TEXT NOT NULL` | `'creds'` 或 Signal key 類型（`'pre-key'`、`'session'`、`'sender-key'` 等） |
| `key_id` | `TEXT NOT NULL` | 金鑰 ID（`creds` 固定為 `'default'`） |
| `data` | `TEXT NOT NULL` | 經 Baileys `BufferJSON` 序列化後嘅 JSON 字串 |
| `updated_at` | `INTEGER NOT NULL` | 更新時間（Unix ms） |
| **PRIMARY KEY** | `(account_id, key_type, key_id)` | 複合主鍵，支援高頻單筆 Upsert |

#### `wa_outbox`（發送冪等性 & 緩衝隊列）
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `idempotency_key` | `TEXT PRIMARY KEY` | Client 提供嘅唯一鍵，防止重試重複發送 |
| `account_id` | `TEXT NOT NULL` | 發送帳號 |
| `payload` | `TEXT NOT NULL` | JSON：`{ to, text, mediaUrl, replyToId }` |
| `status` | `TEXT NOT NULL` | `'queued'` \| `'sent'` \| `'failed'` |
| `wa_message_id` | `TEXT` | 發送成功後取得嘅 WhatsApp Message ID |
| `error` | `TEXT` | 失敗原因（如有） |
| `created_at` | `INTEGER NOT NULL` | 建立時間（Unix ms） |

---

### 3.2 Cloudflare D1 SQLite（`0001_d1_init.sql` — 歷史訊息查詢）

#### `wa_messages`
| 欄位 | 型別 | 說明 |
| :--- | :--- | :--- |
| `id` | `TEXT PRIMARY KEY` | 系統內部 UUID |
| `account_id` | `TEXT NOT NULL` | 所屬帳號 |
| `wa_message_id` | `TEXT NOT NULL` | WhatsApp 原生 Message ID（配合 `account_id` 設 `UNIQUE` 索引去重） |
| `chat_jid` | `TEXT NOT NULL` | 對話 JID（個人或群組） |
| `sender_jid` | `TEXT NOT NULL` | 發送者 JID |
| `is_group` | `INTEGER NOT NULL` | `0` 或 `1` |
| `direction` | `TEXT NOT NULL` | `'in'` \| `'out'` |
| `text` | `TEXT` | 文字內容 / Caption |
| `media_key` | `TEXT` | Cloudflare R2 Object Key（如有） |
| `media_mime` | `TEXT` | MIME Type（如有） |
| `quoted_id` | `TEXT` | 回覆嘅原生 Message ID（如有） |
| `status` | `TEXT NOT NULL` | `'received'` \| `'sent'` \| `'delivered'` \| `'read'` |
| `raw_timestamp` | `INTEGER NOT NULL` | WhatsApp 訊息 Unix 時間戳（ms） |
| `created_at` | `INTEGER NOT NULL` | 寫入時間（Unix ms） |

- 索引建議：`CREATE UNIQUE INDEX idx_wa_msg_dedup ON wa_messages(account_id, wa_message_id);`
- 查詢索引：`CREATE INDEX idx_wa_msg_chat ON wa_messages(account_id, chat_jid, raw_timestamp DESC);`

---

## 4. 對外 API 規格

所有請求均須帶 Header：`Authorization: Bearer <API_TOKEN>`（WebSocket 可用 `Authorization` Header 或 `?token=<API_TOKEN>`）。

### 4.1 HTTP Endpoints

| Method | Path | 說明 |
| :--- | :--- | :--- |
| `GET` | `/health` | 回傳 Gateway、Container 同所有帳號即時連線狀態 |
| `GET` | `/accounts` | 列出所有已註冊帳號及狀態 |
| `POST` | `/accounts` | 新增帳號槽位並啟動 QR 配對（Body: `{ id, label? }`） |
| `GET` | `/accounts/:accountId/qr` | 取得最新 QR Code 字串（及 expiry）以便前端或終端機顯示 |
| `POST` | `/accounts/:accountId/reconnect` | 手動觸發重連（無需重新掃碼） |
| `DELETE` | `/accounts/:accountId` | 登出 WhatsApp 並清除該帳號嘅 `wa_auth_state` |
| `POST` | `/accounts/:accountId/messages/send` | 發送文字／多媒體訊息（Body: `{ to, text?, mediaUrl?, replyToId?, idempotencyKey? }`） |
| `GET` | `/accounts/:accountId/messages` | 從 D1 查詢歷史訊息（Query: `chatJid`, `limit`, `before`） |
| `GET` | `/media/:key` | 經 Worker 驗證 Token 後從 R2 串流讀取多媒體檔案 |

### 4.2 WebSocket 串流（`wss://<worker-domain>/ws`）

- 支援兩種模式：
  - **全帳號匯流：** `wss://<worker-domain>/ws`
  - **單帳號訂閱：** `wss://<worker-domain>/ws?accountId=personal`

#### Server → Client 事件格式
```json
{
  "type": "message.received",
  "accountId": "personal",
  "timestamp": 1766282400000,
  "data": {
    "id": "3EB0...",
    "chatJid": "85291234567@s.whatsapp.net",
    "senderJid": "85291234567@s.whatsapp.net",
    "isGroup": false,
    "text": "Hello!",
    "media": {
      "key": "personal/85291234567/3EB0.jpg",
      "mime": "image/jpeg",
      "url": "https://<worker-domain>/media/personal%2F85291234567%2F3EB0.jpg"
    },
    "quotedId": null
  }
}
```
其他事件類型：
- `connection.update`：`{ status: "qr_required" | "connecting" | "connected" | "disconnected" | "logged_out", qr?: string, reason?: string }`
- `message.ack`：`{ waMessageId, chatJid, status: "sent" | "delivered" | "read" }`

#### Client → Server 指令格式
```json
{
  "type": "message.send",
  "requestId": "req-123",
  "accountId": "personal",
  "data": {
    "to": "85291234567@s.whatsapp.net",
    "text": "收到，即刻幫你處理！",
    "idempotencyKey": "msg-uuid-001"
  }
}
```
其他指令類型：
- `presence.update`：`{ chatJid, presence: "composing" | "paused" }`

---

## 5. 穩定性與防封號策略

1. **Auth State 雙層保護（Memory Cache + DO SQLite）：**
   - Container 啟動時從 `WhatsAppHub` DO SQLite 一次性載入帳號金鑰；運行期間 `creds.update` 與 `keys.set` 即時同步回寫 DO SQLite，確保 Container 重啟或重新部署後**唔使重掃 QR Code**。
2. **斷線分類處理：**
   - 遇到 `515 restartRequired`、`408 timedOut`、`connectionClosed`：以指數退避（1s → 2s → 4s → 最大 30s）自動重連。
   - 遇到 `401 loggedOut`：停止自動重連、更新狀態為 `logged_out`，並透過 WS 廣播通知需要重新掃 QR Code。
3. **Keep-Alive 防休眠：**
   - `WhatsAppHub` DO 透過 Alarm 每 60 秒檢查一次：只要有任何帳號處於非 `logged_out` 狀態，就向 Container 發送 `/internal/ping` 保持連線長開。
4. **每帳號獨立發送限流：**
   - 每個 `accountId` 各自維護一條 FIFO Queue，每條訊息之間加入隨機延遲（例如 `800ms–1500ms`），避免短時間連發觸發 WhatsApp 風控。
5. **個人帳號使用守則：**
   - 主手機需保持每 14 日內至少上線一次。
   - 每個帳號最多只可綁定 4 個伴侶裝置。
