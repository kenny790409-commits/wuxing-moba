# 《五行靈域：百將亂鬥》 (WuXing Rift MOBA)

一款以 **Godot 4.3+ (`GL Compatibility`)** 打造、支援 **Android APK 打包與 Web (HTML5) 跨平台互通** 的東方五行奇幻 Q 版像素風 MOBA 遊戲！

![五行峽谷戰場概念圖](godot_project/assets/concept/moba_battlefield_concept.jpg)

---

## ✨ 核心特色

- **200 位獨立英雄 × 1,000 個數據驅動技能**：橫跨 8 大五行陣營（金・雪劍宗、水・青蓮水閣、木・古樹靈森、火・赤焰熔域、土・黃金古殿、人・青瓦古城、溟・滄溟漩渦、玄・天機散修），每位英雄均包含 **被動 P + Q/W/E/R**，全部由 [`SkillEngine.gd`](godot_project/scripts/combat/SkillEngine.gd) 與 [`heroes.json`](godot_project/data/heroes.json) 直接驅動執行。
- **Q 版二頭身黑框像素美術**：內建 200 張 128×128 專屬英雄精靈圖，以及 9 位核心代表英雄（白無痕、蘇青瓷、蒼老、赤炎桀、玄磧、田嬤嬤、敖玄、墨玄子、鴻蒙）的 **4×4（16 幀）待機／走路／普攻／施法多幀動畫表**。
- **雙模式地圖**：
  - **五行峽谷（標準 3 路 5v5）**：上／中／下三路、14 座中式石塔與雙主堡、完整 **野區系統**（寒玉白虎藍 Buff、炎陽朱雀紅 Buff、妖狼營、五行靈龍小龍、鴻蒙巴龍聖獸）、3 件打野裝與 **重擊 (`F`)**。
  - **天橋單中（ARAM 5v5）**：全隨機英雄池、支援 2 次重骰（Reroll）＋候補席互換、3 等 1400 金開局、禁止回城與定期蓮花治療聖壇。
- **完整 AI 對戰系統**：支援離線單人 5v5 vs AI、好友合作打 AI（Co-op vs AI）、好友內戰 PvP 自動 AI 補位，含新手／標準／宗師三段難度與專屬打野 AI。
- **Android APK ↔ Web 跨平台連線**：內建零依賴 Node.js **20Hz 伺服器權威 WebSocket 中繼伺服器**（防瞬移與冷卻校驗）、6 碼房號配對、**戰術訊號 Ping（G 進攻 / V 撤退 / Z 消失 / C 支援）** 與快捷語音播報。
- **雙端操作自動適配**：Android 自動啟用虛擬雙搖桿與輔助瞄準，Web／桌面自動啟用 LoL 鍵鼠操作（右鍵移動攻擊 + QWER + F 重擊 + B 回城 + P 商店），對戰中亦可一鍵切換。

![八大陣營代表英雄](godot_project/assets/concept/chibi_heroes_concept.jpg)
![人氣英雄四態像素動作概念](godot_project/assets/concept/flagship_animations_concept.jpg)

---

## 🚀 快速開始

### 1. 用 Godot 4.3+ 開啟與本機試玩
1. 使用 **Godot 4.3+** 匯入 [`godot_project/project.godot`](godot_project/project.godot)。
2. 按 `F5` 直接啟動，可立即遊玩「五行峽谷 3 路 vs AI」或「ARAM 天橋單中 vs AI」。
3. 打包 **Android APK** 與 **Web HTML5** 的詳細步驟請參閱 [`docs/EXPORT_GUIDE.md`](docs/EXPORT_GUIDE.md)。

### 2. 啟動跨平台好友連線伺服器
```bash
cd server
node server.js
# 預設啟動於 ws://0.0.0.0:8765（健康檢查 http://127.0.0.1:8765/health）
```

### 3. 執行自動化驗證與伺服器測試
```bash
python3 tools/validate_project.py
node server/test_server.js
```

---

## 📚 專案文件
- [完整遊戲設計與系統架構企劃書 (GDD)](docs/GDD.md)
- [200 位英雄與 1,000 技能全圖鑑](docs/HERO_ROSTER_200.md)
- [Android APK 與 Web HTML5 匯出部署指南](docs/EXPORT_GUIDE.md)
