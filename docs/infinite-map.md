# 無限地圖（Infinite Space）設計計劃

> 狀態：**MVP 已實作（v1.8.0）**。主選單可切換「有限空域」／「無限地圖」。
>
> 已上線：無邊界、4km 3D chunk、固定 seed、行星／小行星帶／信標（含碰撞箱）、玩家／敵機／子彈碰撞、starter planet、floating origin（16km rebase）、敵人遠距回收、存檔帶 mapMode/worldOffset。
>
> 尚未做：區域／生物群落、可破壞地標狀態持久化、雷達地標標記、LOD、Web Worker 生成、per-run seed。

## 現況與限制

有限模式仍是半徑 1,500m 的球體；無限模式已移除下列限制（以下保留當初的分析，方便理解改動）：

- `js/world/player.js`：`_move()` 把玩家位置限制在 `CONFIG.arenaRadius - 8` 並反射速度。
- `js/world/enemies.js`：`spawnRandom()`、`spawnBoss()` 把出生點夾回球體。
- `js/world/environment.js`：`_buildBoundary()` 畫出球體線框與信標。
- 敵人本來就以玩家為中心 300–450m 生成、雷達只顯示 650m，所以「戰鬥」本身已經很適合無限空間；需要改的是背景、地標、出生限制與座標穩定性。
- 新的存檔碼已包含玩家位置／姿態／升級，可作為後續地圖存檔的基礎。

## 目標

1. 無限模式拿掉球體邊界，玩家可以一直飛。
2. 不是空白無限空間：有可重現的地標（行星、小行星帶、廢棄站、信標、星雲）與區域特色。
3. 手機／iPad 10 也能維持目前流暢度。
4. 重新載入或匯入存檔後，同一組 seed／座標能重建附近地標；不必序列化每個物件。
5. 先做 MVP，不一次加入太多玩法。

## 核心架構

### 1. 浮動原點（Floating Origin）

座標不能無限變大，否則 float32 的位置誤差會讓碰撞與雷達抖動。

- 世界分成「玩家目前原點」與「已飛行偏移」：`worldOffset + localPos`。
- 玩家離原點超過約 16,000m 時，把玩家、敵人、子彈、水晶、特效、背景與地標根節點全部平移 `-player.pos`，再累加 `worldOffset`。目前實作在 `Game._rebaseIfNeeded()`。
- 雷達、相機、碰撞仍使用小座標。
- 存檔記錄 `worldOffset`、玩家 `localPos` 與 seed。
- 建議在 `Game._update()` 最後集中做 rebase，避免各系統各自處理。

### 2. 地標串流（Chunk Manager）

- 3D 方格，每格約 4,000m（cellSize 可在 `CONFIG` 調整）。
- 以玩家所在格為中心，MVP 載入半徑 1 格（約 19 格）；遠離就卸載，之後可依畫質調整半徑。
- 每格用 `hash(seed, cellX, cellY, cellZ)` 產生固定 PRNG，內容完全可重現。
- 每格放置一個地標（或空）：大型行星、小行星群（InstancedMesh）、信標／廢棄站；密度由 seed 決定。原點格固定生成一顆 1.8km 前的 starter planet，確保開場有可測試碰撞的目標。
- 渲染預算：地標生成進佇列，每幀最多處理 N 個；小行星用 instancing，行星用低面數／LOD；背景星空跟著相機走，不參與 world rebase。
- 視覺背景改用 shader 星空＋永久星雲帶；移除 `_buildBoundary()` 的球殼。

### 2.5 地標碰撞箱（必備）

所有生成的地標都必須有碰撞資料，不能只有視覺模型；碰撞資料和渲染分離，由 seed＋cell 重建。

- **行星**：球體 collider（中心＋半徑）；玩家撞到時沿法線推出、消除向內速度，必要時依速度決定碰撞損傷。
- **小行星帶**：每顆小行星一個球體／膠囊 collider；大量小行星用 chunk 內的 broadphase 空間網格加速，不做逐三角形 mesh collision。
- **信標／廢棄站**：AABB 或 OBB；大型站可用多個 composite box（主體、機庫、支架），避免用單一包圍盒造成假碰撞。
- **玩家飛船**：一個球體或膠囊作 body collider；先積分移動，再做 penetration resolve，讓飛船能沿表面滑動而不是穿模或完全卡死。
- **敵機**：與玩家的 body 碰撞；追擊型敵人可選擇避開大行星，Boss 需要額外碰撞體（不能只當一個小點）。
- **子彈**：用線段對 sphere/AABB 做 swept test；擊中地標就火花消失，不能穿過行星打到後面的敵人。敵方子彈也套用同一套。
- **拾取物／特效**：不需要地標碰撞；拾取物可以忽略，或用簡單球體避免吸進行星內部。
- **碰撞層**：至少分 player、enemy、playerShot、enemyShot、landmark；用 layer mask 控制誰跟誰碰撞。
- **效能**：只檢查玩家附近載入中的 chunk；先 broadphase 再 narrowphase；每個 chunk 的 collider 數量與檢測上限寫進 budget。月球／行星表面不需要真實碰撞地形，這是太空遊戲，landmark 以凸形為主。
- **存檔**：碰撞體由 seed 重建，不序列化；只有可破壞地標／已摧毀狀態需要例外清單。
- **測試**：球體對球體、球體對 AABB、線段 swept sphere、ground/rebase 後碰撞，以及同 seed 重建碰撞體一致。

