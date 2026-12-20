# STRATUM — System Architecture Planner

Phase 1 Engineering Graph MVP。直接以 Chrome / Edge 開啟 `index.html`，無需安裝、建置或網路連線。App 執行期沒有第三方依賴；`jsdom` 僅供開發測試。

## 獨立直線物件

- 按工具列 **Line 直線**，在畫布拖曳，或依序點擊起點與終點，即可新增。完成後回到 Select。
- 選取線段後拖曳可整體移動；拖曳兩端圓點調整長度與角度。
- 右側 **Arrow Direction** 可選無箭頭、指向起點、指向終點、雙向箭頭；另可設定 Label 與端點座標。
- Delete 刪除直線；Esc 取消繪製。支援格線吸附。
- 直線是獨立繪圖物件，不受 Port 限制，不會自動跟隨 Block，也不算作工程連線。資料存於 state.lines；重新整理仍會重載 Demo。

## 清除畫面

工具列 **清除畫面** 會先顯示確認。確認後移除全部 Block、Port、Connection、獨立直線、Placement 與 Zone，取消繪製預覽並清空選取。保留 Project、Board 與 Rule 設定；清除後可以繼續新增物件。此操作目前無法復原。

## 框選與複製貼上

- **Select 模式**：在空白處按住滑鼠拖曳，框住完整物件即可多選；旋轉方塊以旋轉後邊界判定。
- **Shift / Ctrl 點擊**：加入或移出選取；Shift 拖曳框選可累加選取。
- **Ctrl+A** 全選；**Ctrl+C** 複製；**Ctrl+V** 貼上，亦可使用工具列「複製／貼上」。Mac 對應 Command。
- 拖曳已選取的方塊或直線可整組移動；Delete 批次刪除。Esc 取消群組拖曳並清空選取。
- 複製方塊包含 Port 與選取方塊間的內部連線；貼上建立新 UUID，並每次錯開 40 單位。副本未做 PCB Placement。
- 明確選取的工程連線若有未複製的端點，仍參照原端點；原端點不存在或 Port 已滿時，會略過並顯示警告。
- 使用應用程式內剪貼簿，可在清除畫面後貼回；重新整理後不保留，也不提供跨視窗貼上。輸入欄位的文字複製貼上不受影響。

## 工作區大小與可視範圍

- 工具列 W / H 可設定 Architecture 工作區大小；寬度範圍 400–10000，高度範圍 300–10000，按「套用」生效。
- 滑鼠滾輪、＋／− 可縮放；Fit 顯示完整工作區。
- 按 Pan 後拖曳，或在任何模式按住 Space 拖曳，可自由移動目前可視範圍；Esc 回到 Select。
- 改變工作區、縮放與平移不會修改 Component、Connection 或 Line 的資料座標。縮小工作區時也不刪除範圍外物件，可再次放大工作區或平移尋找。

## 存檔、匯入與匯出

- **存檔**：將完整 Project State 儲存在目前瀏覽器的 LocalStorage；Ctrl+S 亦可存檔。
- **載入**：恢復最近一次本機存檔。資料只存在目前瀏覽器／來源，清除網站資料會移除存檔。
- **JSON**：下載可攜式專案檔；**匯入**選擇 JSON 檔案並取代目前工作區。匯入前會驗證 UUID、Component／Port 引用、尺寸、顏色、連線與直線格式，失敗時保留目前專案。
- **PNG**：輸出完整 Architecture 工作區，不受目前 Pan／Zoom 視角影響；選取框、Handle、Port 控制點與預覽線不會出現在圖片中。
- PNG 以工作區背景色輸出。工作區任一邊超過 8192 時會等比例縮小，以控制記憶體使用量。

## 功耗、PRD 功耗估算與 3D 發熱評估

**元件功耗**：每個元件（螺絲鎖孔除外）的 Properties 新增「功耗 / POWER」：**典型功耗 (W)**、**峰值功耗 (W)**（選填，不可小於典型值）。原本的自由文字 Power 欄位已由數值欄位取代；舊專案中的文字（如「3 W」「500 mW」）載入時自動換算成典型功耗。被動、機構、連接器與天線類元件可留空（視為 0 W），其餘元件留空會列入 PRD 待補資料。Demo 專案的功耗為示意值。

**PA 效率與廢熱模型**：PA 的 Properties（RF / LINK BUDGET）可填 **Vcc (V)**、**靜態電流 Iq (mA)**，AB／B 類可再填 **工作電流 Icc @ 輸出 (mA)**；Gain 沿用既有欄位。填入後自動計算並顯示：
- P_DC = Vcc × I（有 Icc 用 Icc，否則用 Iq，相當於 Class-A 假設）
- P_out = Link Budget 中經過此 PA 的 Tx 路徑最大輸出；P_in = P_out − Gain
- PAE = (P_out − P_in) ÷ P_DC；汲極效率 η = P_out ÷ P_DC；**廢熱 = P_DC + P_in − P_out**
- PRD 功耗估算使用 **P_DC**（電源預算），3D 發熱評估使用 **廢熱**；此時手動功耗欄位隱藏，清除 Vcc 或電流即可改回手動。
- Link Budget 尚未算出此 PA 的輸出時，以「無 RF 輸出」估算（廢熱 = P_DC，最壞情況）；只填 Iq 但輸出超過 Class-A 50% 效率上限時提示改填 Icc；RF 增加功率超過 P_DC 時提示資料有誤。

**PRD 第 5 節「功耗估算」**：
- 元件總功耗（電源端，典型／峰值；峰值未填以典型值計）、總廢熱、電源輸入功率 = 總功耗 ÷ **電源轉換效率**（PRD 頁上方設定，預設 85 %）、板面平均功率密度 (W/cm²)。
- 逐顆元件的功耗、占比、擺放面與佔位功率密度；依類別小計。
- 若已擺件，顯示發熱評估的最高板溫與最易發熱元件。PPT 的 PRD 章節同步新增「功耗估算」頁。

