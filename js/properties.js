(function(P){
  'use strict';
  const panel=document.getElementById('properties-content');
  const text=(tag,className,value)=>{const node=document.createElement(tag);node.className=className;node.textContent=value;return node;};
  function field(parent,label,value,onChange,options={}){
    const wrapper=text('label','field',label);
    const input=document.createElement(options.choices?'select':options.multiline?'textarea':'input');
    if(options.choices)for(const choice of options.choices){const [v,label]=Array.isArray(choice)?choice:[choice,choice];const option=document.createElement('option');option.value=v;option.textContent=label;input.append(option);}
    else if(!options.multiline)input.type=options.color?'color':options.number?'number':'text';
    input.value=value??'';if(options.name)input.name=options.name;
    if(options.number){input.min=options.min??0;if(options.max!==undefined)input.max=options.max;input.step=options.step??1;}else input.maxLength=options.multiline?2000:120;
    if(options.readonly)input.readOnly=true;
    if(options.placeholder)input.placeholder=options.placeholder;
    input.addEventListener(options.commit?'change':'input',()=>{
      let value=input.value;
      if(options.required&&!value.trim()){input.setCustomValidity('A value is required.');return;}
      if(options.number){if(value===''&&options.nullable)value=null;else {value=Number(value);if(input.value===''||!Number.isFinite(value)||value<Number(input.min)||(input.max&&value>Number(input.max))||(options.step===undefined&&!Number.isInteger(value))){input.setCustomValidity(`Enter a whole number from ${input.min}${input.max?' to '+input.max:''}.`);return;}}}
      input.setCustomValidity('');onChange?.(value,input);
    });
    wrapper.append(input);parent.append(wrapper);return input;
  }
  function heading(name,caption,icon='⌁'){
    const header=text('div','inspector-header','');header.append(text('span','chip-icon',icon),text('h2','',name),text('p','',caption));panel.append(header);return header;
  }
  function endpointName(end){const c=P.component(end.componentId),port=P.port(end.portId);return `${c?.name||'Missing component'} / ${port?port.name+(end.polarity||''):end.anchor+' (general)'}`;}
  function freeLine(line){
    const header=heading(line.label||'Free line','Independent drawing object','↗');
    field(panel,'Label',line.label,value=>{P.updateLine(line.id,{label:value});header.querySelector('h2').textContent=value||'Free line';});
    field(panel,'Arrow Direction',line.arrows,value=>P.updateLine(line.id,{arrows:value}),{choices:[['none','— 無箭頭'],['end','→ 指向終點'],['start','← 指向起點'],['both','↔ 雙向箭頭']]});
    panel.append(text('p','inspector-note','拖曳線段可整體移動；拖曳兩端圓點可調整長度與角度。此線為獨立繪圖物件，不會吸附或跟隨 Block。'));
    for(const [key,label] of [['x1','Start X'],['y1','Start Y'],['x2','End X'],['y2','End Y']]){
      const input=field(panel,label,line[key],value=>P.updateLine(line.id,{[key]:value}),{name:key,number:true,min:-1000000});
      input.addEventListener('blur',()=>{input.value=line[key];input.setCustomValidity('');});
    }
    const remove=text('button','danger-button','Delete line');remove.addEventListener('click',()=>P.removeLine(line.id));panel.append(remove);
  }
  function textBox(box){
    const header=heading(box.text.split('\n')[0]||'文字框','Text box / annotation','T');
    field(panel,'Text',box.text,value=>{P.updateTextBox(box.id,{text:value});header.querySelector('h2').textContent=value.split('\n')[0]||'文字框';},{multiline:true});
    field(panel,'Font',box.fontFamily,value=>P.updateTextBox(box.id,{fontFamily:value}),{choices:P.fonts});
    field(panel,'Font Size',box.fontSize,value=>P.updateTextBox(box.id,{fontSize:value}),{number:true,min:8,max:96});
    for(const [key,label] of [['textColor','Text Color'],['backgroundColor','Background Color'],['borderColor','Border Color']])field(panel,label,box[key],value=>P.updateTextBox(box.id,{[key]:value}),{color:true});
    const dimensions=text('div','field-row','');
    field(dimensions,'Width',box.width,value=>P.updateTextBox(box.id,{width:value}),{number:true,min:80});field(dimensions,'Height',box.height,value=>P.updateTextBox(box.id,{height:value}),{number:true,min:40});panel.append(dimensions);
    panel.append(text('p','inspector-note','拖曳文字框移動；拖曳八個控制點縮放。文字會依寬度自動換行，超出高度的內容仍保留於 State。'));
    const remove=text('button','danger-button','Delete text box');remove.addEventListener('click',()=>P.removeTextBox(box.id));panel.append(remove,text('div','uuid','TEXT UUID / '+box.id));
  }
  function connection(edge){
    const header=heading(edge.label||edge.interfaceType,'Logical connection / directed edge');
    field(panel,'Interface Type',edge.interfaceType,value=>P.updateConnection(edge.id,{interfaceType:value}),{choices:P.interfaces});
    field(panel,'Label',edge.label,value=>{P.updateConnection(edge.id,{label:value});header.querySelector('h2').textContent=value||edge.interfaceType;});
    field(panel,'Loss (dB)',edge.loss,value=>P.updateConnection(edge.id,{loss:value}),{name:'loss',number:true,min:0,max:100,step:.1,commit:true});
    if(edge.interfaceType==='RF'){
      field(panel,'RF 路徑方向',edge.rfMode,value=>P.updateConnection(edge.id,{rfMode:value}),{choices:[['auto','依箭頭方向'],['tx','Tx（依箭頭）'],['rx','Rx（依箭頭）'],['both','Tx / Rx 雙向']],commit:true});
      for(const [key,label] of [['txChannel','Tx 通道'],['rxChannel','Rx 通道']])field(panel,label,edge[key],value=>P.updateConnection(edge.id,{[key]:value}),{name:key,number:true,min:1,max:4,commit:true});
      panel.append(text('p','inspector-note','通道編號用於直接連接 TRX 的 RF 線。Tx 箭頭由 TRX 向天線；Rx 由天線向 TRX。共用 RF 路徑可選雙向，視為切換使用。'));
    }
    field(panel,'Description',edge.description,value=>P.updateConnection(edge.id,{description:value}),{multiline:true});
    field(panel,'Source',endpointName(edge.source),null,{readonly:true});
    field(panel,'Destination',endpointName(edge.target),null,{readonly:true});
    field(panel,'Line Style',edge.routingStyle,value=>P.updateConnection(edge.id,{routingStyle:value}),{choices:[['orthogonal','Orthogonal (default)'],['straight','Straight']]});
    const parallel=text('button','wide-button','＋ Add parallel connection');
    parallel.addEventListener('click',()=>{
      const count=P.geometry.parallelEdges(edge).length;
      const added=P.addConnection(edge.source,edge.target,{...edge,interfaceType:edge.interfaceType,label:`${edge.interfaceType} ${count+1}`,routingStyle:edge.routingStyle});
      if(added)P.select(added.id,'connection');
    });
    panel.append(parallel);
    panel.append(text('p','inspector-note','Endpoints follow component position, size and rotation. General points fan out; engineering links stay attached to their port.'));
    const remove=text('button','danger-button','Delete connection');remove.addEventListener('click',()=>P.removeConnection(edge.id));panel.append(remove,text('div','uuid','CONNECTION UUID / '+edge.id));
  }
  function ports(c){
    const section=text('section','ports-editor','');section.append(text('h3','section-title','ENGINEERING PORTS'));
    section.append(text('p','inspector-note','○ General points: unlimited · □ Engineering ports: configurable. Drag a point, or click source then target.'));
    P.componentPorts(c.id).forEach(port=>{
      const card=text('div','port-card','');card.dataset.portId=port.id;const usage=P.portUsage(port.id);
      card.append(text('div','port-usage'+(port.maxConnections!==null&&usage>port.maxConnections*(port.signalMode==='differential'?2:1)?' invalid':''),`${usage} / ${port.maxConnections===null?'∞':port.maxConnections*(port.signalMode==='differential'?2:1)} connections${port.signalMode==='differential'?'（＋／− 各自計數）':''}`));
      const update=key=>(value,input)=>{const ok=P.updatePort(port.id,{[key]:value});if(!ok&&input){input.value=port[key]??'';input.setCustomValidity('無法變更；切換單端前請先移除 − 端點連線。');input.reportValidity();}else if(ok&&key==='signalMode')render();};
      field(card,'Port Name',port.name,update('name'),{commit:true,required:true,readonly:!!port.rfKey});
      if(!port.rfKey)field(card,'Port Type',port.type,update('type'),{choices:P.interfaces,commit:true});
      if(P.isTrx(c)&&port.rfKey)field(card,'RF 走線模式',port.signalMode||'single',update('signalMode'),{name:'signalMode',choices:[['single','單端 Single-ended'],['differential','差分 Differential (+/−)']],commit:true});
      if(c.type==='Balun')card.append(text('p','inspector-note',port.signalMode==='differential'?'差分平衡端 (+/−)':'單端非平衡端'));
      if(c.type==='RF Switch'&&port.rfKey){
        for(const [key,label,min] of [['loss','Port Loss (dB)',0],['maxLevel','Port Max Level (dBm)',-100]])field(card,label,port[key],update(key),{name:key,number:true,min,max:100,step:.1,nullable:true,commit:true,placeholder:'尚未設定'});
      }
      const row=text('div','field-row','');
      if(!port.rfKey)field(row,'Side',port.side,update('side'),{choices:P.sides,commit:true});else row.append(text('p','inspector-note',`${port.name} · ${port.side==='right'?'右側':'左側'}`));
      if(!port.rfKey)field(row,'Direction',port.direction,update('direction'),{choices:['input','output','bidirectional'],commit:true});card.append(row);
      field(card,'Max Connections',port.maxConnections,update('maxConnections'),{number:true,min:1,nullable:true,placeholder:'Unlimited (blank)',commit:true});
      const remove=text('button','danger-button','Remove port'+(usage?` + ${usage} links`:''));remove.addEventListener('click',()=>P.removePort(port.id));if(!port.rfKey)card.append(remove);section.append(card);
    });
    const add=text('button','wide-button','＋ Add engineering port');add.addEventListener('click',()=>P.addPort(c.id,{name:'Port '+(P.componentPorts(c.id).length+1)}));section.append(add);panel.append(section);
  }
  function component(c){
    const header=heading(c.name,'Component / '+c.type,P.icons[c.category]||'□');
    const rfFields=P.rfFields(c);
    if(rfFields.length){
      panel.append(text('h3','section-title','RF / LINK BUDGET'));
      for(const [key,label,min,max,step] of rfFields){
        field(panel,label,c[key],(value,input)=>{const ok=P.update(c.id,{[key]:value},'rf-update');if(!ok){input.value=c[key]??'';input.setCustomValidity('此數量或參數無效；減少 port 前請先移除相關連線。');input.reportValidity();}else if(step===1||c.type==='PA'||c.type==='IPEX Cable')render();},{name:key,number:true,min,max,step:step===1?undefined:step,nullable:step!==1,commit:true,placeholder:step===1?'':'尚未設定'});
      }
      if(['SMA Edge Mount','IPEX'].includes(c.type))panel.append(text('p','inspector-note','RF 接頭以被動元件模型計入 Link Budget：Loss 為接頭在工作頻率的插入損耗（請依料號 datasheet；配接線材損耗請填在連線 Loss），Max Input Level 為功率耐受上限。未填值時路徑會標示「未完成」，不會以假定值代入。'+(c.type==='SMA Edge Mount'?' 側插 SMA 須貼齊板邊，Placement 中可使用「貼齊最近板邊」。':'')));
      if(c.type==='IPEX Cable'){const loss=P.cableLoss(c),box=text('div','pa-readout','');box.id='cable-readout';
        box.append(text('p','inspector-note',loss===null?'填入線長與線材 Loss (dB/m) 後，會自動算出總插入損耗並計入 Link Budget；未填時路徑標示「未完成」，不會代入假定值。':`總插入損耗 ${loss.toFixed(2)} dB ＝ 線長 ${c.cableLengthMm} mm × ${c.cableLossDbPerM} dB/m（${(c.cableLengthMm/1000*c.cableLossDbPerM).toFixed(2)} dB）${Number.isFinite(c.cableConnectorLoss)?` ＋ 兩端接頭 2 × ${c.cableConnectorLoss} dB`:''}`));
        panel.append(box,text('p','inspector-note','線材 Loss 請依線徑（如 0.81／1.13／1.37 mm）與工作頻率查 datasheet 的衰減值。線材在 Link Budget 是被動元件，接在架構圖的 RF 路徑上即可（例如 PA → IPEX Cable → Antenna）；線材不在電路板上，所以不會出現在 Placement 擺放清單。Max Input Level 選填。'));}
      if(c.type==='PA'){
        const m=P.paModel?.(c),box=text('div','pa-readout','');box.id='pa-readout';
        if(!m)box.append(text('p','inspector-note','填入 Vcc 與靜態電流 Iq（AB 類可再填工作電流 Icc），即可依 Link Budget 的輸出功率估算 DC 功耗、效率與廢熱；未填時使用下方手動功耗。'));
        else{const f=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—',pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+' %':'—';
          for(const [label,value] of [['DC 功耗 P_DC',`${f(m.pdcW,3)} W（${f(m.vcc)} V × ${f(m.currentmA,1)} mA${m.usingIcc?' Icc':' Iq'}）`],['RF 輸出 P_out',m.poutDbm===null?'—（Link Budget 未完成）':`${f(m.poutDbm)} dBm = ${f(m.poutW*1000,1)} mW`],['RF 輸入 P_in',m.pinDbm===null?'—':`${f(m.pinDbm)} dBm（Gain ${f(m.gainDb,1)} dB）`],['PAE',pct(m.pae)],['汲極效率 η',pct(m.drainEff)],['廢熱',`${f(m.heatW,3)} W`]]){const row=text('div','pa-row','');row.append(text('span','',label),text('strong','',value));box.append(row);}
          for(const w of m.warnings)box.append(text('p','pa-warning','⚠ '+w));}
        panel.append(box);
      }
      if(P.isTrx(c))panel.append(text('p','inspector-note','Tx／Rx 各最多 4 路，共用本元件 RF 參數；路數會自動更新 TXn／RXn RF ports。請從具名 RF port 接線。'));
    }
    if(P.isTrx(c)||c.type==='RF Switch'||c.type==='Balun'){panel.append(text('p','inspector-note',c.type==='Balun'?'左側 BAL 為差分平衡端，右側 UNBAL 為單端；請填入 Balun 的 Loss／Max Input Level。':c.type==='RF Switch'?'左側 RF1～RFN 為分支，右側固定一個 RFC 共用端。每條切換路徑為 RFN ↔ RFC；兩端分別填入 Loss／Max Level，損耗相加。':'RF port 由 Tx／Rx 路數管理；請從對應 TXn／RXn 接線，通道會自動辨識。'));ports(c);}
    if(!P.isScrewHole(c)&&!P.offBoard(c)){
      panel.append(text('h3','section-title','功耗 / POWER'));
      const pw=text('div','field-row','');
      const paModel=c.type==='PA'?P.paModel?.(c):null;
      for(const [key,label] of [['powerW','典型功耗 (W)'],['powerMaxW','峰值功耗 (W)']])if(!paModel)field(pw,label,c[key],(value,input)=>{if(!P.update(c.id,{[key]:value},'power-update')){input.value=c[key]??'';input.setCustomValidity('功耗須為 0–1000 W，且峰值不可小於典型值。');input.reportValidity();}else input.setCustomValidity('');},{name:key,number:true,min:0,max:1000,step:.001,nullable:true,commit:true,placeholder:'尚未設定'});
      if(paModel){panel.append(text('p','inspector-note',`由 PA 模型自動計算：DC 功耗 ${paModel.pdcW.toFixed(3)} W（PRD 電源預算）、廢熱 ${paModel.heatW.toFixed(3)} W（發熱評估）。清除 Vcc 或電流即可改回手動功耗。`));}else
      panel.append(pw,text('p','inspector-note',P.powerOptional(c)?'被動／機構／連接器類元件通常可留空（視為 0 W）。':'典型功耗用於 PRD 功耗估算與 3D 發熱評估；峰值可選填，用於最壞情況電源預算。'+(c.power&&c.powerW===null?` 原 Power 文字：「${c.power}」`:'')));
    }
    if(P.isShield(c)){
      panel.append(text('h3','section-title','屏蔽罩 / SHIELDING'));
      field(panel,'型式',c.shieldStyle,value=>{P.update(c.id,{shieldStyle:value,packageSpec:value==='two'?'RF 屏蔽罩（兩件式：框架＋上蓋）':'RF 屏蔽罩（一件式）'},'ic-size');render();},{name:'shieldStyle',commit:true,choices:[['one','一件式（衝壓屏蔽罩）'],['two','兩件式（框架 Frame ＋ 可拆上蓋 Lid）']]});
      const preset=P.shieldSizes.find(([,,w,l,h])=>w===c.icWidth&&l===c.icHeight&&h===c.icThickness)?.[0]??'custom';
      field(panel,'尺寸',preset,value=>{const s=P.shieldSizes.find(x=>x[0]===value);if(s&&!P.update(c.id,{icWidth:s[2],icHeight:s[3],icThickness:s[4]},'ic-size'))P.warn('此尺寸無法放在目前位置（超出板邊或違反 Keep Out），請先調整擺放位置。');render();},{name:'shieldSize',commit:true,choices:[...P.shieldSizes.map(([k,label])=>[k,label]),...(preset==='custom'?[['custom',`自訂 ${c.icWidth} × ${c.icHeight} × ${c.icThickness} mm`]]:[])]});
      const see=document.createElement('label');see.className='field';const box=document.createElement('input');box.type='checkbox';box.name='shieldSeeThrough';box.checked=c.shieldSeeThrough;box.style.width='auto';box.onchange=()=>{P.update(c.id,{shieldSeeThrough:box.checked},'ic-size');};see.append(box,document.createTextNode(' 透視上蓋（2D／3D 半透明顯示內部元件）'));panel.append(see);
      const r=P.shieldRules,chk=P.shieldCheck().shields.find(e=>e.shieldId===c.id);
      panel.append(text('p','inspector-note',`內部淨高 ${Math.max(0,c.icThickness-r.lid-r.lidClearance).toFixed(2)} mm（外高 − 上蓋 ${r.lid} − 間隙 ${r.lidClearance} mm）；元件須距牆 ≥ ${r.sideClearance} mm（牆厚 ${r.wall} mm）。完全位於罩內的元件不算重疊；跨越牆面或過高的元件會在 Placement 與 PRD 提示。可在下方「IC 長／寬／高」自訂尺寸。${chk?` 目前罩內 ${chk.enclosed.length} 顆元件${chk.enclosed.length?`：${chk.enclosed.join('、')}`:''}。`:''}`));
    }
    if(P.ioVariants[c.type]){
      panel.append(text('h3','section-title',c.category==='Audio'?'聲學元件規格 / ACOUSTIC':'機構件規格 / I/O'));
      field(panel,P.isB2B(c)?'B2B 系列':'接口規格',P.ioVariant(c)[0],value=>{const d=P.ioVariantDefaults(c.type,value);if(!P.update(c.id,{connectorVariant:d.connectorVariant,packageSpec:d.packageSpec,icWidth:d.icWidth,icHeight:d.icHeight,icThickness:d.icThickness,keepOutOpposite:d.keepOutOpposite,...('cameraCutout' in d?{cameraCutout:d.cameraCutout}:{}),...('b2bMatedHeight' in d?{b2bMatedHeight:d.b2bMatedHeight,b2bPins:d.b2bPins}:{})},'ic-size'))P.warn('此規格的尺寸無法放在目前位置（超出板邊或違反 Keep Out），請先調整擺放位置。');render();},{name:'connectorVariant',commit:true,choices:P.ioVariants[c.type].map(([k,label,w,l,h,,pins,pitch,mated])=>[k,P.isB2B(c)?`${pitch} mm pitch · 合高 ${mated} mm（預設 ${pins}P，母座高 ${h} mm）`:`${label}（${w} × ${l} × ${h} mm）`])});
      if(P.isB2B(c)){
        panel.append(text('h3','section-title',P.isB2BPlug(c)?'B2B 公座 / PLUG':'B2B 母座 / RECEPTACLE'));
        if(P.isB2BPlug(c)){const recs=P.state.components.filter(P.isB2BReceptacle);field(panel,'對插母座',c.b2bMateId??'',value=>{P.update(c.id,{b2bMateId:value||null},'ic-size');render();},{name:'b2bMateId',commit:true,choices:[['','自動（第一個未配對的母座）'],...recs.map(r=>[r.id,r.name])]});}
        {const pair=P.b2bPairs().find(x=>x.rc?.id===c.id||x.pc?.id===c.id),chk=pair?P.b2bPairCheck(pair):null,box=text('div','pa-readout','');box.id='b2b-check';
          const other=pair?(P.isB2BPlug(c)?pair.rc:pair.pc):null;box.append(text('p','inspector-note',`配對：${other?other.name+(pair.auto?'（自動配對）':''):'尚無'}${chk?` · ${chk.ok?'✓ 對插檢查通過（位置對齊、P1 對上、Pin 數／系列／合高一致）':'✗ '+chk.issues.join('；')}`:''}`));if(P.isB2BReceptacle(c)&&!other){const add=text('button','field-button','＋ 新增對插公座（同系列／Pin 數／合高／P1）');add.type='button';add.id='add-b2b-plug';add.onclick=()=>{const pc=P.addB2BPlugFor(c);if(pc)P.warn?.(`已新增「${pc.name}」${P.state.placements.some(p=>p.componentId===pc.id)?'並放到副板母座正下方':'；新增副板並擺放母座後，再把公座放到副板'}。`);render();};box.append(add);}
          panel.append(box);}
        const fail=(input,msg)=>{input.setCustomValidity(msg);input.reportValidity();},row=text('div','field-row','');
        const pins=field(row,'Pin 數（雙排，偶數）',c.b2bPins,(value,input)=>{if(!Number.isInteger(value)||value<4||value>400||value%2){fail(input,'Pin 數須為 4–400 的偶數。');return;}if(!P.update(c.id,P.b2bChanges(c,{pins:value}),'ic-size')){fail(input,'此 Pin 數的長度放不下目前位置（超出板邊、碰到其他元件或副板端放不下），請先移動 B2B。');return;}input.setCustomValidity('');render();},{name:'b2bPins',number:true,min:4,max:400,step:2,commit:true});
        const mated=field(row,'合高 (mm)',c.b2bMatedHeight,(value,input)=>{if(!Number.isFinite(value)||value<=c.icThickness||value>50){fail(input,`合高須大於主板端高度 ${c.icThickness} mm，且 ≤ 50 mm。`);return;}if(!P.update(c.id,P.b2bChanges(c,{mated:value}),'ic-size')){fail(input,'合高無效。');return;}input.setCustomValidity('');render();},{name:'b2bMatedHeight',number:true,min:.1,max:50,step:.05,commit:true});
        for(const input of [pins,mated])input.addEventListener('blur',()=>{input.value=c[input.name];input.setCustomValidity('');});
        field(row,'P1 位置（俯視 0° 時）',c.b2bPin1,value=>{P.update(c.id,{b2bPin1:value},'ic-size');render();},{name:'b2bPin1',commit:true,choices:P.b2bPin1Corners});
        panel.append(row,text('p','inspector-note',`${P.isB2BPlug(c)?'公座放在副板朝向主板的面；高度 = 合高 − 母座高度。':'母座放在主板朝向副板的面。'}長度依 Pin 數自動計算（${P.ioVariant(c)[7]} mm pitch × ${c.b2bPins/2} pin／排 + 兩端保留），目前 ${c.icWidth} × ${c.icHeight} mm。P1 以紅點與紅色焊墊標示，位置是元件 0° 時的俯視方位，旋轉後會跟著轉；母座與公座的 P1 必須在同一個位置（俯視座標相同），系統會檢查是否對上。合高決定兩板板距。`));
      }
      if(c.type==='Camera Module'){const box=text('div','field-row','');
        const chk=document.createElement('label');chk.className='field';const cb=document.createElement('input');cb.type='checkbox';cb.style.width='auto';cb.name='cameraCutout';cb.checked=!!c.cameraCutout;cb.onchange=()=>{if(!P.update(c.id,{cameraCutout:cb.checked},'ic-size')){cb.checked=!cb.checked;P.warn('無法切換：撈空區會碰到其他元件或超出板外型。');}render();};chk.append(cb,document.createTextNode(' 穿板安裝（自動產生撈空區）'));panel.append(chk);
        if(c.cameraCutout)for(const [key,label,max] of [['cameraCutoutGap','模組與孔邊間隙 (mm)',10],['cutoutClearance','孔邊元件禁佈間距 (mm)',50]]){const input=field(box,label,c[key],(value,el)=>{const ok=P.update(c.id,{[key]:value},'ic-size');el.setCustomValidity(ok?'':'數值無效，或撈空區會碰到其他元件／超出板外型。');if(!ok)el.reportValidity();},{name:key,number:true,min:0,max,step:.05,commit:true});input.addEventListener('blur',()=>{input.value=c[key];input.setCustomValidity('');});}
        panel.append(box);}
      if(P.cableEntry(c)){const cl=field(panel,'排線／線材插入空間 (mm)',c.cableClearance,(value,input)=>{const ok=P.update(c.id,{cableClearance:value},'ic-size');input.setCustomValidity(ok?'':'須為 0–100 mm，且插入側不可壓到其他元件。');if(!ok)input.reportValidity();},{name:'cableClearance',number:true,min:0,max:100,step:.5,commit:true});cl.addEventListener('blur',()=>{cl.value=c.cableClearance;cl.setCustomValidity('');});}
      panel.append(text('p','inspector-note',`切換規格會套用常見外形尺寸（規劃值，請依料號 datasheet 調整下方 IC 長／寬／高）。${P.cableEntry(c)?'插入側（旋轉 0° 朝上、90° 右、180° 下、270° 左）會保留一塊排線／線材插入空間（青色虛線），其他元件不可放入。':''}${c.type==='Camera Module'?(P.cameraThrough(c)?`後鏡頭穿板安裝：放進 Placement 後會自動在模組周圍產生撈空區（模組外框外加 ${c.cameraCutoutGap} mm 間隙），撈空區跟著模組移動；Top／Bottom 兩面都不能在孔邊 ${c.cutoutClearance} mm 內放元件。高度是整顆模組高度（從板子底面算起），所以凸出板面的高度 = 模組高 − 板厚。`:'前鏡頭／M12 模組貼板安裝，鏡頭朝上；請確認機殼開孔對齊鏡頭與視角。'):''}${c.type==='Microphone'&&c.keepOutOpposite?'下開孔麥克風的收音孔在電路板上（約 Ø0.5–1.0 mm 鑽孔），背面同位置保持淨空，並請確認機殼開孔與聲學通道對齊。':''}${c.type==='Microphone'&&!c.keepOutOpposite?'上開孔麥克風的收音孔朝上，機殼開孔需對準收音孔，並保持密封墊（gasket）的空間。':''}${c.type==='Receiver'||c.type==='Speaker'?'喇叭／聽筒的出音面朝上，需搭配機殼出音孔與前後音腔；尺寸為一般規劃值，請依料號 datasheet 調整。':''}${c.type==='Spring Contact'||c.type==='Pogo Pin'?'高度為自由高度（未壓縮）；組裝後的工作高度請依料號 datasheet 與機構間隙確認。':''}${P.isEdgeMount(c)?'此接口須貼齊板邊、開口朝外：在 Placement 以旋轉決定開口方向（0° 上、90° 右、180° 下、270° 左），選取後可按「貼齊最近板邊」。':['SIM Card Slot','SD Card Slot'].includes(c.type)?'旋轉決定插卡方向（開口朝向 0° 上、90° 右、180° 下、270° 左）。':''}`));
    }
    if(!P.isScrewHole(c)&&!P.isCutout(c)&&!P.rfConnectorKind?.(c)&&!P.ioVariants[c.type]){
      panel.append(text('h3','section-title','散熱片 / HEAT SINK'));
      const preset=P.heatsinkPresets.find(([,, th,h])=>th===c.heatsinkThetaSa&&(th===null||h===c.heatsinkHeightMm))?.[0]??(c.heatsinkThetaSa===null?'none':'custom');
      field(panel,'散熱方案',preset,value=>{const p=P.heatsinkPresets.find(x=>x[0]===value);if(p)P.update(c.id,{heatsinkThetaSa:p[2],heatsinkHeightMm:p[3]},'thermal-update');render();},{name:'heatsinkPreset',commit:true,choices:[...P.heatsinkPresets.map(([k,label,th])=>[k,th===null?label:`${label} · θsa ≈ ${th} °C/W`]),...(preset==='custom'?[['custom','自訂']]:[])]});
      if(c.heatsinkThetaSa!==null){const row=text('div','field-row','');
        for(const [key,label,min,max,step] of [['heatsinkThetaSa','散熱片熱阻 θsa (°C/W)',.05,200,.1],['heatsinkThetaCs','介面材料 θcs (°C/W)',0,50,.05],['heatsinkHeightMm','散熱片高度 (mm)',.5,100,.5]])field(key==='heatsinkHeightMm'?panel:row,label,c[key],(value,input)=>{if(value===null||!P.update(c.id,{[key]:value},'thermal-update')){input.value=c[key];input.setCustomValidity('數值超出範圍');input.reportValidity();}else{input.setCustomValidity('');render();}},{name:key,number:true,min,max,step,commit:true});
        panel.insertBefore(row,panel.lastChild);}
      panel.append(text('p','inspector-note',c.heatsinkThetaSa===null?'選擇散熱方案後，發熱評估會加入經散熱片直接散到環境的熱路徑。':`總熱阻 θcs + θsa = ${(c.heatsinkThetaSa+c.heatsinkThetaCs).toFixed(2)} °C/W。預設值為常見尺寸的參考量級，實際請依散熱片 datasheet 的 θsa（含風速條件）與導熱墊／膏的 θcs 填入。`));
    }
    if(c.type==='CPU'){
      panel.append(text('h3','section-title','CPU 規格'));
      field(panel,'CPU 核心數',c.cpuCores,value=>P.update(c.id,{cpuCores:value}),{name:'cpuCores',number:true,min:1,max:1024,nullable:true,commit:true});
      field(panel,'CPU 時脈 (MHz)',c.cpuClockMHz,value=>P.update(c.id,{cpuClockMHz:value}),{name:'cpuClockMHz',number:true,min:.000001,max:100000,step:.1,nullable:true,commit:true});
    }
    if(['ddr','emmc','flash','eeprom'].includes(c.type.toLowerCase())){
      panel.append(text('h3','section-title','記憶體 / 儲存容量'));
      field(panel,'容量',c.memoryCapacity,value=>P.update(c.id,{memoryCapacity:value}),{name:'memoryCapacity',number:true,min:.000001,max:1e9,step:.001,nullable:true,commit:true});
      field(panel,'容量單位',c.memoryUnit,value=>P.update(c.id,{memoryUnit:value}),{name:'memoryUnit',choices:['Mb','Gb','MB','GB','TB'],commit:true});
    }
    panel.append(text('h3','section-title','IC KEEP OUT'));
    for(const [key,label] of [['keepOutSame','啟用同面 Keep Out'],['keepOutOpposite','啟用背面 Keep Out']]){
      const wrapper=text('label','field',label),input=document.createElement('input');input.type='checkbox';input.name=key;input.checked=c[key];input.style.width='auto';if(key==='keepOutOpposite'&&P.isScrewHole(c)){input.disabled=true;input.title='螺絲鎖孔為貫穿孔，背面固定禁佈';}
      input.onchange=()=>{if(!P.update(c.id,{[key]:input.checked},'keepout-update')){input.checked=c[key];input.setCustomValidity('目前擺件會違反 Keep Out，請先移動附近元件。');input.reportValidity();}else input.setCustomValidity('');};wrapper.append(input);panel.append(wrapper);
    }
    field(panel,'同面額外邊距 (mm／每側)',c.keepOutMargin,(value,input)=>{if(!P.update(c.id,{keepOutMargin:value},'keepout-update')){input.value=c.keepOutMargin;input.setCustomValidity('邊距會涵蓋其他 IC，請先調整擺件。');input.reportValidity();}else input.setCustomValidity('');},{name:'keepOutMargin',number:true,min:0,max:1000,step:.1,commit:true});
    panel.append(text('p','inspector-note','同面禁佈區為 IC 外框向四邊擴張指定邊距；背面禁佈區為相同 XY 投影、與 IC 同尺寸。其他 IC 不可進入；框線可接觸。'));
    if(c.type==='SDR'){
      panel.append(text('h3','section-title','RF 參數設定位置'));
      panel.append(text('p','inspector-note','SDR 為基頻方塊。Tx／Rx 路數、DA Power、Rx LNA Gain／NF 請選擇 RF Transceiver（TRX）設定；PA、LNA、Filter、RF Switch 各有對應 RF 欄位。'));
      const addTrx=text('button','wide-button','＋ 新增 RF Transceiver（TRX）設定 RF');addTrx.onclick=()=>P.addAtCenter('RF Transceiver');panel.append(addTrx);
    }
    for(const [key,label] of [['name','Name'],['category','Category'],['vendor','Vendor'],['partNumber','Part Number']]){
      const input=field(panel,label,c[key],value=>{P.update(c.id,{[key]:value});if(key==='name')header.querySelector('h2').textContent=value;if(key==='category')header.querySelector('.chip-icon').textContent=P.icons[value];},{name:key,required:key==='name',choices:key==='category'?Object.keys(P.groups):null});
      input.addEventListener('blur',()=>{if(key==='name'&&!input.value.trim()){input.value=c.name;input.setCustomValidity('');}});
    }
    if(P.isScrewHole(c)){
      panel.append(text('h3','section-title','螺絲鎖孔規格 / 機構件'));
      const apply=(changes,input)=>{const ok=P.update(c.id,changes,'ic-size');if(!ok&&input){input.setCustomValidity('數值無效或孔位超出電路板／違反 Keep Out：焊墊直徑須大於鑽孔直徑。');input.reportValidity();}else input?.setCustomValidity('');return ok;};
      field(panel,'螺絲規格',c.screwSize,value=>{if(value!=='Custom'){const d=P.screwSizes[value];apply({screwSize:value,holeDiameter:d.holeDiameter,padDiameter:d.padDiameter,icWidth:d.padDiameter,icHeight:d.padDiameter,icThickness:d.icThickness});}else apply({screwSize:'Custom'});render();},{name:'screwSize',commit:true,choices:[...Object.keys(P.screwSizes).map(v=>[v,`${v}（孔 Ø${P.screwSizes[v].holeDiameter} · 墊 Ø${P.screwSizes[v].padDiameter} mm）`]),['Custom','自訂']]});
      field(panel,'孔型',c.plated?'PTH':'NPTH',value=>apply({plated:value==='PTH'}),{name:'plated',commit:true,choices:[['PTH','PTH 電鍍孔（可接地）'],['NPTH','NPTH 非電鍍孔']]});
      const dims=text('div','field-row','');
      const hole=field(dims,'鑽孔直徑 (mm)',c.holeDiameter,(value,input)=>{if(apply({holeDiameter:value,screwSize:'Custom'},input))render();},{name:'holeDiameter',number:true,min:.05,max:100,step:.01,commit:true});
      const pad=field(dims,'焊墊／禁佈直徑 (mm)',c.padDiameter,(value,input)=>{if(apply({padDiameter:value,icWidth:value,icHeight:value,screwSize:'Custom'},input))render();},{name:'padDiameter',number:true,min:.1,max:200,step:.01,commit:true});
      panel.append(dims);
      const head=field(panel,'螺絲頭高度 (mm)',c.icThickness,(value,input)=>apply({icThickness:value},input),{name:'icThickness',number:true,min:.1,max:1000,step:.1,commit:true});
      for(const input of [hole,pad,head])input.addEventListener('blur',()=>{input.value=c[input.name];input.setCustomValidity('');});
      panel.append(text('p','inspector-note','鑽孔直徑依 ISO 273 精密級間隙孔預設；焊墊／禁佈直徑即 Placement 的圓形佔位（同時用於螺絲頭座面）。鎖孔為貫穿孔，固定佔用背面相同位置；擺放面代表螺絲頭所在面，螺絲頭高度計入該面最高元件。'));
    }else if(P.isCutout(c)){
      panel.append(text('h3','section-title','撈空區 / CUTOUT'));
      const apply=(changes,input)=>{const ok=P.update(c.id,changes,'ic-size');if(!ok&&input){input.setCustomValidity('數值無效，或撈空區超出板外型、會碰到其他元件（含禁佈間距）。');input.reportValidity();}else input?.setCustomValidity('');return ok;};
      field(panel,'形狀',c.cutoutShape,value=>{const d=Math.min(c.icWidth,c.icHeight);if(!apply(value==='circle'?{cutoutShape:value,icWidth:d,icHeight:d}:{cutoutShape:value}))P.warn('無法切換形狀：會碰到其他元件或超出板外型。');render();},{name:'cutoutShape',commit:true,choices:P.cutoutShapes});
      const dims=text('div','field-row',''),inputs=[];
      if(c.cutoutShape==='circle')inputs.push(field(dims,'直徑 Ø (mm)',c.icWidth,(value,input)=>{if(apply({icWidth:value,icHeight:value},input))render();},{name:'icWidth',number:true,min:.3,max:1000,step:.1,commit:true}));
      else for(const [key,label] of [['icWidth','長 (mm)'],['icHeight','寬 (mm)']])inputs.push(field(dims,label,c[key],(value,input)=>{if(apply({[key]:value},input))render();},{name:key,number:true,min:.3,max:1000,step:.1,commit:true}));
      if(c.cutoutShape==='round')inputs.push(field(dims,'圓角 R (mm)',c.cutoutRadius,(value,input)=>apply({cutoutRadius:value},input),{name:'cutoutRadius',number:true,min:0,max:500,step:.1,commit:true}));
      inputs.push(field(dims,'元件禁佈間距 (mm)',c.cutoutClearance,(value,input)=>apply({cutoutClearance:value},input),{name:'cutoutClearance',number:true,min:0,max:50,step:.1,commit:true}));
      panel.append(dims);for(const input of inputs)input.addEventListener('blur',()=>{input.value=c[input.name];input.setCustomValidity('');});
      panel.append(text('p','inspector-note',`撈空區貫穿電路板：放在 Top 或 Bottom 效果相同，兩面相同位置都不能擺元件，元件需與孔邊保持禁佈間距（預設 0.5 mm）。2D／3D 會把板子挖空；發熱評估會移除這塊板材（熱只能繞過孔傳導）；PRD 功率密度改用扣除撈空後的淨面積。圓角 R 超過短邊一半時以短邊一半計算。`));
    }else{
      panel.append(text('h3','section-title','元件封裝'));
      if(P.isPassive(c))field(panel,'元件值 / 規格',c.componentValue,value=>P.update(c.id,{componentValue:value}),{name:'componentValue',placeholder:c.type==='R'?'例如 10 kΩ ±1%':c.type==='L'?'例如 10 µH':'例如 100 nF / 50 V'});
      field(panel,P.isPassive(c)?'英制封裝':'IC 封裝',c.icPackage,value=>{P.update(c.id,{icPackage:value},'ic-package');render();},{name:'icPackage',commit:true,choices:P.packageChoices(c).map(v=>v==='Custom'?[v,'自訂規格']:v)});
      if(P.isPassive(c))panel.append(text('p','inspector-note','英制代碼以 0.01 inch 換算標稱長寬；實際尺寸請依料件規格調整，修改長寬會切換為自訂。'));
      if(c.icPackage==='Custom')field(panel,'自訂封裝規格',c.packageSpec,value=>P.update(c.id,{packageSpec:value}),{name:'packageSpec',placeholder:'輸入封裝名稱或規格，並於下方設定實體尺寸'});
      if(c.icPackage==='TQFP'){
        const pinInput=field(panel,'TQFP 總 PIN 腳數',c.icPinCount,(value,input)=>{
          const ok=P.update(c.id,{icPinCount:value},'ic-package');
          input.setCustomValidity(ok?'':'請輸入 4–256 的四倍數。');
          if(!ok){input.reportValidity();return;}
          summary.textContent=`每側 ${value/4} 腳（總計 ${value} 腳）`;
        },{name:'icPinCount',number:true,min:4,max:256,step:4,commit:true});
        pinInput.addEventListener('blur',()=>{pinInput.value=c.icPinCount;pinInput.setCustomValidity('');});
        const summary=text('p','inspector-note',`每側 ${c.icPinCount/4} 腳（總計 ${c.icPinCount} 腳）；外形與腳位為規劃示意。`);panel.append(summary);
      }
      if(c.icPackage==='SOT'){
        const pinInput=field(panel,'SOT 總 PIN 腳數',c.icPinCount,(value,input)=>{
          const ok=P.update(c.id,{icPinCount:value},'ic-package');
          input.setCustomValidity(ok?'':'請輸入 2–64 的偶數，左右各分配一半腳位。');
          if(!ok){input.reportValidity();return;}
          summary.textContent=`左側 ${value/2} 腳 · 右側 ${value/2} 腳（總計 ${value} 腳）`;
        },{name:'icPinCount',number:true,min:2,max:64,step:2,commit:true});
        pinInput.addEventListener('blur',()=>{pinInput.value=c.icPinCount;pinInput.setCustomValidity('');});
        const summary=text('p','inspector-note',`左側 ${c.icPinCount/2} 腳 · 右側 ${c.icPinCount/2} 腳（總計 ${c.icPinCount} 腳）`);panel.append(summary);
      }
      panel.append(text('h3','section-title','IC 實體尺寸 / PLACEMENT'));
      const icSizes=text('div','field-row','');
      const area=field(document.createElement('div'),'IC 面積 (mm²)',Number((c.icWidth*c.icHeight).toFixed(4)),null,{name:'icArea',readonly:true});
      for(const [key,label] of [['icWidth','IC 長 (mm)'],['icHeight','IC 寬 (mm)'],['icThickness','IC 高 (mm)']]){
        const input=field(icSizes,label,c[key],(value,input)=>{
          const ok=P.update(c.id,{[key]:value},'ic-size');
          input.setCustomValidity(ok?'':'IC 尺寸超出目前電路板，請先增加板尺寸。');
          if(!ok){input.reportValidity();return;}
          area.value=Number((c.icWidth*c.icHeight).toFixed(4));
          if(P.isPassive(c))render();
        },{name:key,number:true,min:key==='icThickness'?0.1:0.01,max:1000,step:0.001,commit:true});
        input.addEventListener('blur',()=>{input.value=c[key];input.setCustomValidity('');});
      }
      panel.append(icSizes,area.parentElement,text('p','inspector-note','面積 = 長 × 寬；Placement 的 3D IC 使用相同長、寬、高（mm）。下方 Width / Height 僅控制架構圖方塊大小。'));
    }
    field(panel,'形狀',c.shape||'rectangle',value=>P.update(c.id,{shape:value}),{choices:[['rectangle','方形'],['circle','圓形'],['triangle','三角形'],['diamond','菱形']]});
    const min=P.minimumSize(c.id),sizes=text('div','field-row','');
    for(const key of ['width','height']){
      const input=field(sizes,key==='width'?'Width':'Height',c[key],value=>P.update(c.id,{[key]:value},'resize'),{name:key,number:true,min:min[key]});
      input.addEventListener('blur',()=>{input.value=c[key];input.setCustomValidity('');});
    }
    panel.append(sizes,text('p','inspector-note',`Minimum ${min.width} × ${min.height} canvas units. Port spacing may increase the minimum.`));
    const colorRow=text('div','color-field','');
    field(colorRow,'Block Color',c.renderColor||'#1c2938',value=>P.update(c.id,{renderColor:value}),{color:true});
    const reset=text('button','','使用預設色');reset.addEventListener('click',()=>{P.update(c.id,{renderColor:'#1c2938'});render();});colorRow.append(reset);panel.append(colorRow);
    field(panel,'Font',c.fontFamily||'Segoe UI',value=>P.update(c.id,{fontFamily:value}),{choices:P.fonts});
    field(panel,'Font Size',c.fontSize||15,value=>P.update(c.id,{fontSize:value}),{number:true,min:8,max:48});
    field(panel,'Text Color',c.textColor||'#dce5ee',value=>P.update(c.id,{textColor:value}),{color:true});
    field(panel,'旋轉角度',Math.round(c.rotation*10)/10,value=>P.update(c.id,{rotation:Number(value)},'rotate'),{name:'rotation',number:true,min:0,max:359});
    for(const [key,label] of [['description','Description'],['voltage','Voltage'],['frequency','Frequency'],['notes','Notes']])field(panel,label,c[key],value=>P.update(c.id,{[key]:value}),{multiline:['description','notes'].includes(key)});
    if(!P.isTrx(c)&&!['RF Switch','Balun'].includes(c.type))ports(c);
    const edges=P.state.connections.filter(e=>e.source.componentId===c.id||e.target.componentId===c.id);
    panel.append(text('h3','section-title',`CONNECTIONS / ${edges.length}`));
    for(const edge of edges){const button=text('button','connection-list-item',`${P.component(edge.source.componentId).name} → ${P.component(edge.target.componentId).name} · ${edge.label||edge.interfaceType}`);button.addEventListener('click',()=>P.select(edge.id,'connection'));panel.append(button);}
    panel.append(text('div','uuid','COMPONENT UUID / '+c.id));
  }
  function render(resetScroll=false){
    const scroll=resetScroll?0:panel.scrollTop;panel.replaceChildren();
    if(P.ui.selection.length>1){
      document.getElementById('selection-badge').textContent='MULTI SELECT';
      heading(`${P.ui.selection.length} 個物件已選取`,'框選 / Shift 點擊可調整選取範圍','▧');
      for(const [kind,label] of [['component','方塊'],['connection','工程連線'],['line','獨立直線'],['text','文字框']])panel.append(text('p','inspector-note',`${label}：${P.ui.selection.filter(s=>s.kind===kind).length}`));
      panel.append(text('p','inspector-note','拖曳選取的方塊或直線可整組移動。Ctrl+C 複製，Ctrl+V 貼上，Delete 刪除選取物件。點擊其他物件可回到單選編輯。'));
      return;
    }
    const c=P.ui.selectedKind==='component'?P.component(P.ui.selected):null,edge=P.ui.selectedKind==='connection'?P.connection(P.ui.selected):null;
    const line=P.ui.selectedKind==='line'?P.line(P.ui.selected):null;
    const box=P.ui.selectedKind==='text'?P.textBox(P.ui.selected):null;
    document.getElementById('selection-badge').textContent=c?'COMPONENT':edge?'CONNECTION':line?'LINE':box?'TEXT':'NO SELECTION';
    if(c)component(c);else if(edge)connection(edge);else if(line)freeLine(line);else if(box)textBox(box);else if(P.layoutUI?.selected()){document.getElementById('selection-badge').textContent='LAYOUT PART';const wrap=text('div','layout-inspector','');panel.append(wrap);P.layoutUI.editor(wrap);}else {const empty=text('div','no-selection','');empty.append(text('div','icon','⌖'),text('strong','','Inspect your engineering graph'),text('p','','Select a block, connection, line or text box to edit.'));panel.append(empty);}
    panel.scrollTop=scroll;
  }
  P.subscribe(({type,id})=>{
    if(['selection','remove','connection-remove','line-remove','text-remove','clear','project-load','layout-select'].includes(type))render(['selection','project-load','clear','layout-select'].includes(type));
    else if(type==='placement-update'&&P.layoutUI?.selected()&&!P.ui.selection.length)render();
    if(type==='line-update'&&P.ui.selected===id){const line=P.line(id);for(const key of ['x1','y1','x2','y2']){const input=panel.querySelector(`[name="${key}"]`);if(input&&document.activeElement!==input)input.value=line[key];}}
    if(type==='ports'){
      if(!panel.contains(document.activeElement)||!document.activeElement.matches('input,select,textarea'))render();
      else {
        const c=P.component(P.ui.selected);
        if(c){const min=P.minimumSize(c.id);for(const key of ['width','height']){const input=panel.querySelector(`[name="${key}"]`);if(input){input.min=min[key];if(document.activeElement!==input)input.value=c[key];}}
          for(const card of panel.querySelectorAll('.port-card')){const port=P.port(card.dataset.portId);if(!port)continue;const usage=P.portUsage(port.id),label=card.querySelector('.port-usage');label.textContent=`${usage} / ${port.maxConnections===null?'∞':port.maxConnections*(port.signalMode==='differential'?2:1)} connections${port.signalMode==='differential'?'（＋／− 各自計數）':''}`;label.classList.toggle('invalid',port.maxConnections!==null&&usage>port.maxConnections*(port.signalMode==='differential'?2:1));}
        }
      }
    }
    if(type==='resize'&&id===P.ui.selected){const c=P.component(id);for(const key of ['width','height']){const input=panel.querySelector(`[name="${key}"]`);if(input&&document.activeElement!==input)input.value=Math.round(c[key]);}}
    if(type==='rotate'&&id===P.ui.selected){const input=panel.querySelector('[name="rotation"]');if(input&&document.activeElement!==input)input.value=Math.round(P.component(id).rotation*10)/10;}
  });render();
})(window.Planner);