### 3. 敵人與物件串流

- 敵人／Boss 出生直接以玩家為基準，不再 `setLength(arenaRadius - …)`。
- 敵人離玩家超過約 2,000m 就回收（Boss 例外），避免追趕者永久累積。
- 掉落物、特效、子彈可設定生存距離／時間上限；雷達仍只看 650m。
- 波次與難度先維持時間曲線（現有 `WaveDirector`），不要因位置改變難度，避免玩家迷路時被懲罰。

### 4. 區域／地標玩法（第二階段）

- 粗網格（例如 8km）對應不同「區域」：顏色、星雲、敵人權重、地標種類、Boss 出現率。
- 地標可以影響戰鬥：小行星可遮擋／可破壞、廢棄站作為補給／事件點、信標可掃描探索、星雲可干擾雷達。
- 選擇性加入「掃描／探索」目標與航點，避免無限空間只有移動沒有目的。
- 先不做：複雜陣營、交易、基地建造、存取控制；會讓 MVP 失控。

### 5. 存檔整合

- 存檔增加：`seed`、`worldOffset`、目前 cell、已發現／已清除的地標 key（可選）。
- 不序列化每個地標本體：用 seed＋cell 重建；若要保存已被打掉的小行星，再存 cell 內的 except list。
- 現有 base64 存檔碼可直接帶入，舊碼沒有 seed 時使用預設 seed。
- 匯入後先 rebase 到玩家位置，再載入附近 cell；地圖不必一次載完。

## 建議實作順序

### 第 0 階段：無限座標（可先上線）
- 移除 `player._move()` 的邊界與 `enemies` 的出生夾限。
- 加浮動原點 rebase。
- 移除 `environment._buildBoundary()` 的顯示（先留空白星空）。
- 改掉選單上的「1.5 km 球體」文案。
- 驗證：飛超過原本半徑、雷達與碰撞正常、long-run 記憶體不增加。

### 第 1 階段：地標串流 MVP
- 新增 `js/systems/chunks.js`（純生成器）與 `js/world/infinite.js`（渲染與碰撞管理），用 deterministic hash 產生行星／小行星／信標，**每個地標同時產生碰撞體**。
- Game 每幀更新 chunk manager；加入 instancing 與 LOD、broadphase 碰撞。
- 背景星空改成跟相機移動的 shader，移除球殼。
- 驗證：離開再回來同一 cell 看到相同地標；手機幀率不低於目前。

### 第 2 階段：區域與玩法
- 區域資料、視覺變化、敵人權重、地標互動、探索目標。
- 雷達加入地標／航點標記。
- 視需要加 warp gate／快速移動（可作為後續）。

### 第 3 階段：存檔與效能
- 存檔帶 seed、cell、已探索狀態；匯入後重建附近世界。
- 長時間測試：rebase 精度、chunk 卸載、記憶體、iPhone／iPad 10 效能。
- 可加入 Web Worker 產生 chunk（先不上，若主執行緒有預算再評估）。

## 影響檔案

- `js/world/player.js`：移除邊界反彈；座標改為 local + worldOffset。
- `js/world/enemies.js`：移除出生球體夾限；加入遠距回收。
- `js/world/environment.js`：移除球體邊界；改背景跟隨；接 chunk manager。
- `js/world/chunks.js`（新）：seed hash、cell 載入／卸載、地標 instancing。
- `js/game.js`：floating origin、chunk update、存檔整合。
- `js/config.js`：`arenaRadius` 改成 `cellSize`／`streamRadius`；雷達範圍不變。
- `js/ui/radar.js`：下一步才加入地標／航點。
- `js/ui/screens.js` 與存檔碼：mapMode、worldOffset、戰局狀態（seed 目前為固定值）。

## 風險與決策

- **空曠感**：只拿掉邊界會更無聊；建議至少做小行星帶與行星／信標，MVP 才有探索感。
- **效能**：行星與小行星要用 instancing／LOD，chunk 數量與材質數要硬上限；碰撞查詢有 broadphase 與每幀預算。
- **碰撞一致性**：行星、小行星、信標都必須有碰撞箱（球體／AABB／OBB）；子彈用 swept 查詢，不能穿過地標。這是上市前阻斷條件，不是加分項。
- **精度**：沒有 floating origin 就不建議上線；存檔也要記 offset。
- **可重現性**：同一 seed + cell 必須產生相同地標，否則存檔「附近世界」會變。
- **存檔大小**：不要存整個世界；只存 seed、offset、cell 與少量已修改狀態。
- **玩法節奏**：不建議把難度綁在離原點距離；先維持時間波次，探索作為額外目標。

## 最小可行版本（建議先做）

1. 無邊界 + floating origin + 移除球殼。
2. 4km 3D cell，載入半徑 1，deterministic 小行星帶／行星／信標（已實作 MVP）。
3. 手機可負擔的 instancing/LOD。
4. 存檔記 seed、offset、cell。

完成這四點後，再決定是否投入區域玩法與探索任務。