**Placement 3D「啟動發熱評估」**（3D 工具列按鈕）：
- 以穩態薄板熱擴散模型計算板面溫度：k·t·∇²ΔT − Σ面 A·[h·ΔT + εσ(T⁴−Tₐ⁴)] + q″ = 0。板厚內溫度一致、板邊絕熱；兩面以**對流**與**輻射**（非線性 Stefan–Boltzmann，放射率 ε 預設 0.9，可設 0 關閉）散熱；元件本體的上表面與四周側面也計入散熱面積；元件功耗均勻注入其佔位。有限差分 + SOR 求解（拖曳時以前次解暖啟動），網格最多約 9000 格；面板顯示對流／輻射各散出多少瓦。
- **散熱片**：各元件 Properties 的「散熱片 / HEAT SINK」可選散熱方案（無／小型 15×15×10 ≈ 25 °C/W／中型 30×30×10 ≈ 12 °C/W／大型鰭片 40×40×15 ≈ 6 °C/W／散熱片＋風扇 ≈ 2.5 °C/W，僅為常見量級）或自訂 **θsa**、介面材料 **θcs**（預設 0.5 °C/W）與高度。模型中散熱片為元件經 1/(θcs + θsa) 直接散至環境的熱路徑（以元件下方板溫計，未含 θJC）。3D 顯示鋁鰭片、俯視圖顯示鰭片紋路，散熱片高度計入整體高度；面板顯示散熱片帶走的瓦數，排名表標示各元件的散熱片熱阻與帶走功率。
- **散熱能力診斷**：顯示此板（雙面面積）在目前 h、ε 下，即使熱完全均勻擴散、整板維持 ≤ 110 °C 最多可散多少瓦，與目前總廢熱比較；超過時代表無論怎麼擺放都會超溫，並給出所需的對流係數 h（已扣除輻射）。
- 最高溫超過 110 °C 時顯示警告，列出高溫元件的功耗與功率密度：代表只靠電路板自然散熱不足，需散熱片、導熱至機殼、熱過孔或風扇（可把 h 調到 25–100 評估強制風冷）。
- 3D 板面顯示熱力圖，**色階固定為 0–110 °C**（藍→綠→黃→紅，以絕對溫度對應），不同專案、不同參數之間的顏色可直接比較；**超過 110 °C 以紫紅色顯示**，元件標籤加註「超溫」。色階只影響顏色，計算出的溫度數值不會被修改或截斷。IC 本體依其溫度著色，可見面的元件標示溫度，最熱元件以紅色標籤標示；旋轉檢視時使用快取。
- 下方面板：色階、參數（環境溫度、對流係數 h：自然對流約 5–10、風扇強制對流約 25–100 W/m²K；板面等效熱傳導 k：多層板含銅約 20–40 W/mK）、「使用峰值功耗」最壞情況選項，以及依元件下方最高板溫排序的發熱排名（含功耗與功率密度，可點「顯示」定位元件）。
- 這是**板面溫度**的規劃級估算，用來比較哪顆元件最容易發熱；不含經鎖孔／導熱墊到機殼的熱路徑、封裝熱阻 θJC 與實際風道，接面溫度需另加 P × θJC。參數隨專案存檔。

## PCB 外型與撈空區

Placement 工具列的「板外型」可選 **矩形**、**圓角矩形**（四角弧角，圓角 R 不可超過短邊一半）或 **圓形**（以直徑設定，寬＝高）。按「套用板尺寸」後：
- 元件四角都必須在外型內；圓角與圓形邊界外的位置會被拒絕，自動找位會改用格點掃描找出可放位置。
- 板邊接頭（SMA、RJ45、USB、HDMI、電源、側按開關）在圓弧邊上會吸附到直線段或圓形的切點，接頭軸線垂直板邊；開口兩角可略超出圓弧。若被拖離切點使軸線偏離板邊法線超過 20°，Placement 與 PRD 會提示。
- 2D、3D、發熱評估與 PPT 都依實際外型繪製；PRD 功率密度與散熱上限使用淨面積。
- 舊專案沒有外型欄位時自動視為矩形。

元件庫 **Mechanical** 新增 **撈空區 Cutout**（搜尋「撈空」「cutout」）。Properties「撈空區 / CUTOUT」可選矩形、圓角矩形、圓形，設定長寬（或直徑）、圓角 R 與元件禁佈間距（預設 0.5 mm）。撈空區貫穿電路板：
- Top 與 Bottom 的同一位置都不能放元件，元件也須與孔邊保持禁佈間距（紅色虛線）。圓形撈空區會依真實圓形判斷，不會用外框方形判斷。
- 2D 會把板子挖空；3D 看得到孔壁，從孔中可看到另一面的元件。
- 發熱評估會移除孔內的板材，熱量只能繞過孔傳導。

## 匯入 ODB++ Layout（板外框＋元件）做發熱評估

Placement 頁上方「匯入 ODB++」可讀 Allegro 等 EDA 匯出的 ODB++（`.tgz`／`.tar`／`.zip`，或用「匯入 ODB++ 資料夾」選已解壓縮的資料夾）。檔案只在本機瀏覽器解析，不會上傳。

- **板外框**：取 step 的 `profile`，最大外框成為主板外型（Layout 外框，可含弧線與內部挖孔），板厚取 `.board_thickness`，沒有時沿用原設定。
- **元件**：讀 `layers/comp_+_top`、`comp_+_bot` 的 CMP（位號、料號、座標、旋轉、鏡像），本體尺寸取 `eda/data` 的封裝外形；高度取元件或料號屬性中含 height 的欄位（如 `.comp_height`、`COMP_HEIGHT`），沒有時依位號類別估算（表格中以 * 標示，可在編輯區改）。
- **選取與功耗**：點板上元件（2D 或 3D）或下方「Layout 元件」清單的位號，在編輯區輸入功耗 W；也可直接在清單的功耗欄輸入。清單可搜尋位號／料號／封裝並篩選 IC、已填功耗、Top／Bottom。
- **散熱片**：ODB++ 不含散熱片。選取 Layout 元件後，在右側 PROPERTIES 面板（與功耗、高度同一處）選散熱方案（與第一頁元件相同的預設：小型／中型／大型鰭片／散熱片＋風扇），或自訂 θsa、θcs 與高度；散熱片蓋住元件本體，熱經 1/(θcs+θsa) 直接散到環境，2D 以虛線框標示，3D 畫出底板與鰭片，存檔會保留。
- **發熱評估**：有功耗的 Layout 元件就是熱源，與第一頁擺件、散熱片、副板一起計算；溫度表的「顯示」會跳到該元件。
- Layout 元件不會變成第一頁的方塊；匯入時主板上原本的規劃擺件會改回未擺放（副板保留）。「移除 Layout」把板子改回同尺寸矩形。專案存檔會保留 Layout 與每顆元件的功耗。
- 3D 旋轉／縮放時自動切換輕量顯示：只畫有填功耗、面積 ≥ 6 mm² 或高度 ≥ 1.5 mm 的元件，不畫文字標籤；放開滑鼠（或滾輪停止約 0.2 秒）後補回完整畫面。熱力圖與溫度標籤在旋轉中照常顯示。
- 支援壓縮成員（`.Z`／`.gz`）。目前未解析銅箔與鑽孔，板面熱傳仍用「板面等效熱傳導 k」估算。

## 雙板堆疊（主板＋副板，B2B 結合）

