(function () {
  'use strict';
  const groups = {
    Processor: ['CPU', 'SoC', 'MCU', 'FPGA'], Memory: ['DDR', 'eMMC', 'Flash', 'EEPROM'],
    Communication: ['Ethernet PHY', 'PCIe Switch', 'USB Hub', 'SerDes', 'MIPI Interface'],
    RF: ['SDR', 'RF Transceiver', 'PA', 'LNA', 'RF Switch', 'Balun', 'Filter', 'Duplexer', 'Antenna'],
    Clock: ['XO', 'TCXO', 'OCXO', 'PLL', 'Clock Generator'],
    Power: ['PMIC', 'Buck Converter', 'Boost Converter', 'LDO'],
    Passive: ['R', 'L', 'C'],
    Connector: ['Connector', 'USB Connector', 'Ethernet Connector', 'RF Connector', 'SMA Edge Mount', 'IPEX'],
    GNSS: ['GNSS Receiver', 'GNSS Antenna'], Sensor: ['IMU', 'Temperature Sensor', 'Generic Sensor'],
    Mechanical: ['Screw Hole', 'RJ45 Jack', 'USB Receptacle', 'HDMI Receptacle', 'SIM Card Slot', 'SD Card Slot', 'Power Jack', 'Shield Can'],
    Other: ['Generic IC', 'Generic Block']
  };
  const colors = { Processor:'#7ea9f5',Memory:'#b09aea',Communication:'#75c2d6',RF:'#69d5ba',Clock:'#e6c57d',Power:'#e99a76',Interface:'#9baac5',Connector:'#9baac5',Passive:'#dbc384',GNSS:'#a2ca7c',Sensor:'#d493bf',Mechanical:'#b8c4d2',Other:'#99aabb' };
  const icons = { Processor:'▣',Memory:'▤',Communication:'⇄',RF:'⌁',Clock:'◷',Power:'ϟ',Interface:'⇥',Connector:'⇥',Passive:'Ω',GNSS:'◎',Sensor:'◇',Mechanical:'⊚',Other:'□' };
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
    'SD Card Slot':[['micro','microSD 卡座（Push-Push）',14.5,15.2,1.85,false],['sd','SD 標準卡座（Push-Push）',28.5,29,3.1,false]]};
  // RF shield can: covers other parts. Wall 0.2 mm, lid 0.15 mm; parts inside need ≥ 0.3 mm from the wall
  // and ≥ 0.2 mm below the lid.
  P.isShield=c=>c?.type==='Shield Can';
  P.shieldSizes=[['s','小型 10 × 10 × 1.5 mm',10,10,1.5],['m','中型 20 × 20 × 2.5 mm',20,20,2.5],['l','大型 30 × 30 × 3 mm',30,30,3]];
  P.shieldRules={wall:.2,lid:.15,sideClearance:.3,lidClearance:.2};
  P.validShield=c=>['one','two'].includes(c.shieldStyle)&&typeof c.shieldSeeThrough==='boolean';
  P.ioVariant=c=>(P.ioVariants[c?.type]||[]).find(v=>v[0]===c.connectorVariant)||(P.ioVariants[c?.type]||[])[0]||null;
  P.ioVariantDefaults=(type,key)=>{const v=(P.ioVariants[type]||[]).find(x=>x[0]===key)||(P.ioVariants[type]||[])[0];return v?{connectorVariant:v[0],icPackage:'Custom',packageSpec:v[1],icWidth:v[2],icHeight:v[3],icThickness:v[4],keepOutOpposite:v[5]}:{};};
  P.isEdgeMount=c=>c?.type==='SMA Edge Mount'||['RJ45 Jack','USB Receptacle','HDMI Receptacle','Power Jack'].includes(c?.type);
  P.typeDefaults={'RJ45 Jack':{name:'RJ45 網路接口',...P.ioVariantDefaults('RJ45 Jack')},'USB Receptacle':{name:'USB 接口',...P.ioVariantDefaults('USB Receptacle')},'HDMI Receptacle':{name:'HDMI 接口',...P.ioVariantDefaults('HDMI Receptacle')},'SIM Card Slot':{name:'SIM 卡槽',...P.ioVariantDefaults('SIM Card Slot')},'SD Card Slot':{name:'SD 卡槽',...P.ioVariantDefaults('SD Card Slot')},'Power Jack':{name:'電源接口',...P.ioVariantDefaults('Power Jack')},'Shield Can':{name:'屏蔽罩',icPackage:'Custom',packageSpec:'RF 屏蔽罩（一件式）',icWidth:20,icHeight:20,icThickness:2.5,shieldStyle:'one',shieldSeeThrough:false},'SMA Edge Mount':{name:'SMA 側插接頭',icPackage:'Custom',packageSpec:'側插 SMA（End-launch / Edge-mount）',icWidth:6.35,icHeight:4.5,icThickness:2.4,keepOutOpposite:true},
    IPEX:{name:'IPEX 接頭',icPackage:'Custom',packageSpec:'IPEX MHF I（U.FL 相容）',icWidth:3,icHeight:2.6,icThickness:1.25}};
  P.libraryLabels={'Screw Hole':'螺絲鎖孔 (Screw Hole)','RJ45 Jack':'RJ45 網路接口','USB Receptacle':'USB 接口 (Type-C / A / Micro-B)','HDMI Receptacle':'HDMI 接口 (標準 / Mini / Micro)','SIM Card Slot':'SIM 卡槽 (Nano / Micro)','SD Card Slot':'SD 卡槽 (microSD / SD)','Power Jack':'電源接口 (DC 插座 / 端子台)','Shield Can':'屏蔽罩 Shielding (RF Shield Can)','SMA Edge Mount':'側插 SMA 接頭 (Edge-mount)',IPEX:'IPEX 接頭 (MHF / U.FL)'};
  P.librarySearch={'RJ45 Jack':'RJ45 網路 乙太網路 ethernet magjack 機構 接口','USB Receptacle':'USB Type-C TypeC Type-A Micro-B 接口 機構','HDMI Receptacle':'HDMI mini micro 接口 機構 影像','SIM Card Slot':'SIM 卡槽 nano micro 機構','SD Card Slot':'SD microSD TF 卡槽 機構','Shield Can':'Shielding shield can 屏蔽 屏蔽罩 遮蔽 EMI RF 機構','Power Jack':'電源 接口 DC jack barrel 圓孔 插座 端子台 terminal block power input 機構','RF Transceiver':'TRX Tx Rx','Screw Hole':'螺絲鎖孔 螺絲 鎖孔 mounting hole 機構','SMA Edge Mount':'側插 SMA 接頭 end launch edge mount RF connector 射頻','IPEX':'IPEX I-PEX MHF U.FL UFL 接頭 RF connector 射頻'};
  P.screwSizes={M2:{holeDiameter:2.2,padDiameter:4.5,icThickness:2},'M2.5':{holeDiameter:2.7,padDiameter:5.2,icThickness:2.5},M3:{holeDiameter:3.2,padDiameter:6,icThickness:3},M4:{holeDiameter:4.3,padDiameter:8,icThickness:4}};
  P.screwHoleDefaults=(size='M3')=>{const s=P.screwSizes[size]||P.screwSizes.M3;return {name:'螺絲鎖孔',shape:'circle',width:160,height:120,minWidth:120,minHeight:100,icPackage:'Hole',screwSize:size,holeDiameter:s.holeDiameter,padDiameter:s.padDiameter,plated:true,icWidth:s.padDiameter,icHeight:s.padDiameter,icThickness:s.icThickness,keepOutOpposite:true};};
  P.validScrewHole=c=>c.icPackage==='Hole'&&[...Object.keys(P.screwSizes),'Custom'].includes(c.screwSize)&&typeof c.plated==='boolean'&&c.keepOutOpposite===true
    &&Number.isFinite(c.holeDiameter)&&c.holeDiameter>0&&c.holeDiameter<=100&&Number.isFinite(c.padDiameter)&&c.padDiameter>c.holeDiameter&&c.padDiameter<=200
    &&Math.abs(c.icWidth-c.padDiameter)<1e-9&&Math.abs(c.icHeight-c.padDiameter)<1e-9;
  P.packageLabel=c=>P.isScrewHole(c)?`${c.screwSize==='Custom'?'自訂':c.screwSize} ${c.plated?'PTH':'NPTH'} Ø${c.holeDiameter}`:c.icPackage==='Custom'?(c.packageSpec||'自訂'):c.icPackage+(['SOT','TQFP'].includes(c.icPackage)?' '+c.icPinCount+' PIN':'');
  P.packageChoices=c=>P.isScrewHole(c)?['Hole']:P.ioVariants[c?.type]||P.isShield?.(c)?['Custom']:P.isPassive(c)?[...Object.keys(P.imperialPackages).sort(),'TQFP','Custom']:c.category==='Connector'?['Custom','QFN','BGA','SOT','TQFP']:['QFN','BGA','SOT','TQFP','Custom'];
  P.validPackage=c=>(c.icPackage!=='Hole'||P.isScrewHole(c))&&['QFN','BGA','SOT','TQFP','Custom','Hole',...Object.keys(P.imperialPackages)].includes(c.icPackage)&&typeof (c.packageSpec??'')==='string'&&(c.packageSpec??'').length<=120;
})();
