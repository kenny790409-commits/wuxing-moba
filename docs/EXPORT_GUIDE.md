# 《五行靈域：百將亂鬥》Android APK 與網頁版打包／連線部署指南

本指南說明如何在本機使用 **Godot 4.3+** 匯出 **Android APK** 與 **Web (HTML5)**，以及啟動跨平台好友連線伺服器。

---

## 1. 開啟專案與本機試玩

1. 安裝 **Godot 4.3（Standard 版即可，不需 .NET）**。
2. 開啟 Godot 專案管理器，匯入 `wuxing-moba/godot_project/project.godot`。
3. 按下 `F5` 立即運行！
   - 可直接點選左側 **「五行峽谷 5v5 vs AI」** 或 **「天橋單中 ARAM vs AI」** 單機離線遊玩。
   - 在對戰畫面右上角可隨時點擊 **「🎮 雙搖桿/鍵鼠」** 切換測試手機虛擬雙搖桿或 PC 鍵鼠操作。

---

## 2. 打包 Android APK

專案已預先配置好 `godot_project/export_presets.cfg`（`GL Compatibility` 渲染器、橫向全螢幕、`arm64-v8a` + `armeabi-v7a`、`INTERNET` 權限與 `*.json` 資源打包）。

1. 於 Godot 選單列選擇 **`編輯器 → 管理匯出範本`**，下載對應版本的 Export Templates。
2. 於 **`編輯器 → 編輯器設定 → 匯出 → Android`** 填入：
   - **Android SDK Path**（透過 Android Studio 或 `sdkmanager` 安裝 API 34）
   - **Debug Keystore**（首次可用 `keytool` 建立除錯簽章金鑰）
3. 選擇 **`專案 → 匯出 → Android APK → 匯出專案`**，即可輸出 `builds/android/WuXingRift.apk` 直接傳給朋友安裝！

---

## 3. 匯出網頁版（HTML5 / WebGL2）

專案採用 **單執行緒 Web 匯出 (`variant/thread_support=false`)** 與 **`GL Compatibility`**，不依賴 `SharedArrayBuffer`，可直接部署到任何靜態託管平台（GitHub Pages、Firebase Hosting、Cloudflare Pages、Netlify）！

1. 選擇 **`專案 → 匯出 → Web (HTML5) → 匯出專案`**，輸出至 `builds/web/index.html`。
2. 本機測試網頁版（瀏覽器要求透過 HTTP 載入 WASM，不可直接雙擊 `index.html`）：
   ```bash
   cd wuxing-moba/builds/web
   python3 -m http.server 8080
   ```
   開啟 `http://localhost:8080` 即可在瀏覽器暢玩！

---

## 4. 啟動跨平台好友連線伺服器（Android ↔ 網頁互通）

本專案內建零外部依賴的 Node.js WebSocket 房間中繼伺服器：

```bash
cd wuxing-moba/server
node server.js
# 預設監聽 ws://0.0.0.0:8765，健康檢查 http://127.0.0.1:8765/health
```

### 與朋友連線方式
- **同區網（Wi-Fi）**：房主啟動 `node server.js`，查看本機區網 IP（如 `192.168.1.50`），所有人於主選單「中繼伺服器」欄位輸入 `ws://192.168.1.50:8765` 即可互連！
- **跨網際網路（遠端好友）**：將 `server/` 部署至任意雲端容器（如 Cloud Run、Fly.io、Render 或 VPS + Nginx TLS），使用 `wss://你的網域` 連線（注意：若網頁版跑在 HTTPS 下，瀏覽器安全策略要求 WebSocket 必須為 `wss://`）。
- **混合組隊**：房主建立房間取得 6 碼房號（例如 `WX4829`），手機 APK 與電腦網頁好友輸入房號即可進房；不足 10 人的空位會由系統自動補齊對應難度的 AI 機器人！