Placement 工具列最上方按「＋ 新增副板（B2B 堆疊）」即可加入第二塊板，例如主板與 RF 子板以 B2B 對插。
- **編輯中的板**：在主板／副板之間切換。板外型、尺寸、板厚、Top／Bottom 檢視、擺放按鈕都作用在目前這塊板；另一塊板會以藍色虛線顯示在背景，並標出它朝向本板那一面的元件。
- **副板位置**：疊在主板上方（主板 Top 側）或下方（主板 Bottom 側）。
- **B2B 母座與公座**（元件庫 Connector）：「B2B 母座 Receptacle」放主板朝向副板的面，「B2B 公座 Plug」放副板朝向主板的面，兩顆各自擺放。選系列（0.4／0.5／0.8 mm pitch、合高 0.8–10 mm）後，可在 Properties 設定：
  - **Pin 數**：雙排、偶數 4–400；長度依 Pin 數自動計算（pitch × 每排 pin 數 + 兩端保留）。
  - **P1 位置**：左上／右上／左下／右下（元件 0° 時的俯視方位，旋轉後跟著轉），以紅點與紅色焊墊標示。
  - **合高**：決定兩板板距；公座高度 = 合高 − 母座高度。
  - **對插母座**（公座才有）：預設自動配對第一個未配對的母座，也可以指定。
  - 母座的 Properties 在還沒有公座時會出現「＋ 新增對插公座」：一鍵建立同系列、同 Pin 數、同合高、同 P1 的公座，並直接放到副板母座正下方。
- **對位**：第一對已擺放的母座／公座是對位基準，公座中心會對齊母座中心，副板位置因此自動決定。移動主板上的母座，副板跟著移動；在副板上移動公座，副板相對主板反方向移動。放公座時，它會自動出現在母座正下方（或正上方）。
- **對插檢查**：每一對都會檢查位置是否對齊、P1 是否在同一個位置、Pin 數、pitch、合高是否一致，以及方向是否平行。不合格的那對會以紅色光暈標示，原因列在 Properties、Placement 編輯列、狀態列、PRD 與 PPT。俯視時，另一塊板的 B2B 會畫出虛線外框與「P1」標記，方便直接比對。
- **板距** = B2B 合高。系統會檢查：
  - 主板朝副板那一面的元件、副板朝主板那一面的元件，是否頂到另一塊板（元件高度 > 合高 − 最小 Z 間隙）。
  - 兩面元件上下重疊時，高度總和是否超過可用高度。
  - 多顆 B2B 的合高是否一致。
  有問題的元件會以橘色光暈標示，並列在狀態列、PRD 待補資料與 PPT。
- **堆疊總高**：從最下方元件到最上方元件的總高度，顯示在高度列、PRD（系統組成 → 雙板堆疊）與 PPT「雙板堆疊 · B2B」頁。
- **3D**：兩塊板依板距實際堆疊顯示，從側面可以看到 B2B 母座與公座對插。B2B 兩側長邊畫出每一支接腳（金色），Pin 1 為紅色；每顆 B2B 的 P1 位置有紅色標籤（「母座 P1」「公座 P1」），即使被副板擋住也看得到，兩個標籤點重疊就代表 P1 對上。勾選「3D 副板透視」可以把副板變半透明，直接看兩板之間的 B2B 和元件。
- **發熱評估**：兩塊板一起算。兩板重疊的夾層面不再對外散熱，改由空氣層傳導（k_air／板距）與兩面間輻射互相傳熱；B2B 接點另有金屬熱路徑，預設每 pin 0.002 W/K（規劃估算值，可在發熱評估面板調整）。排名表會標示元件在主板或副板。
- **PPT**：Placement 頁會多出副板 Top／Bottom 兩頁，並加上「雙板堆疊 · B2B」摘要頁。
- 按「移除副板」會移除副板，原本在副板上的元件改回未擺放（第一頁的方塊不受影響）。

## 相機鏡頭模組（後鏡頭自動撈空）

元件庫 **Sensor** 類別新增 **相機鏡頭模組 Camera Module**（搜尋「相機」「鏡頭」「camera」）。在 Properties 的「機構件規格」選規格，尺寸是一般規劃值：
- **前鏡頭**：8.5×8.5×4.2、6.5×6.5×3.5 mm，貼板安裝。
- **後鏡頭（穿板）**：8.5×8.5×5.5、11×11×6.5、OIS 12.5×12.5×7.2 mm。
- **M12 鏡頭模組**：14×14×18 mm，鏡座＋M12 鏡頭，貼板安裝。

後鏡頭預設勾選「穿板安裝（自動產生撈空區）」，放進 Placement 後：
- 會自動在模組周圍產生撈空區，大小是模組外框加上間隙（預設 0.3 mm），並跟著模組移動和旋轉。
- 2D 和 3D 都會把板子挖空，模組坐在孔裡，底面與板子底面齊平。
- 撈空區的規則和一般撈空區相同：Top／Bottom 兩面在孔邊禁佈間距內（預設 0.5 mm）都不能放元件；發熱評估會移除孔內板材，模組的熱改由孔周圍的板子散出；淨面積會扣除這塊孔。
- 高度填的是整顆模組高；凸出板面的高度 = 模組高 − 板厚，疊高統計也會照這個算。

取消勾選就改回貼板安裝，撈空區會一起消失。相機模組的功耗請依 datasheet 填入。

## RF 元件：IPEX Cable（同軸跳線）

元件庫 **RF** 類別新增 **IPEX Cable**（搜尋「ipex cable」「同軸」「跳線」）。在 Properties 的「RF / LINK BUDGET」填入：
- **線長 (mm)**：預設 100 mm。
- **線材 Loss (dB/m)**：工作頻率下的衰減，請依線徑（0.81／1.13／1.37 mm 等）查 datasheet。
- **兩端接頭 Loss (dB／端)**：選填。
- **Max Input Level**：選填。

總插入損耗 = 線長 × dB/m + 2 × 接頭 Loss，會即時顯示在 Properties，並以被動元件計入 Link Budget；階段名稱會帶出線長。未填線長或 dB/m 時，路徑會標示「未完成」。線材不在電路板上，所以不會出現在 Placement 擺放清單，也不需要填功耗。

## 聲學元件：麥克風、聽筒、喇叭

元件庫新增 **Audio** 類別（搜尋「mic」「麥克風」「聽筒」「喇叭」「speaker」）。在 Properties「聲學元件規格 / ACOUSTIC」選規格；尺寸是一般規劃值，請依料號 datasheet 調整。這類元件不必填功耗，功耗算在 Codec／功放。

| 元件 | 規格 | 備註 |
|---|---|---|
| 麥克風 Mic | MEMS 下開孔 3.5×2.65、2.75×1.85 mm；MEMS 上開孔 3.76×2.95 mm；駐極體 ECM Ø6、Ø4 mm | 下開孔要在 PCB 鑽收音孔，背面同位置自動禁佈；上開孔畫出頂部收音孔 |
| 聽筒 Receiver | 12×6×2.5、15×8×3、8×6×2 mm | 鋼蓋加出音槽，一端有兩個鍍金彈片接點 |
| 喇叭 Speaker | 微型 15×11×3、20×15×4 mm；音腔模組 16×11×4.5 mm；圓形 Ø20、Ø28、Ø40 mm | 畫出振膜、出音格柵、圓形錐盆與接線端子 |

