# NEON OVERDRIVE 3D

🔗 **線上遊玩：<https://hayes314.github.io/space-overdrive-3d/>**

第一人稱 3D 無限生存射擊遊戲。滑鼠轉向、WASD 六向機動，在 1.5km 球形空域中對抗無限波次的敵機，撿水晶升級、疊加 13 種強化，擊破每 5 波出現的無畏級旗艦。

參考 [Space Shoot Overdrive](https://hayes314.github.io/Space-Shoot-overdrive_infinite_survivor/) 的生存節奏與敵人設計，重新做成**全 3D 第一人稱**版本，並加上可實際讀取高度的 **3D 立體雷達**。專案是多檔案結構（ES Modules + 獨立 CSS），不是單一 HTML。

## 畫面

| 主選單 | 3D 雷達 |
| --- | --- |
| ![menu](shots/menu.png) | ![radar](shots/radar.png) |

| 升級 | 敵方檔案 |
| --- | --- |
| ![levelup](shots/levelup.png) | ![codex](shots/codex.png) |

## 手機 / 平板（iPhone · iPad）

| iPhone 13 橫向 | iPad |
| --- | --- |
| ![iphone](shots/m-iphone-play.png) | ![ipad](shots/m-ipad-play.png) |

第三人稱（iPhone）：![third mobile](shots/third-mobile.png)

- **建議橫向遊玩**（直向也能玩，FOV 會自動加寬，但視野較窄）。
- **左半螢幕拖曳**：浮動虛擬搖桿移動／前後推進。
- **右半螢幕拖曳**：轉向瞄準。
- **按住 FIRE**：開火；**AUTO**：切換自動持續開火（不用一直按住）；**暫停旁的 VIEW**：切換第一／第三人稱；**按住 BOOST**：超頻推進。
- 觸控裝置自動開啟**瞄準輔助**（子彈輕微偏向準星附近敵機）與**自動畫質**（iPhone 低、iPad 中）。
- 直向開啟時會提示旋轉；轉向後 HUD、FOV、座艙會自動重排。
- 已用 iPhone 13 / iPad 尺寸與觸控事件模擬測試：搖桿、轉向、開火、升級卡、暫停、旋轉皆正常（Chromium + 觸控模擬）。
- iPhone 可直接「加入主畫面」全螢幕遊玩（已加 apple-mobile-web-app meta 與安全區留白）。

![gameplay](shots/combat.png)

## 快速開始

```bash
cd space-overdrive-3d
npm start            # python3 -m http.server 8080
# 開啟 http://localhost:8080
```

沒有建置步驟、沒有 npm 依賴：`vendor/three.module.js` 已內附 three.js r169，離線可跑。
（需要能提供靜態檔案的伺服器；直接雙擊 `index.html` 會因 ES Module 的 CORS 限制而失敗。）

## 操作

| 輸入 | 動作 |
| --- | --- |
| 滑鼠 | 轉向 / 瞄準（點擊畫面鎖定游標） |
| 左鍵 / Space / F | 主炮射擊 |
| T / AUTO | 切換自動持續開火 |
| V / VIEW | 切換第一／第三人稱 |
| W / S | 前後推進 |
| A / D | 左右平移 |
| Q / E | 垂直下 / 上 |
| Shift | 超頻推進（消耗 BOOST） |
| Esc / P | 暫停 |
| 1 / 2 / 3 | 升級時快速選擇 |

觸控：左側拖曳移動、右側拖曳轉向、按住 FIRE／BOOST。設定中可開關瞄準輔助與畫質（自動／低／中／高）。

## 3D 雷達怎麼看

左下角雷達是**真正用 3D 幾何渲染**的（不是 2D 小地圖）：線框球體 + 地面環 + 高度柱。

- 中央箭頭＝你的機首方向，畫面上方＝前方。
- 光點的水平位置＝左右，垂直位置＝高低。
- 每個光點下方有垂直細線連到地面環，長度＝高度差。
- 金色＝精英、大金點＝旗艦、綠色＝水晶、青色＝修復包。
- 被夾在球體邊緣的光點＝目標在 650m 之外，只顯示方位。
- 轉向時整個雷達跟著機首旋轉，所以「上方永遠是前方」。

## 敵機 3D 模型

六種敵機各有獨立模型：隱形戰機、金色攔截機、長管軌道炮艦、裂變球體、重裝突擊艦與碎片。機身、後掠翼、駕駛艙、引擎、砲塔與翼尖燈全部是程序化幾何，頂點上色後合併成少量 mesh；精英另外有金色三重光環。

![ships](shots/ships.png)

## 第三人稱

第三人稱使用獨立的玩家戰機模型（白藍配色、雙引擎、翼尖炮），鏡頭固定在戰機後上方 30m，準星仍對齊機首方向；切回第一人稱會恢復座艙。手機、平板同樣可按 VIEW 切換。

![third-person](shots/third-person.png)

## 遊戲系統

- **無限波次**：每 42 秒一波，生成頻率與敵人強度持續上升；每 5 波出現旗艦。
- **13 種可疊加強化**：傷害、射速、離散彈道、穿透、暴擊、船體、護盾、推進、無人機、光刃、磁力、虹吸、奈米修復。傷害/射速有遞減收益。
- **6 種敵機 + 精英 + 旗艦**：追擊者、疾速突擊者、裂變體、遠程狙擊手、重裝坦克、無畏級旗艦。30 級後普通敵人會轉化為金色精英（死亡時 140m 範圍爆炸）。
- **每種敵機都有獨立 3D 模型**：機身、後掠翼、駕駛艙、引擎噴嘴、砲塔、翼尖燈；頂點色 + 合併幾何，一台船只要少量 draw call。旗艦另有無畏級艦體與雙層光環。
- **1.5km 球形空域**：雷達範圍同步加大到 650m，航母級目標與大量敵機在遠距離也看得到。
- **第一／第三人稱切換**：按 `V`、右上角暫停按鈕旁的 `VIEW`（手機同樣在暫停旁）即時切換；第三人稱會顯示玩家專屬戰機並把鏡頭移到後上方，設定會記住。
- **自由 6DOF 視角**：改用四元數控制，俯仰沒有 ±85° 夾限，可以一路翻過天頂；在天頂時左右移動是「跨過極點」而不是原地打轉。滑鼠／觸控放開後有輕微慣性滑行。移動、開火、3D 雷達全部使用同一組相機基底向量。
- **戰術無人機 / 等離子光刃**：無人機自動索敵開火；光刃環繞機身，能斬落敵方子彈。
- **連擊倍率**：2.6 秒內連續擊殺可把分數倍率疊到 ×5。
- **3 種難度**：簡單 / 普通 / 超頻狂暴（分數加成 1.7×）。
- **本機存檔**：最高分、靈敏度、音量、畫質存於 localStorage。

## 專案結構

```
space-overdrive-3d/
├── index.html              # 唯一 HTML，只負責版面骨架
├── css/
│   ├── style.css           # 選單 / 升級卡 / 彈窗
│   └── hud.css             # 遊戲內 HUD
├── js/
│   ├── main.js             # 啟動
│   ├── game.js             # 狀態機與整體流程
│   ├── config.js           # 數值、難度、敵種表
│   ├── core/
│   │   ├── input.js        # 指標鎖定 + 鍵盤 + 觸控旗標
│   │   ├── touch.js        # 浮動搖桿、拖曳轉向、觸控按鈕
│   │   ├── device.js       # 觸控裝置偵測與畫質解析
│   │   ├── audio.js        # 程序化 WebAudio 音效
│   │   ├── assets.js       # 程序化貼圖（無美術檔案）
│   │   └── mathx.js        # 純數學：掃掠碰撞、雷達座標
│   ├── systems/
│   │   ├── waves.js        # 波次導演（純邏輯）
│   │   ├── upgrades.js     # 強化池（純邏輯）
│   │   └── progression.js  # 經驗曲線
│   ├── world/
│   │   ├── environment.js  # 星空、星雲、行星、邊界
│   │   ├── cockpit.js      # 第一人稱座艙
│   │   ├── player.js       # 飛行、射擊、護盾、夥伴
│   │   ├── enemies.js      # 敵機 AI 與旗艦
│   │   ├── projectiles.js  # 子彈池與掃掠命中
│   │   ├── pickups.js      # 水晶 / 修復
│   │   └── effects.js      # 粒子、衝擊波、閃光
│   └── ui/
│       ├── radar.js        # 3D 雷達（第二場景 + scissor viewport）
│       ├── hud.js          # HUD 更新
│       └── screens.js      # 選單、升級、暫停、結算、圖鑑
├── tests/                  # Node 單元測試（純邏輯）
├── shots/                  # 截圖
└── vendor/three.module.js  # three.js r169（本地）
```

## 測試

```bash
npm test
```

24 個測試涵蓋：掃掠球體碰撞、雷達座標旋轉、波次/旗艦排程、難度曲線、強化疊加與遞減、經驗曲線。觸控與版面則用 Playwright 以 iPhone / iPad 視窗實測（搖桿位移、轉向、開火、升級卡點擊、暫停、旋轉重排）。

## 實作備註

- 子彈用**線段 vs 球體**掃掠檢測，1150 u/s 也不會穿模。
- 3D 雷達是第二個 Scene + 正交相機，用 `renderer.setScissor()` 畫進 HUD 面板的位置，零額外 canvas。
- 所有貼圖（輝光、星雲、行星、行星環）都用 Canvas 程序化生成；音效用 WebAudio 合成。沒有任何外部素材請求。
- 效能：粒子用單一 `Points` + 自訂 shader，子彈共用幾何體；敵機模型每個類型只建一次並快取，機身＋發光件合併成 2 個 mesh，低畫質再省掉線框。低/中/高畫質控制 DPR、粒子上限與場上敵人上限；觸控裝置預設 `auto`。
- 觸控：`TouchControls` 用 Pointer Events 實作浮動搖桿、多點觸控轉向與按住按鈕；手機（含橫向）與直向都會隱藏座艙，iPad 橫向保留座艙；直向把 FOV 放寬到 100° 以維持可視範圍。
- 觸控瞄準：`aimAssist` 會在 15° 錐形內找最近目標，讓子彈輕微偏向（桌機預設關閉）。
- 視角：`Player.orientation` 是四元數；每幀以相機自身軸向（local Y / local X）旋轉，所以沒有 Euler gimbal lock。雷達投影用 `radarLocalBasis()` 以 right/up/forward 三個基底計算，翻滾或倒飛都不會失真。
