(function () {
  'use strict';
  const groups = {
    Processor: ['CPU', 'SoC', 'MCU', 'FPGA'], Memory: ['DDR', 'eMMC', 'Flash', 'EEPROM'],
    Communication: ['Ethernet PHY', 'PCIe Switch', 'USB Hub', 'SerDes', 'MIPI Interface'],
    RF: ['SDR', 'RF Transceiver', 'PA', 'LNA', 'RF Switch', 'Balun', 'Filter', 'Duplexer', 'Antenna', 'IPEX Cable'],
    Clock: ['XO', 'TCXO', 'OCXO', 'PLL', 'Clock Generator'],
    Power: ['PMIC', 'Buck Converter', 'Boost Converter', 'LDO'],
    Passive: ['R', 'L', 'C'],
    Connector: ['Connector', 'USB Connector', 'Ethernet Connector', 'RF Connector', 'SMA Edge Mount', 'IPEX', 'B2B Connector', 'B2B Plug'],
    GNSS: ['GNSS Receiver', 'GNSS Antenna'], Sensor: ['IMU', 'Temperature Sensor', 'Generic Sensor', 'Camera Module'],
    Audio: ['Microphone', 'Receiver', 'Speaker'],
    Mechanical: ['Screw Hole', 'RJ45 Jack', 'USB Receptacle', 'HDMI Receptacle', 'SIM Card Slot', 'SD Card Slot', 'Power Jack', 'Shield Can', 'Cutout', 'Spring Contact', 'Pogo Pin', 'FPC Connector', 'Tact Switch', 'Battery Connector'],
    Other: ['Generic IC', 'Generic Block']
  };
  const colors = { Processor:'#7ea9f5',Memory:'#b09aea',Communication:'#75c2d6',RF:'#69d5ba',Clock:'#e6c57d',Power:'#e99a76',Interface:'#9baac5',Connector:'#9baac5',Passive:'#dbc384',GNSS:'#a2ca7c',Sensor:'#d493bf',Audio:'#f0a3a3',Mechanical:'#b8c4d2',Other:'#99aabb' };
  const icons = { Processor:'▣',Memory:'▤',Communication:'⇄',RF:'⌁',Clock:'◷',Power:'ϟ',Interface:'⇥',Connector:'⇥',Passive:'Ω',GNSS:'◎',Sensor:'◇',Audio:'♪',Mechanical:'⊚',Other:'□' };
  window.Planner = { library: Object.entries(groups).flatMap(([category,names]) => names.map(name => ({name,category}))), groups, colors, icons };
  const P=window.Planner;
  // Imperial codes encode nominal dimensions in hundredths of an inch.
  P.imperialPackages=Object.fromEntries(['0201','0402','0603','0804','1005'].map(code=>[code,{icWidth:Number((Number(code.slice(0,2))*.254).toFixed(3)),icHeight:Number((Number(code.slice(2))*.254).toFixed(3))}]));
  P.isPassive=c=>['R','L','C'].includes(c.type);
  // Mechanical screw (mounting) hole: a round through-hole footprint. ISO 273 fine-series clearance drill,
  // pad / keep-out ring sized for the screw head, and default head height above the board.
  P.isScrewHole=c=>c?.type==='Screw Hole';
  // RF connectors with planning footprints (Custom package; adjust to the chosen part's datasheet).
  // I/O mechanical parts: variant presets with planning footprints (W across × L into board × H above board, mm).
  // Values are typical catalogue envelopes; edit IC 長／寬／高 to match the chosen part's datasheet.
  P.ioVariants={
    'RJ45 Jack':[['magjack','RJ45 含網路變壓器（MagJack）',15.9,21.3,13.5,true],['plain','RJ45 不含變壓器',15.9,16,13.3,true]],
    'USB Receptacle':[['c','USB Type-C 母座',8.94,7.35,3.26,false],['a','USB Type-A 母座',13.1,14,7,true],['microb','USB Micro-B 母座',7.5,5,2.6,false]],
    'HDMI Receptacle':[['a','HDMI 標準 Type-A 母座',15,11.5,6.1,true],['mini','Mini HDMI（Type-C）母座',11.2,7.5,3.4,false],['micro','Micro HDMI（Type-D）母座',6.4,7,2.5,false]],
    'SIM Card Slot':[['nano','Nano-SIM 卡座（Push-Push）',14,13,1.4,false],['micro','Micro-SIM 卡座',15.5,16,1.5,false]],
    'Power Jack':[['dc21','DC 圓孔插座 5.5 × 2.1 mm（穿孔）',9,14,11,true],['dc25','DC 圓孔插座 5.5 × 2.5 mm（穿孔）',9,14,11,true],['dc135','DC 圓孔插座 3.5 × 1.35 mm（SMT）',7,10,6,false],['tb2','2-pin 螺絲端子台 5.08 mm',10.16,7.6,10,true]],
    // Extra fields after keepOutOpposite: pins and pitch (mm) where the model draws a contact row.
    'Spring Contact':[['gnd','接地彈片 2.0 × 3.0 mm（自由高 1.8 mm）',2,3,1.8,false],['gndl','接地彈片 3.0 × 5.0 mm 長行程（自由高 3.0 mm）',3,5,3,false],['ant','天線饋點彈片 2.5 × 4.0 mm（鍍金，自由高 2.5 mm）',2.5,4,2.5,false]],
    'Pogo Pin':[['2p254','Pogo pin 2P · pitch 2.54 mm',6.1,3,3,false,2,2.54],['3p254','Pogo pin 3P · pitch 2.54 mm',8.6,3,3,false,3,2.54],['4p254','Pogo pin 4P · pitch 2.54 mm',11.2,3,3,false,4,2.54],['5p254','Pogo pin 5P · pitch 2.54 mm',13.7,3,3,false,5,2.54],['4p200','Pogo pin 4P · pitch 2.0 mm',9,2.6,2.5,false,4,2],['6p127','Pogo pin 6P · pitch 1.27 mm',8.6,2.2,2,false,6,1.27],
      ['t2p254','對接靶點 Target pad 2P · 2.54 mm',6.1,3,.1,false,2,2.54],['t4p254','對接靶點 Target pad 4P · 2.54 mm',11.2,3,.1,false,4,2.54],['t5p254','對接靶點 Target pad 5P · 2.54 mm',13.7,3,.1,false,5,2.54]],
    'FPC Connector':[['zif05-10','ZIF 翻蓋式 0.5 mm 10P',9.1,5,1.2,false,10,.5],['zif05-20','ZIF 翻蓋式 0.5 mm 20P',14.1,5,1.2,false,20,.5],['zif05-30','ZIF 翻蓋式 0.5 mm 30P',19.1,5,1.2,false,30,.5],['zif05-40','ZIF 翻蓋式 0.5 mm 40P',24.1,5,1.2,false,40,.5],
      ['zif03-24','ZIF 翻蓋式 0.3 mm 24P',11.2,3.9,.9,false,24,.3],['zif03-40','ZIF 翻蓋式 0.3 mm 40P',16,3.9,.9,false,40,.3],['slide05-20','ZIF 抽屜式 0.5 mm 20P',14.1,4.6,2,false,20,.5],['lif10-10','LIF 1.0 mm 10P（非 ZIF）',13,5.5,2.5,false,10,1]],
    'Tact Switch':[['6x6','輕觸開關 6 × 6 mm（上按）',6,6,5,false],['4x4','輕觸開關 4 × 4 mm（上按）',4,4,2.5,false],['3x3','輕觸開關 3 × 3 mm（上按）',3,3,1.5,false],['side','側按開關 4.7 × 3.5 mm（Side-push SMT，貼板邊）',4.7,3.5,3.5,false],['side-phone','手機側鍵 3.5 × 2.9 mm（薄型 Side-key SMT，貼板邊）',3.5,2.9,1.35,false],['side-6x6','直角輕觸開關 6 × 6 mm（DIP 側插，按鍵突出板邊）',6.5,6,3.6,true],['side-12','直角輕觸開關 12 × 12 mm（DIP 側插，按鍵突出板邊）',12.5,12,7.3,true]],
    'Battery Connector':[['ph2','JST PH 2.0 mm 2P 側插（線對板）',6,7.6,4.8,false,2,2],['zh15','JST ZH 1.5 mm 2P 側插（線對板）',4.5,5.4,3.5,false,2,1.5],['sh10','JST SH 1.0 mm 2P 側插（線對板，SMT）',4,4.25,2.95,false,2,1],
      ['cr2032','CR2032 鈕扣電池座（SMT）',23,20.5,4.3,false],['cr1220','CR1220 鈕扣電池座（SMT）',15,13.5,3.5,false],['clip','電池彈片接點（+／− 一組）',8,4,2.5,false],
      ['btb6','手機電池 BTB 母座 6P（0.4 mm，兩端大電流電源腳）',4.2,2.6,.8,false,6,.4],['btb10','手機電池 BTB 母座 10P（0.4 mm，兩端大電流電源腳）',5.4,2.6,.8,false,10,.4],
      ['blade3','手機電池刀片式接頭 3P（2.5 mm，側面彈片接觸）',9.3,5.5,4.3,false,3,2.5],['blade4','手機電池刀片式接頭 4P（2.5 mm，側面彈片接觸）',11.8,5.5,4.3,false,4,2.5],['blade5','手機電池刀片式接頭 5P（2.5 mm，側面彈片接觸）',14.3,5.5,4.3,false,5,2.5]],
    // Acoustic parts. Microphone extras: port ('top' | 'bottom'); bottom-port MEMS needs a sound hole through the PCB,
    // so the opposite face stays clear. Round parts (ECM, round speakers) use W = L = Ø.
    // Camera modules. Rear (rear-*) modules sit in a board cutout that follows the module (cameraCutout); their
    // height is the total module height measured from the board bottom face.
    // Board-to-board stacking connectors. Extras: pins, pitch, mated (stacking) height. icThickness is the height of
    // the half on the main board (receptacle); the plug on the sub board is the mated height minus that.
    'B2B Connector':[['04-20-08','B2B 0.4 mm 20P · 合高 0.8 mm',5.8,2.6,.48,false,20,.4,.8],['04-40-08','B2B 0.4 mm 40P · 合高 0.8 mm',9.8,2.6,.48,false,40,.4,.8],['04-60-10','B2B 0.4 mm 60P · 合高 1.0 mm',13.8,2.9,.6,false,60,.4,1],
      ['05-40-15','B2B 0.5 mm 40P · 合高 1.5 mm',12.2,3.6,.9,false,40,.5,1.5],['05-80-30','B2B 0.5 mm 80P · 合高 3.0 mm',22.2,4.6,1.8,false,80,.5,3],['08-40-60','B2B 0.8 mm 40P · 合高 6.0 mm（堆疊用）',19,5.4,3,false,40,.8,6],['08-80-100','B2B 0.8 mm 80P · 合高 10 mm（堆疊用）',35,5.4,5,false,80,.8,10]],
    // Plug (公座) series mirror the receptacle series: slightly smaller housing, height = mated − receptacle height.
    'B2B Plug':null,
    'Camera Module':[['front-8','前鏡頭模組 8.5 × 8.5 × 4.2 mm（貼板，FPC／BTB 連接）',8.5,8.5,4.2,false],['front-6','前鏡頭模組 6.5 × 6.5 × 3.5 mm（貼板）',6.5,6.5,3.5,false],
      ['rear-8','後鏡頭模組 8.5 × 8.5 × 5.5 mm（穿板，自動撈空）',8.5,8.5,5.5,false],['rear-11','後鏡頭模組 11 × 11 × 6.5 mm（穿板，自動撈空）',11,11,6.5,false],['rear-ois','後鏡頭模組 OIS 12.5 × 12.5 × 7.2 mm（穿板，自動撈空）',12.5,12.5,7.2,false],
      ['m12','M12 鏡頭模組 14 × 14 × 18 mm（鏡座＋M12 鏡頭，貼板）',14,14,18,false]],
    'Microphone':[['mems-b','MEMS 麥克風 下開孔 Bottom-port 3.5 × 2.65 mm',3.5,2.65,.98,true],['mems-bs','MEMS 麥克風 下開孔 小型 2.75 × 1.85 mm',2.75,1.85,.9,true],['mems-t','MEMS 麥克風 上開孔 Top-port 3.76 × 2.95 mm',3.76,2.95,1.1,false],
      ['ecm6','駐極體麥克風 ECM Ø6 × 2.7 mm',6,6,2.7,false],['ecm4','駐極體麥克風 ECM Ø4 × 1.5 mm',4,4,1.5,false]],
    'Receiver':[['r1206','聽筒 Receiver 12 × 6 × 2.5 mm（彈片接點）',12,6,2.5,false],['r1508','聽筒 Receiver 15 × 8 × 3 mm（彈片接點）',15,8,3,false],['r0806','聽筒 Receiver 8 × 6 × 2 mm（薄型）',8,6,2,false]],
    'Speaker':[['s1511','微型喇叭 15 × 11 × 3 mm（彈片接點）',15,11,3,false],['s2015','微型喇叭 20 × 15 × 4 mm（彈片接點）',20,15,4,false],['box1611','喇叭音腔模組 Speaker box 16 × 11 × 4.5 mm',16,11,4.5,false],
      ['r20','圓形喇叭 Ø20 × 4 mm',20,20,4,false],['r28','圓形喇叭 Ø28 × 5 mm',28,28,5,false],['r40','圓形喇叭 Ø40 × 6 mm',40,40,6,false]],
    'SD Card Slot':[['micro','microSD 卡座（Push-Push）',14.5,15.2,1.85,false],['sd','SD 標準卡座（Push-Push）',28.5,29,3.1,false]]};
  // RF shield can: covers other parts. Wall 0.2 mm, lid 0.15 mm; parts inside need ≥ 0.3 mm from the wall
  // and ≥ 0.2 mm below the lid.
  P.isShield=c=>c?.type==='Shield Can';
  P.shieldSizes=[['s','小型 10 × 10 × 1.5 mm',10,10,1.5],['m','中型 20 × 20 × 2.5 mm',20,20,2.5],['l','大型 30 × 30 × 3 mm',30,30,3]];
  P.shieldRules={wall:.2,lid:.15,sideClearance:.3,lidClearance:.2};
  P.validShield=c=>['one','two'].includes(c.shieldStyle)&&typeof c.shieldSeeThrough==='boolean';
  P.ioVariants['B2B Plug']=P.ioVariants['B2B Connector'].map(([k,label,w,l,h,ko,pins,pitch,mated])=>[k,label.replace('B2B','B2B 公座'),Number((w-.6).toFixed(2)),Number((l-.3).toFixed(2)),Number((mated-h).toFixed(3)),ko,pins,pitch,mated]);
  P.ioVariant=c=>(P.ioVariants[c?.type]||[]).find(v=>v[0]===c.connectorVariant)||(P.ioVariants[c?.type]||[])[0]||null;
  P.ioVariantDefaults=(type,key)=>{const v=(P.ioVariants[type]||[]).find(x=>x[0]===key)||(P.ioVariants[type]||[])[0];return v?{connectorVariant:v[0],icPackage:'Custom',packageSpec:v[1],icWidth:v[2],icHeight:v[3],icThickness:v[4],keepOutOpposite:v[5],...(type==='Camera Module'?{cameraCutout:v[0].startsWith('rear')}:{}),...(type==='B2B Connector'||type==='B2B Plug'?{b2bMatedHeight:v[8],b2bPins:v[6]}:{})}:{};};
  // B2B user parameters: pin count (even, two rows) and the pin-1 corner as seen from the top view at 0°.
  // Create the matching plug for a receptacle: same series, pin count, mated height and P1 corner, paired to it.
  P.addB2BPlugFor=rc=>{if(!P.isB2BReceptacle?.(rc))return null;const name=/母座/.test(rc.name)?rc.name.replace('母座','公座'):rc.name+' 公座',d=P.ioVariantDefaults('B2B Plug',rc.connectorVariant);
    const pc=P.addComponent('B2B Plug',(rc.x||70)+(rc.width||200)+40,rc.y||100,{name,...d,b2bPin1:rc.b2bPin1,b2bMateId:rc.id});P.update(pc.id,P.b2bChanges(pc,{pins:rc.b2bPins,mated:rc.b2bMatedHeight}),'ic-size');
    if(P.state.subBoard&&P.state.placements.some(p=>p.componentId===rc.id))P.placement?.place(pc.id);return pc;};
  P.b2bPin1Corners=[['tl','左上'],['tr','右上'],['bl','左下'],['br','右下']];
  P.validB2B=c=>Number.isFinite(c.b2bMatedHeight)&&c.b2bMatedHeight>c.icThickness+1e-9&&c.b2bMatedHeight<=50&&Number.isInteger(c.b2bPins)&&c.b2bPins>=4&&c.b2bPins<=400&&c.b2bPins%2===0&&['tl','tr','bl','br'].includes(c.b2bPin1)&&(c.type!=='B2B Plug'||c.b2bMateId===null||typeof c.b2bMateId==='string');
  // Length follows the pin count: (pins/2) × pitch + the variant's end allowance (housing ends / hold-downs).
  P.b2bChanges=(c,{pins=c.b2bPins,mated=c.b2bMatedHeight}={})=>{const v=P.ioVariant(c),pitch=v[7],extra=v[2]-(v[6]/2)*pitch,plug=c.type==='B2B Plug',rec=(P.ioVariants['B2B Connector'].find(x=>x[0]===v[0])||v)[4];
    // A plug's own height is what is left of the mated height above the receptacle.
    return {b2bPins:pins,b2bMatedHeight:mated,icWidth:Number(((pins/2)*pitch+extra).toFixed(3)),...(plug?{icThickness:Number(Math.max(.1,mated-rec).toFixed(3))}:{}),packageSpec:`B2B ${plug?'公座':'母座'} ${pitch} mm ${pins}P · 合高 ${mated} mm`};};
  // Rear camera: the module drops into an auto-generated board cutout (footprint + gap) that moves with it.
  P.cameraThrough=c=>c?.type==='Camera Module'&&!!c.cameraCutout;
  P.validCamera=c=>typeof c.cameraCutout==='boolean'&&Number.isFinite(c.cameraCutoutGap)&&c.cameraCutoutGap>=0&&c.cameraCutoutGap<=10&&Number.isFinite(c.cutoutClearance)&&c.cutoutClearance>=0&&c.cutoutClearance<=50;
  P.isEdgeMount=c=>c?.type==='SMA Edge Mount'||['RJ45 Jack','USB Receptacle','HDMI Receptacle','Power Jack'].includes(c?.type)||c?.type==='Tact Switch'&&String(c.connectorVariant).startsWith('side');
  // Parts with a cable / wire inserted from one side need free board space in front of that side.
  P.cableEntry=c=>c?.type==='FPC Connector'||c?.type==='Battery Connector'&&['ph2','zh15','sh10'].includes(c.connectorVariant);
  // Cutout (撈空區): a through-board opening. Size from IC 長／寬; parts keep cutoutClearance away on both faces.
  P.isCutout=c=>c?.type==='Cutout';
  P.cutoutShapes=[['rect','矩形'],['round','圓角矩形'],['circle','圓形']];
  P.validCutout=c=>['rect','round','circle'].includes(c.cutoutShape)&&Number.isFinite(c.cutoutRadius)&&c.cutoutRadius>=0&&c.cutoutRadius<=500&&Number.isFinite(c.cutoutClearance)&&c.cutoutClearance>=0&&c.cutoutClearance<=50&&(c.cutoutShape!=='circle'||Math.abs(c.icWidth-c.icHeight)<1e-9);
  P.typeDefaults={'RJ45 Jack':{name:'RJ45 網路接口',...P.ioVariantDefaults('RJ45 Jack')},'USB Receptacle':{name:'USB 接口',...P.ioVariantDefaults('USB Receptacle')},'HDMI Receptacle':{name:'HDMI 接口',...P.ioVariantDefaults('HDMI Receptacle')},'SIM Card Slot':{name:'SIM 卡槽',...P.ioVariantDefaults('SIM Card Slot')},'SD Card Slot':{name:'SD 卡槽',...P.ioVariantDefaults('SD Card Slot')},'Power Jack':{name:'電源接口',...P.ioVariantDefaults('Power Jack')},'IPEX Cable':{name:'IPEX Cable',icPackage:'Custom',packageSpec:'同軸線材（IPEX–IPEX 跳線）'},'B2B Connector':{name:'B2B 母座',...P.ioVariantDefaults('B2B Connector','04-40-08'),b2bPin1:'tl'},'B2B Plug':{name:'B2B 公座',...P.ioVariantDefaults('B2B Plug','04-40-08'),b2bPin1:'tl',b2bMateId:null},'Camera Module':{name:'相機模組',...P.ioVariantDefaults('Camera Module','rear-8'),cameraCutoutGap:.3,cutoutClearance:.5},Microphone:{name:'麥克風',...P.ioVariantDefaults('Microphone')},Receiver:{name:'聽筒',...P.ioVariantDefaults('Receiver')},Speaker:{name:'喇叭',...P.ioVariantDefaults('Speaker')},'Spring Contact':{name:'彈片',...P.ioVariantDefaults('Spring Contact')},'Pogo Pin':{name:'Pogo Pin',...P.ioVariantDefaults('Pogo Pin')},'FPC Connector':{name:'FPC 連接器',...P.ioVariantDefaults('FPC Connector'),cableClearance:5},'Tact Switch':{name:'按鈕',...P.ioVariantDefaults('Tact Switch')},'Battery Connector':{name:'電池接頭',...P.ioVariantDefaults('Battery Connector'),cableClearance:5},
    Cutout:{name:'撈空區',icPackage:'Custom',packageSpec:'板內撈空（貫穿）',icWidth:10,icHeight:6,icThickness:.1,cutoutShape:'round',cutoutRadius:1,cutoutClearance:.5},'Shield Can':{name:'屏蔽罩',icPackage:'Custom',packageSpec:'RF 屏蔽罩（一件式）',icWidth:20,icHeight:20,icThickness:2.5,shieldStyle:'one',shieldSeeThrough:false},'SMA Edge Mount':{name:'SMA 側插接頭',icPackage:'Custom',packageSpec:'側插 SMA（End-launch / Edge-mount）',icWidth:6.35,icHeight:4.5,icThickness:2.4,keepOutOpposite:true},
    IPEX:{name:'IPEX 接頭',icPackage:'Custom',packageSpec:'IPEX MHF I（U.FL 相容）',icWidth:3,icHeight:2.6,icThickness:1.25}};
  P.libraryLabels={'Screw Hole':'螺絲鎖孔 (Screw Hole)','RJ45 Jack':'RJ45 網路接口','USB Receptacle':'USB 接口 (Type-C / A / Micro-B)','HDMI Receptacle':'HDMI 接口 (標準 / Mini / Micro)','SIM Card Slot':'SIM 卡槽 (Nano / Micro)','SD Card Slot':'SD 卡槽 (microSD / SD)','Power Jack':'電源接口 (DC 插座 / 端子台)','Shield Can':'屏蔽罩 Shielding (RF Shield Can)',Cutout:'撈空區 Cutout（板內挖空）','IPEX Cable':'IPEX Cable（同軸跳線，可設長度與 Loss）','B2B Connector':'B2B 母座 Receptacle（主板）','B2B Plug':'B2B 公座 Plug（副板）','Camera Module':'相機鏡頭模組 Camera (前鏡頭 / 後鏡頭自動撈空 / M12)',Microphone:'麥克風 Mic (MEMS / ECM)',Receiver:'聽筒 Receiver (Earpiece)',Speaker:'喇叭 Speaker','Spring Contact':'彈片 (接地 / 天線饋點)','Pogo Pin':'Pogo Pin (彈簧針 / 對接靶點)','FPC Connector':'FPC 連接器 (ZIF / LIF)','Tact Switch':'按鈕 (輕觸開關 / 側按 / 側插直角)','Battery Connector':'電池接頭 (線對板 / 鈕扣電池座 / 彈片 / 手機電池)','SMA Edge Mount':'側插 SMA 接頭 (Edge-mount)',IPEX:'IPEX 接頭 (MHF / U.FL)'};
  P.librarySearch={'RJ45 Jack':'RJ45 網路 乙太網路 ethernet magjack 機構 接口','USB Receptacle':'USB Type-C TypeC Type-A Micro-B 接口 機構','HDMI Receptacle':'HDMI mini micro 接口 機構 影像','SIM Card Slot':'SIM 卡槽 nano micro 機構','SD Card Slot':'SD microSD TF 卡槽 機構','Shield Can':'Shielding shield can 屏蔽 屏蔽罩 遮蔽 EMI RF 機構','IPEX Cable':'ipex cable 同軸 線材 跳線 coax jumper u.fl mhf 0.81 1.13 1.37 rf cable','B2B Connector':'B2B BTB board to board 板對板 連接器 堆疊 主板 母座 receptacle socket stacking mezzanine 合高','B2B Plug':'B2B BTB board to board 板對板 連接器 堆疊 副板 公座 plug header stacking mezzanine 合高','Camera Module':'相機 鏡頭 模組 camera lens module 前鏡頭 後鏡頭 主鏡頭 OIS M12 CCM sensor 撈空',Microphone:'麥克風 mic microphone MEMS ECM 駐極體 收音 聲學 acoustic audio',Receiver:'聽筒 受話器 receiver earpiece 聲學 acoustic audio',Speaker:'喇叭 揚聲器 speaker loudspeaker 音腔 speaker box 聲學 acoustic audio',Cutout:'撈空區 撈空 挖空 開孔 開槽 cutout slot milling 機構','Spring Contact':'彈片 接地 天線 饋點 spring contact finger gasket 機構','Pogo Pin':'pogo pin 彈簧針 頂針 探針 靶點 target pad 對接 機構','FPC Connector':'FPC FFC 排線 連接器 ZIF LIF flex connector 機構','Tact Switch':'按鈕 按鍵 開關 tact switch button 側按 側插 側鍵 直角 right angle side push side key 機構','Battery Connector':'電池 接頭 JST PH ZH SH 鈕扣 CR2032 CR1220 battery holder 彈片 手機電池 手機 BTB 刀片 blade phone battery connector 機構','Power Jack':'電源 接口 DC jack barrel 圓孔 插座 端子台 terminal block power input 機構','RF Transceiver':'TRX Tx Rx','Screw Hole':'螺絲鎖孔 螺絲 鎖孔 mounting hole 機構','SMA Edge Mount':'側插 SMA 接頭 end launch edge mount RF connector 射頻','IPEX':'IPEX I-PEX MHF U.FL UFL 接頭 RF connector 射頻'};
  P.screwSizes={M2:{holeDiameter:2.2,padDiameter:4.5,icThickness:2},'M2.5':{holeDiameter:2.7,padDiameter:5.2,icThickness:2.5},M3:{holeDiameter:3.2,padDiameter:6,icThickness:3},M4:{holeDiameter:4.3,padDiameter:8,icThickness:4}};
  P.screwHoleDefaults=(size='M3')=>{const s=P.screwSizes[size]||P.screwSizes.M3;return {name:'螺絲鎖孔',shape:'circle',width:160,height:120,minWidth:120,minHeight:100,icPackage:'Hole',screwSize:size,holeDiameter:s.holeDiameter,padDiameter:s.padDiameter,plated:true,icWidth:s.padDiameter,icHeight:s.padDiameter,icThickness:s.icThickness,keepOutOpposite:true};};
  P.validScrewHole=c=>c.icPackage==='Hole'&&[...Object.keys(P.screwSizes),'Custom'].includes(c.screwSize)&&typeof c.plated==='boolean'&&c.keepOutOpposite===true
    &&Number.isFinite(c.holeDiameter)&&c.holeDiameter>0&&c.holeDiameter<=100&&Number.isFinite(c.padDiameter)&&c.padDiameter>c.holeDiameter&&c.padDiameter<=200
    &&Math.abs(c.icWidth-c.padDiameter)<1e-9&&Math.abs(c.icHeight-c.padDiameter)<1e-9;
  P.packageLabel=c=>P.isScrewHole(c)?`${c.screwSize==='Custom'?'自訂':c.screwSize} ${c.plated?'PTH':'NPTH'} Ø${c.holeDiameter}`:c.icPackage==='Custom'?(c.packageSpec||'自訂'):c.icPackage+(['SOT','TQFP'].includes(c.icPackage)?' '+c.icPinCount+' PIN':'');
  P.packageChoices=c=>P.isScrewHole(c)?['Hole']:P.ioVariants[c?.type]||P.isShield?.(c)?['Custom']:P.isPassive(c)?[...Object.keys(P.imperialPackages).sort(),'TQFP','Custom']:c.category==='Connector'?['Custom','QFN','BGA','SOT','TQFP']:['QFN','BGA','SOT','TQFP','Custom'];
  P.validPackage=c=>(c.icPackage!=='Hole'||P.isScrewHole(c))&&['QFN','BGA','SOT','TQFP','Custom','Hole',...Object.keys(P.imperialPackages)].includes(c.icPackage)&&typeof (c.packageSpec??'')==='string'&&(c.packageSpec??'').length<=120;
})();