## 機構件：彈片、Pogo pin、FPC、按鈕、電池接頭

| 元件 | 規格 | 備註 |
|---|---|---|
| 彈片 Spring Contact | 接地 2×3、長行程 3×5、天線饋點（鍍金）2.5×4 mm | 高度為自由高度；工作高度請依 datasheet |
| Pogo Pin | 2–5P／2.54 mm、4P／2.0 mm、6P／1.27 mm，另有對接靶點 Target pad | 塑膠座＋鍍金針筒與針頭 |
| FPC 連接器 | ZIF 翻蓋式 0.5 mm 10–40P、0.3 mm 24／40P、抽屜式 0.5 mm 20P、LIF 1.0 mm 10P | 依 pin 數畫出接腳；插入側保留排線空間 |
| 按鈕 Tact Switch | 6×6、4×4、3×3 mm 上按；側插／側按：4.7×3.5 mm SMT 側按、手機薄型側鍵 3.5×2.9 mm、直角 DIP 6×6／12×12 mm（按鍵突出板邊） | 側插型屬於板邊件，會自動貼邊；DIP 直角型背面同位置禁佈 |
| 電池接頭 | JST PH 2.0／ZH 1.5／SH 1.0 線對板、CR2032／CR1220 鈕扣電池座、電池彈片接點、手機電池 BTB 母座 6P／10P（0.4 mm，兩端大電流電源腳）、手機電池刀片式接頭 3–5P（2.5 mm） | 線對板標示 +／− 極性，插入側保留線材空間；手機電池 BTB 由電池 FPC 公座從上方扣合 |

FPC 與線對板電池接頭的插入側（旋轉 0° 朝上、90° 右、180° 下、270° 左）會保留「排線／線材插入空間」（預設 5 mm，青色虛線），其他元件不可放入；可在 Properties 調整。

## 機構件：屏蔽罩 Shielding

元件庫 **Mechanical** 類別新增 **屏蔽罩 (RF Shield Can)**（搜尋「shield」「屏蔽」「EMI」皆可）。Properties「屏蔽罩 / SHIELDING」：
- **型式**：一件式（衝壓屏蔽罩，四角有減壓缺口）或兩件式（框架 Frame ＋ 可拆上蓋 Lid，上蓋邊緣有扣點）。
- **尺寸**：小型 10 × 10 × 1.5、中型 20 × 20 × 2.5（預設）、大型 30 × 30 × 3 mm，或在「IC 長／寬／高」自訂。
- **透視上蓋**：勾選後 2D／3D 以半透明顯示罩內元件（預設不透明）。

Placement 外型：周圍焊接圍牆焊墊、牆面、帶散熱孔陣列的上蓋與中央取放區（Pick-up area）。2D 俯視上蓋略透明，可看到罩內元件輪廓。

**罩內規則**（牆厚 0.2 mm、上蓋 0.15 mm）：
- 同面元件**完全位於罩內**（距牆 ≥ 0.3 mm）不算重疊；內部淨高 = 外高 − 0.15 − 0.2 mm 間隙。
- **跨越牆面**的元件標示為重疊；**高於內部淨高**的元件（含散熱片高度）會提示，3D 中會穿出上蓋。兩者都會列在 Placement 狀態列與 PRD 待補資料。
- 3D 繪製時屏蔽罩一定蓋在罩內元件之上。

## 機構件：RJ45、USB、HDMI、SIM 卡槽、SD 卡槽、電源接口

元件庫 **Mechanical** 類別新增六種 I/O 機構件，選取後在 Properties「機構件規格 / I/O」選擇接口規格，會套用常見外形尺寸（規劃值，請依料號 datasheet 調整 IC 長／寬／高）：

| 元件 | 可選規格（寬 × 深 × 高 mm） |
|---|---|
| RJ45 網路接口 | 含網路變壓器 MagJack 15.9 × 21.3 × 13.5 · 不含變壓器 15.9 × 16 × 13.3 |
| USB 接口 | Type-C 8.94 × 7.35 × 3.26 · Type-A 13.1 × 14 × 7 · Micro-B 7.5 × 5 × 2.6 |
| HDMI 接口 | 標準 Type-A 15 × 11.5 × 6.1 · Mini 11.2 × 7.5 × 3.4 · Micro 6.4 × 7 × 2.5 |
| SIM 卡槽 | Nano-SIM 14 × 13 × 1.4 · Micro-SIM 15.5 × 16 × 1.5 |
| SD 卡槽 | microSD 14.5 × 15.2 × 1.85 · SD 28.5 × 29 × 3.1 |
| 電源接口 | DC 圓孔插座 5.5 × 2.1 mm（穿孔）9 × 14 × 11 · DC 5.5 × 2.5 mm（穿孔）9 × 14 × 11 · DC 3.5 × 1.35 mm（SMT）7 × 10 × 6 · 2-pin 螺絲端子台 5.08 mm 10.16 × 7.6 × 10 |

**Placement 以實體外型呈現**（2D 俯視與 3D 共用同一份幾何）：
- 金屬外殼（頂面有彈片、壓紋、接縫，RJ45 另有散熱孔）、底部焊墊與穿孔腳位。
- 插口端面：RJ45 插口、卡榫槽、金色接點與綠／黃 LED；USB-A 白色舌片與接點；Type-C／Micro-B／HDMI 舌片與接點，HDMI 為上寬下窄的梯形開口；SIM／SD 卡槽顯示卡片外框、插卡開口與 Push-Push 標記。DC 電源插座為黑色本體、圓形插孔與中心針（依 2.1／2.5／1.35 mm 規格）；端子台為綠色本體、正面兩個方形入線孔與夾片、頂面兩顆一字螺絲。
- RJ45、USB、HDMI、電源接口為**板邊接口**：開口須朝外並貼齊板邊，旋轉決定開口方向（0° 上、90° 右、180° 下、270° 左）；新擺放時自動貼齊最近板邊，未貼齊時 Placement 與 PRD 會提示，可按「貼齊最近板邊」。SIM／SD 卡槽可放在板內任意位置，旋轉決定插卡方向。
- 穿孔安裝的 RJ45、USB-A、HDMI Type-A、DC 5.5 mm 插座、端子台預設啟用背面 Keep Out。這些機構件不參與功耗（可留空）與散熱片設定。

## RF 接頭：側插 SMA、IPEX

Connector 類別新增兩種 RF 接頭（搜尋「接頭」「SMA」「側插」「IPEX」「U.FL」「MHF」皆可）：

