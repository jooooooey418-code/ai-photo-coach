# AI 攝影教練

手機上的即時構圖教練。用後鏡頭取景，按「幫我看」取得一張建議框與一句話，按快門後留下照片與一句復盤。介面是繁體中文（台灣）。

線上位置：[https://jooooooey418-code.github.io/ai-photo-coach/](https://jooooooey418-code.github.io/ai-photo-coach/)

## 可以做什麼

- 美食／靜物、風景、人像三種模式
- 全螢幕取景、三分格線、左右水平線、前後鏡頭、變焦（裝置有提供時）
- 水平線預設開啟，可在取景上方關閉。iPhone Safari 與較新的 Chrome 會在開啟相機或點「水平線」時請求動作感應；沒有感應器的電腦不會顯示假水平線
- 相機被拒絕或沒有鏡頭時，改從相簿、手機相機或範例畫面繼續
- 構圖框、方向提示、一句動作，可選語音（zh-TW）
- 拍完後可按「📍 這張照片在哪？」，依畫面線索猜拍攝地點（附把握程度與最多三條線索）
- 快門存高解析照片（不含畫面上的框），用系統分享或下載
- Gemini、OpenAI 相容／Ollama，或示範模式
- 金鑰只存在這台裝置的 `localStorage`

## 本地開發

```bash
npm ci
npm test
npm run dev
```

開發網址是 `http://localhost:5173/ai-photo-coach/`。

```bash
npm run build
npm run preview
```

## 設定後端

打開右上角設定。

### Google Gemini（預設）

- 即時教練模型：`gemini-3.5-flash-lite`
- 復盤模型：`gemini-3.6-flash`
- 請求打到 `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- 金鑰放在 `x-goog-api-key` 標頭，不放在網址
- 免費層可能把內容用來改進 Google 產品。若要避免，請改用付費方案
- 建議在 Google AI Studio 把金鑰的 HTTP 參照限制為 `https://jooooooey418-code.github.io/*`

iPhone 的 Safari 與「加入主畫面」後的 App 儲存空間是分開的，安裝後要在 App 裡再貼一次金鑰。

### OpenAI 相容／Ollama

- Base URL 預設：`https://minijo-computing.taild4aa7e.ts.net`（可改）
- 模型預設：`orcarouter/Qwen3.8-27B-Uncensored:q8_0`（可改）
- 呼叫 `{baseUrl}/v1/chat/completions`，圖片是 base64 `image_url`。
- 構圖建議的 OpenAI 請求與 main 相同：帶 `reasoning_effort: "none"`，不帶 `think`，不另設 `max_tokens`，逾時 25 秒（Joey 2026-12-06 方案 1）。
- 一句話復盤與「這張照片在哪」帶 `think: true` 與 `max_tokens: 4096`，不帶 `reasoning_effort`：小智（工廠轉接層）會為這一次請求開思考。思考內容放在 `reasoning_content`，App 只讀 `content`，也會濾掉殘留的 `<think>…</think>`。復盤逾時 45 秒，在哪逾時 60 秒。若伺服器回 HTTP 400 表示不認得這些欄位，會拿掉 `think`／`reasoning_effort` 再送一次（保留 `max_tokens`）。
- 「設定 → 測試連線」只送 8×8 測試圖，不開思考（仍帶 `reasoning_effort: "none"`）。
- Service Worker 快取名稱維持 `ai-photo-coach-shell-v1`（與 main 相同，不升版）。
- API 金鑰可留空。GitHub Pages 是 HTTPS，所以位址也要是 HTTPS

### 示範模式

沒有金鑰也能走完構圖框、快門與一句話復盤。首頁的「用示範模式試一次」會載入範例畫面並分析。

## 安裝到主畫面

- iPhone：用 Safari 打開，分享 → 加入主畫面
- Android：用 Chrome 打開，選單 → 安裝應用程式或加到主畫面

這是取景教練。瀏覽器相機的畫質通常低於手機內建相機。

## 部署

`.github/workflows/deploy.yml` 會在 `main` 上跑測試、建置，再用 GitHub Pages 發布 `dist/`。

倉庫的 Pages 來源要設成 **GitHub Actions**（Settings → Pages → Build and deployment → Source）。站點路徑是 `/ai-photo-coach/`。

## 驗證

```bash
npm test
npm run lint
npm run build
```

`npm run lint` 是 `tsc --noEmit`。測試涵蓋 JSON 解析、構圖座標、水平線角度與平滑、Gemini／OpenAI 請求組裝、節流，以及原始碼不得寫入金鑰。

以目前測試套件為準：`npm test`、型別檢查與正式建置都需通過。在 390×844、402×874、412×915 三個直向寬度上不應有橫向溢出，可見按鈕至少 44×44，示範模式不應出現 console error。