| 元件 | 預設名稱 | 規劃封裝（自訂，可修改） |
|---|---|---|
| 側插 SMA 接頭 (Edge-mount) | SMA 側插接頭 | 側插 SMA（End-launch）板上佔位 6.35 × 4.5 mm，板面以上 2.4 mm；筒身伸出板邊 |
| IPEX 接頭 (MHF / U.FL) | IPEX 接頭 | IPEX MHF I（U.FL 相容）3.0 × 2.6 × 1.25 mm |

- 兩者屬於 RF 元件，可直接串在 RF 路徑中（例如 PA → IPEX → 線材 → SMA → Antenna）。在 Properties 的 RF / LINK BUDGET 填入 **Loss (dB)**（接頭插入損耗）與 **Max Input Level (dBm)**，Link Budget 以被動元件模型計算：Tx 扣除損耗並受 Max Input 限制，Rx 以 NF = Loss 串入 Friis。未填值時路徑標示未完成，不以假定值代入；配接線材損耗請填在連線 Loss。
- **側插 SMA 必須貼齊板邊**：未貼齊時 Placement 狀態列與 PRD 待補資料會提示；選取後按「貼齊最近板邊」即可移到最近且不違反 Keep Out 的板邊。
- 尺寸為規劃值，請依實際料號 datasheet 修改 IC 長／寬／高。
- **擬真外型**（Placement 2D／3D 共用同一份幾何）：
  - 側插 SMA：鍍金法蘭貼在板邊、1/4"-36 螺紋筒身伸出板外（端面有 PTFE 介質與中心針）、中心針平貼上表面、兩側接地腳夾住上下兩面。**旋轉決定筒身朝向**：0° 上、90° 右、180° 下、270° 左；「貼齊最近板邊」會同時設定方向與位置，新擺放時也會自動貼齊。上下兩面都有接地腳，因此預設啟用背面 Keep Out；另一面俯視會以半透明顯示接地腳與筒身。
  - IPEX（MHF I／U.FL 相容）：米色 LCP 底座、兩側接地片、訊號腳、銀色插座外殼與中心針；旋轉會轉動訊號腳方向。
  - 外型隨 IC 長／寬等比縮放；俯視畫布會自動加大邊界以顯示伸出板外的筒身。

## 機構件：螺絲鎖孔

元件庫新增 **Mechanical** 類別的 **螺絲鎖孔 (Screw Hole)**（搜尋「螺絲」「鎖孔」「screw」「mounting」皆可）。加入後為圓形方塊，可在 Properties 設定：

- **螺絲規格**：M2／M2.5／M3／M4（預設 M3）或自訂。選擇規格會自動帶入鑽孔直徑（ISO 273 精密級間隙孔：2.2／2.7／3.2／4.3 mm）、焊墊／禁佈直徑（4.5／5.2／6／8 mm）與螺絲頭高度；手動修改孔徑會切換為自訂。
- **孔型**：PTH 電鍍孔或 NPTH 非電鍍孔。
- 焊墊／禁佈直徑即 Placement 的圓形佔位；焊墊直徑須大於鑽孔直徑。

Placement 中鎖孔為**貫穿孔**：固定啟用背面 Keep Out，另一面相同 XY 位置不可擺放元件，並以半透明孔位標示（不可在該面拖曳）。擺放面代表螺絲頭所在面，螺絲頭高度計入該面最高元件；3D 視圖顯示圓柱螺絲頭與另一面的孔位。PPT 擺件表、PRD 系統組成也會列出鎖孔。

## 03 PRD 分析

第三頁（原 Design Check）改為 **PRD 分析**，自動讀取第一頁架構圖並即時更新：

- **系統組成**：依方塊類別彙整。
- **CPU／處理器規格**：Processor 類別方塊的 Vendor、Part number、CPU 核心數、時脈（CPU 規格欄位）、Voltage、Power 與連接的記憶體。
- **DDR 規格**與**儲存記憶體（eMMC／Flash／EEPROM）**：容量（記憶體 / 儲存容量欄位，Flash 與 EEPROM 也可填容量）、Frequency 欄位作為速率、連接的處理器；DDR 與儲存總容量自動換算。
- **RF Link Budget 結果**：引用第四頁 Tx 最大功率與 Rx 靈敏度。
- **連線距離預估**：假設兩台相同裝置對連，A 的 Tx 路徑 → B 的 Rx 路徑。同一顆 TRX 中優先配對經過同一天線的 Tx／Rx 路徑，其次同通道。MAPL = P_tx + G_tx + G_rx − Sensitivity，扣除 Fade margin 後以自由空間路損 FSPL = 20log₁₀(d_km) + 20log₁₀(f_MHz) + 32.44 反推距離，同時列出 0 dB margin 的理論上限。
- **工作頻率**設定於第四頁 Link Budget（第三頁也可修改，兩頁共用同一個值，存於 `linkBudget.frequencyMHz`）。留空時自動從天線（其次 TRX）的 Frequency、Part number、Description 欄位辨識，例如「5.8 GHz」；第四頁的「工作頻率」卡片會顯示目前採用的頻率、來源與波長。天線增益、Fade margin 為第三頁全域假設，隨專案存檔與 JSON 匯出。
- **待補資料**：列出缺少的規格欄位與未完成的 RF 路徑。

自由空間模型為視距最佳情況，不含雨衰、地面反射、Fresnel 遮蔽與極化損失。

## 匯出 PPT 報告

頂端列右側 **匯出 PPT** 可在任何分頁使用，下載 `<專案名稱>-report.pptx`（16:9，PowerPoint／Keynote／LibreOffice 可開啟），內容：

1. **封面**：專案名稱、方塊／連線／已擺放 IC／RF 路徑數量、PCB 尺寸與匯出時間。
1. **目錄**：列出各章節與起始頁碼。
1. **PRD 分析**（緊接目錄）：產品總覽（KPI、系統組成、待補資料）、CPU／DDR／儲存記憶體規格表、裝置對連距離預估（含模型假設與公式）。內容與網頁第三頁相同。
2. **方塊架構圖**：Architecture 畫布的高解析度圖片，自動裁切到實際物件範圍，不受目前 Pan／Zoom 影響；選取框與控制點不會出現。沿用目前深色／淺色主題。
3. **PCB 擺件 · Top / Bottom**：兩面各一頁俯視圖（含 Keep Out 與「顯示連線」設定下的虛線），右側列出該面 IC 的封裝、X/Y、尺寸、旋轉與高度；元件多時自動分頁。Bottom 與編輯器相同，使用 Top 視角座標（未鏡像）。
4. **RF Link Budget**：Tx 最大功率與 Rx 靈敏度彙總表（路徑、結果、Gain、NF／限制來源、狀態、警告），以及每條路徑的逐級明細（每頁兩條）。使用目前專案的頻寬與 SNR 設定。

PPT 為匯出當下的快照；修改後請重新匯出。App 仍無第三方依賴，PPTX 由內建的 OOXML 產生器建立。

## 方塊顏色

選取任一方塊後，可在右側 Properties 的 **Block Color** 使用色彩選擇器即時設定填滿色；「使用預設色」恢復 `#1c2938`。顏色會隨複製貼上、存檔、JSON 與 PNG 保留。

## 主題與文字

- 工具列的 **淺色／深色** 按鈕可切換整個編輯器；選擇會寫入專案，PNG 也會使用目前主題的工作區背景。
- 選取方塊後，可在 Properties 調整 **Font、Font Size、Text Color**，設定會立即套用並隨複製、存檔與匯出保留。
- 點選 **T 文字框** 後在畫布拖曳即可建立註解。文字框支援多行文字、自動換行、字型、字級、文字色、背景色、框線色、移動、八方向縮放、框選、複製貼上與刪除。

## 操作

- 左側提供 42 種元件。拖到 Architecture 畫布，或點擊加入。
- **Select**：點選 Block 後可拖曳移動。八個綠色方形 Handle 位於四角與四側，拖曳即可縮放。
- 右側 **Width / Height** 可直接輸入畫布單位；最小尺寸為 180 × 112。工程 Port 很多時，最小尺寸會增加以保留間距。關閉 Snap 即可不受 20 單位格線限制。
- **Rotation** 支援 0° / 90° / 180° / 270°；Port、連線與縮放座標會跟隨旋轉。
- **Connect**：從一個 Connection Point 拖到另一點或另一 Block；也可依序點擊來源點、目標點。連線完成後持續保持 Connect 模式。
- Select 模式中也可以直接拖曳連接點建立連線。
- **圓形點**代表四側 General Connection Point，沒有數量限制；**方形點**代表 Engineering Port。
- 點選 Block 後，右側 **Engineering Ports** 可新增／移除 Port，編輯 Name、Type、Side、Direction、Max Connections。空白上限表示不限數量。欄位離開焦點時套用。
- 超過任一端 Port 的上限會顯示 Warning 並拒絕新增連線。如果把既有 Port 上限降低至目前連線數以下，保留既有連線，並在 Port 與面板顯示警告。
- 同一對 Block 可重複建立多條連線；選取既有線後按右側 **＋ Add parallel connection**，即可在相同端點間再新增一條獨立連線。路徑自動分開，每條線可單獨命名、選取與刪除，仍遵守兩端 Port 上限。Straight 模式的重複線會在端點附近分開，中段保持直線。
- 點選連線可編輯 **Interface Type、Label、Description、Line Style**；支援預設 Orthogonal 與 Straight。
- Block 的 Properties 下方亦有 Connection 清單，可直接選取被其他 Block 遮住的線。
- **Delete** 刪除目前選取的 Block 或單一 Connection。刪除 Block／Port 會同步清除相關連線。輸入欄位中的 Delete 不會刪除圖形。
- **Esc** 取消連線預覽並返回 Select。切換頁籤也會取消尚未完成的連線。
- Tab 可聚焦 Block、Connection 與連接點，Enter / Space 選取或建立連線。

## Demo

預設 5G UAV Communication Platform：15 個 Block、12 個 Engineering Port、20 條 Connection。
CPU 同時連接 DDR、FPGA、SDR、Ethernet PHY、PMIC；Clock Generator 的同一 CLK_OUT Port 連接 FPGA、SDR、RF Transceiver；PMIC 展示不限數量的 Power 分支。
SDR 右側與 RF Transceiver 左側直接展示四條分開的線：IQ / Digital、SPI Control、REF Clock、GPIO Sync。已接線的連接點保持顯示，不必先選取 Block。
RF／PCIe 範例 Port 使用單線上限；一般連接點與工程 Port 同時存在。
示例料號用於展示，不代表相容性或選型驗證。

## 範圍與限制

本次 Phase 1 已包含 Resize、Graph、Port、Connection 與連線屬性編輯。資料共用於三頁，Placement 顯示未放置清單，Design Check 尚未執行規則。
Undo/Redo、Zoom/Pan 仍屬後續工作；PCB Placement、Zone／Design Check、Save／Load／Export 分別在 Phase 3–5。
目前資料只存在記憶體，重新整理會恢復 Demo。
直角線使用端點方向與分支間距做基本路徑計算，沒有障礙物避讓，也不是 PCB Routing。工程 Port 上多條線使用相同實際接點，再以不同彎折間距分支；一般連接點會沿邊界錯開起點。

## 模組

- `js/component-library.js`：元件分類、圖示與模板。
- `js/state.js`：Graph State、CRUD、Port 容量驗證、事件與 UUID。
- `js/demo.js`：Demo 元件、Port 與分支連線。
- `js/geometry.js`：八方向縮放、旋轉、Port 排列、錨點與路徑純計算。
- `js/connection.js`：SVG Edge 增量更新、連線預覽與建立流程。
- `js/workspace.js`：工作區尺寸、鏡頭範圍、縮放、平移與 Fit View。
- `js/theme.js`：深色／淺色主題切換與專案狀態同步。
- `js/text-box.js`：文字框建立、渲染、移動、縮放與選取。
- `js/storage.js`：本機存檔、JSON 驗證與匯入匯出、完整 SVG-to-PNG 渲染。
- `js/clipboard.js`：選取快照、貼上 UUID 與端點重建。
- `js/selection.js`：框選、Shift 多選、群組拖曳。
- `js/free-line.js`：獨立直線、端點拖曳、箭頭與繪製預覽。
- `js/architecture.js`：SVG Block、Handle、Port 與 Pointer 操作。
- `js/properties.js`：Component／Port／Connection 表單。
- `js/app.js`：元件庫、頁籤、工具列、清單、狀態與警告。
- `js/odb-import.js`：ODB++ 讀檔（tgz／tar／zip／資料夾、.Z LZW 解壓）與板外框、元件、封裝解析。
- `js/layout-ui.js`：Layout 元件匯入／移除、清單、2D 繪製、選取與功耗輸入。

傳統 scripts 按序載入 `window.Planner` namespace，支援直接 file:// 開啟。拖曳／縮放不重建 SVG Block，只更新目標節點與相關連線。詳細 Schema 見 `DATA_MODEL.md`。

## 測試

Node.js 24 或更新版本：

```sh
pnpm install --frozen-lockfile
node --test tests/*.test.cjs
```

- `tests/graph.test.cjs`：九組 State／Geometry 測試，包含需求 Case 1–6、Port 容量、八方向與旋轉縮放、兩種路徑、多對多與 JSON 序列化。
- `tests/editor.test.cjs`：十三組 jsdom 事件／DOM 整合測試，涵蓋載入、Drag / Drop / Resize、Select / Delete、Properties、Connect、Warning 與頁籤切換；會捕捉執行時例外。

26 組測試通過。jsdom 使用模擬的 SVG 座標轉換與 hit target，不能替代實際瀏覽器的視覺、原生 Pointer Capture、縮放比例與滑鼠命中驗收。此環境的瀏覽器工具阻擋本機 file:// 頁面，尚未完成真實瀏覽器驗收。







### Virtual IC placement

Open **Placement** after creating your Block Diagram. Click an inventory item or **放入所有 IC** to create one planning footprint per block. Drag footprints on the PCB, edit X/Y in millimeters, rotate by 90°, or return a footprint to the inventory. Board dimensions are adjustable (10–1000 mm); placements stay inside the board. Red outlines identify overlapping footprints. Dashed lines follow the architecture connections and can be hidden.

Placement changes preserve the logical diagram. Project save/load and JSON import/export include board dimensions and placements; deleting a block removes its footprint. Set **IC 長 (mm)**, **IC 寬 (mm)** and **IC 高 (mm)** in the Architecture component properties; **IC 面積 (mm²)** is calculated as length × width. Placement uses these same dimensions, including for existing footprints and 3D solids; edit physical dimensions in Architecture. Changes that cannot fit an already placed IC on the board are rejected. Older projects inherit IC dimensions from existing placements, or default to 12 × 12 mm.

Sizes and drawn pads are illustrative planning geometry, not manufacturer packages or verified pin assignments.


Placement opens in **3D 旋轉檢視**. Drag to rotate the board, use the mouse wheel to zoom, or focus the view and use arrow keys and +/−. Click a solid to select its component. **俯視擺件** retains the drag-to-place editor; **重設視角** restores the default camera. Set **板厚 mm** and apply board dimensions to update the board solid. The height summary reports the tallest IC on each face and the total system height (tallest Top IC + board thickness + tallest Bottom IC).

IC 高 is the physical Z height; older IC footprint dimensions remain the length and width, preserving existing placement layouts. Older files default to 1.5 mm IC height and 1.6 mm board thickness. These values persist through local save/load, copy/paste, and JSON export/import.

Architecture properties include **IC 封裝** with QFN, BGA and SOT options. SOT exposes **SOT 總 PIN 腳數**, accepting even integers from 2 to 64 (default 6), with half on each side. Placement top and 3D views show the symmetric SOT leads and rotate them with the component. Configured IC dimensions include the lead envelope; the SOT body is inset within it. Package information persists in copy/paste and project files; older projects default to QFN. These planning leads do not assign engineering ports to physical pins.


Use **擺放面** to choose Top or Bottom before adding ICs. The selected IC editor can move an existing component to the other side. The 2D placement editor shows only the chosen face using a shared Top-reference XY coordinate system (Bottom is not mirrored); collisions are checked separately on each side. **查看 Bottom 3D** turns the camera underneath the board, and dragging can rotate between both sides. Bottom bodies extend below Z = 0; the PCB correctly occludes the far mounting face.

Board width/height/thickness inputs retain uncommitted edits across view updates. Click **套用板尺寸** to apply them; the result or validation error appears immediately below the board controls. Shrinking the board moves placements within its boundaries; a board smaller than any individual rotated IC envelope is rejected. Input ranges are 10–1000 mm for width/height and 0.1–100 mm for thickness.


The component list now appears above the Placement canvas and lists every Architecture component, its package/dimensions and current placement status. Each row has **放到 TOP** and **放到 Bottom** actions: unplaced ICs are created on the chosen side; existing ICs move to that side without changing their XY coordinates or rotation. Either action selects the IC and opens its face in the 2D placement editor. Clicking an already placed IC's name selects it. The upper face selector is a **俯視檢視面** filter, while the optional bulk action places only unplaced ICs on the current face.

Click **取消擺放** in an IC's row or selected IC editor to return it to the unplaced state. This removes only its PCB placement and preserves the Architecture component, ports and connections. The row action is disabled for unplaced ICs; choose TOP or Bottom to place the IC again.


### RF Link Budget (page 04)

1. Add **RF Transceiver** (TRX), PA/LNA, Filter/RF Switch/Duplexer and Antenna components in Architecture. Select a component to enter its RF parameters. Empty RF values are intentionally unconfigured, not assumed to be zero.
2. TRX supports 1–4 Tx and 1–4 Rx channels. Its Tx DA output power (dBm), Rx internal LNA gain and NF (dB) are shared by all channels. PA uses Gain and output-referred P1dB. LNA uses Gain and NF. Passive Filter/RF Switch/Duplexer use Loss and Max Input Level.
3. Connect components with engineering connections whose **Interface Type** is **RF**. Set the **Tx 通道** / **Rx 通道** on connections directly adjacent to TRX; channels on intermediate wires do not select the lane. Tx arrows run TRX → RF chain → Antenna; Rx arrows run Antenna → RF chain → TRX. **RF 路徑方向** can restrict an edge to Tx/Rx, or permit both directions for a switched shared path. Every connection has a Loss (dB) field (default 0); only RF connections enter this calculation. Free drawing lines have no RF semantics.
4. Open **Link Budget**. Set Rx equivalent noise bandwidth in MHz and required SNR in dB. Results update from graph data and include each TRX channel, path, limiting stage and expandable per-stage values. Channels without a connected RF path, missing data, unsupported stages or cycles have no numeric result. Multiple branches are shown separately with conditional-use warnings (no splitter or combiner model). Up to 64 paths and 2000 visits per channel are explored; a truncated result is marked incomplete.
5. **匯出 Excel (.xlsx)** downloads a real OOXML workbook with Summary, Stages, RF Components, Connections and Assumptions sheets. It is a computed snapshot; edits in Excel do not recalculate the RF model. Recalculate in the app and export again. The workbook includes missing-data warnings and model assumptions.

Tx estimates maximum conducted power at the antenna feed. It subtracts connection and passive losses, adds amplifier gain, and reduces the available DA drive to satisfy all PA output P1dB caps and passive max-input caps. This is a conservative planning-cap approximation, not a nonlinear compression or Psat simulation; it excludes modulation back-off. LNA gain on a Tx path is linear-only and flagged because LNA compression limits are not provided.

Rx uses the Friis noise-factor cascade in signal order from Antenna to TRX, including line losses and the TRX input LNA. At 290 K, a passive stage has NF equal to its loss. Antenna-referred sensitivity = −174 + 10 log10(BW Hz) + cascaded NF + required SNR, in dBm. It does not model mixer/ADC contributions after the TRX LNA, antenna gain, EIRP, propagation loss, matching, interference or frequency response. All passive losses are assumed to be at the 290 K reference temperature.

References: [Analog Devices: Improving Receiver Sensitivity with External LNA](https://www.analog.com/en/resources/technical-articles/improving-receiver-sensitivity-with-external-lna.html), [Keysight: P1dB](https://www.keysight.com/us/en/use-cases/measure-amplifier-gain-compression-and-p1db.html), [Microsoft: SpreadsheetML structure](https://learn.microsoft.com/en-us/office/open-xml/spreadsheet/structure-of-a-spreadsheetml-document).

Deploy the complete `index.html`, `css` and `js` directories together, including `rf-model.js`, `link-budget.js`, `link-budget-ui.js`, and `xlsx-export.js`. No CDN, backend or runtime installation is required.


Connect between general connection points on two RF signal components now defaults to RF. An explicit interface selection or typed engineering port still takes precedence. Link Budget detects older Digital connections between RF components and offers an explicit conversion action; existing graphs are not silently reinterpreted. Missing-path diagnostics identify these excluded lines. SDR/baseband and clock/power/control connections do not default to RF.


### Managed TRX and RF Switch ports

TRX Tx/Rx counts now maintain named TX1…TX4 (outputs) and RX1…RX4 (inputs) RF engineering ports. Connect to the named squares on the block; port names are shown beside them. Port identity determines the Link Budget channel, taking precedence over manually entered wire channel metadata. Remaining port UUIDs and connections are preserved when counts increase. A reduction is rejected if a removed port still has connections; disconnect that port first. Managed RF ports are removed through the count controls rather than individual delete buttons. Non-RF control ports remain independent.

RF Switch exposes **RF 分支 Port 數量** (1–32, default 2; RFC is additional). Each managed RF port has its own **Port Loss (dB)** (0–100) and **Port Max Level (dBm)** (−100–100), initially unconfigured. Connect both the entry and exit wires to distinct named RF ports. A traversed switch contributes two stages: entry-port loss and exit-port loss, summed; each Max Level is treated as that loss stage's input power cap. Rx includes both losses in its cascaded noise model. General-anchor switch paths are incomplete unless they contain older explicit aggregate loss/max-input values, in which case the old approximation is preserved with a migration warning. New designs should always use named RF ports. Switch branches represent alternative switching paths, not simultaneous power splitting.

The RF ports editor appears directly below the component RF parameters. Ports persist in saved projects and copy/paste; compatible legacy named RF ports are adopted without replacing their UUIDs. Excel now includes an **RF Ports** worksheet with each port's owner, direction, managed lane, loss and maximum level.


### Fixed RF port sides and switch common port

All managed TRX TXn and RXn ports are fixed on the **right**. An RF Switch has **RF1…RFN on the left** and exactly one **RFC on the right**. RF 分支 Port 數量 counts left branches only (1–32); total managed RF ports = N + 1. RFC remains present at every branch count and has its own Loss and Max Level, like every branch. The managed ports' names and sides are fixed; non-RF engineering ports remain independently configurable.

Switch routing evaluates RFN ↔ RFC paths, not RFN ↔ RFM. Existing port IDs, values and connected endpoint references survive layout updates. For older switch projects without the common-port layout marker, the last right-hand managed RF port is adopted as RFC, preserving its UUID/parameters/connections; missing left branch ports are then added. Legacy TRX RX ports move to the right and wire anchor sides update accordingly.


### Differential TRX RF ports and Balun

Select a TRX and set **RF 走線模式** separately on each TXn/RXn port: **單端 Single-ended** (default) or **差分 Differential (+/−)**. The port retains its UUID and lane when toggled; connected RF wires redraw as double traces in differential mode. A differential port represents one logical RF channel carrying the +/− pair, not two independently routed channels. Wire Loss and power refer to the complete channel; no automatic 3 dB split/combination adjustment is applied.

The RF library includes **Balun**, with a fixed differential **BAL +/−** port on the left and single-ended **UNBAL** on the right, both bidirectional. Fill its Loss and Max Input Level for Tx evaluation (Loss is required for Rx). Connect TRX differential → BAL, then UNBAL → single-ended RF chain for Tx; reverse signal flow for Rx. Link Budget checks endpoint modes, requires traversal between BAL and UNBAL and includes the balun insertion loss in Tx gain / Rx noise cascade. A direct differential-to-single-ended wire is marked incomplete. This planning model does not simulate impedance transformation, amplitude/phase imbalance or physical PCB pair-length matching.


### Individually connectable differential conductors

Differential TRX channels now display two separate connection points, e.g. **TX1+ / TX1−** and **RX1+ / RX1−**, on the right. Balun likewise displays separate **BAL+ / BAL−** endpoints on the left, plus UNBAL on the right. Connect + to + and − to − independently with Connect. Each endpoint can have its own wire and capacity is enforced per conductor; the channel's routing-mode setting remains shared.

Link Budget groups a complete pair into one RF channel, with no automatic 3 dB adjustment. It requires the same source/destination port pair, correct matching polarity, equal Loss and equal RF route mode on both wires. Incomplete pairs, crossed polarity or differing pair loss are flagged rather than assumed valid. Only one leg is evaluated numerically; both wire IDs appear in the editable route details. Existing unsplit differential wires keep their IDs and appear at the + endpoint; add the missing − wire to complete the pair. Switching back to single-ended is blocked while any − wire remains. Excel Connections includes source/target port and polarity.


### IC Keep Out and component specifications

Every component's Architecture inspector has independent **啟用同面 Keep Out** and **啟用背面 Keep Out** controls. **同面額外邊距 (mm／每側)** expands the rotated IC envelope by that margin on all four sides (default 1 mm; 0–1000 allowed). Opposite-face Keep Out is the exact XY projection of the rotated IC envelope, without extra margin. Top and Bottom share the same XY reference. Keep Out belongs to the placed IC, moves/rotates with it, and disappears when it is unplaced or deleted. Regions may extend outside the board; only on-board IC footprints are constrained. Other IC footprints cannot overlap the protected rectangle; touching its boundary is allowed. Protected rectangles may overlap one another if no other IC footprint enters them.

Placement shows amber same-face regions and purple opposite-face regions in 2D and on the visible 3D board face. Adding an IC searches for a legal free position. Dragging, numeric XY edits, rotation, face changes, IC size/Keep Out edits and board resize all check the rule before committing. A blocked action preserves previous geometry and shows a reason. Board shrinking is rejected if clamping would create a Keep Out conflict. Previously valid data is preserved when another edit fails. Imports with enabled Keep Out violations are rejected rather than silently moving ICs. Legacy components default to both Keep Out controls disabled.

CPU properties include **CPU 核心數** and **CPU 時脈 (MHz)**. DDR and the new **eMMC** library component include capacity and a unit selector (**Mb, Gb, MB, GB, TB**; case distinguishes bits from bytes). Empty specification values are allowed and mean unconfigured. These fields, along with Keep Out settings, persist in JSON/local saves and component copy/paste.
