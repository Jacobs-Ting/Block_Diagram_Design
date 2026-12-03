(function(P){
  'use strict';
  // 03 / PRD analysis: reads the architecture graph and link budget, summarises processor / DDR /
  // storage specs, and estimates device-to-device range with the free-space path-loss model.
  const C=299792458;
  P.prdDefaults={txAntennaGainDbi:0,rxAntennaGainDbi:0,fadeMarginDb:10,powerEfficiencyPct:85};
  P.validFrequency=f=>f===null||Number.isFinite(f)&&f>=0.001&&f<=1e6;
  P.validPrd=p=>!!p&&['txAntennaGainDbi','rxAntennaGainDbi'].every(k=>Number.isFinite(p[k])&&p[k]>=-50&&p[k]<=60)&&Number.isFinite(p.fadeMarginDb)&&p.fadeMarginDb>=0&&p.fadeMarginDb<=100&&Number.isFinite(p.powerEfficiencyPct)&&p.powerEfficiencyPct>=1&&p.powerEfficiencyPct<=100;

  // ---------- Pure model ----------
  const fsplDb=(distanceKm,fMHz)=>20*Math.log10(distanceKm)+20*Math.log10(fMHz)+32.44;
  const distanceKm=(lossDb,fMHz)=>10**((lossDb-32.44-20*Math.log10(fMHz))/20);
  function parseFrequencyMHz(...texts){
    for(const t of texts){const m=String(t??'').match(/(\d+(?:\.\d+)?)\s*(GHz|MHz|kHz)\b/i);if(m){const v=Number(m[1]),u=m[2].toLowerCase();return u==='ghz'?v*1000:u==='khz'?v/1000:v;}}
    return null;
  }
  const componentFrequency=c=>c?parseFrequencyMHz(c.frequency,c.partNumber,c.description,c.notes,c.name):null;
  const isAntenna=c=>c?.type==='Antenna'||c?.type==='GNSS Antenna';
  const antennaOf=row=>{const id=row.kind==='tx'?row.nodeIds.at(-1):row.nodeIds[0];return isAntenna(P.component(id))?id:null;};
  const toGB={Mb:1/8192,Gb:1/8,MB:1/1024,GB:1,TB:1024};
  const capacityGB=c=>Number.isFinite(c.memoryCapacity)?c.memoryCapacity*(toGB[c.memoryUnit]??1):null;

  /** Link from device A (Tx path) to identical device B (Rx path) in free space. */
  function linkRange({txPowerDbm,rxSensitivityDbm,frequencyMHz,txAntennaGainDbi=0,rxAntennaGainDbi=0,fadeMarginDb=0}){
    const eirp=txPowerDbm+txAntennaGainDbi,mapl=eirp+rxAntennaGainDbi-rxSensitivityDbm,usable=mapl-fadeMarginDb;
    return {eirp,mapl,usable,rangeKm:distanceKm(usable,frequencyMHz),rangeNoMarginKm:distanceKm(mapl,frequencyMHz),lambdaM:C/(frequencyMHz*1e6)};
  }
  function pairs(rows){
    const out=[];
    for(const trxId of [...new Set(rows.map(r=>r.trxId))]){
      const tx=rows.filter(r=>r.trxId===trxId&&r.kind==='tx'&&r.valid),rx=rows.filter(r=>r.trxId===trxId&&r.kind==='rx'&&r.valid);
      if(!tx.length||!rx.length)continue;
      // Same device on both ends: pair Tx/Rx paths sharing an antenna (TDD through a switch); else same channel; else all.
      for(const t of tx){
        const shared=rx.filter(r=>antennaOf(r)&&antennaOf(r)===antennaOf(t)),sameCh=rx.filter(r=>r.channel===t.channel);
        const chosen=shared.length?shared:sameCh.length?sameCh:rx,rule=shared.length?'同一天線':sameCh.length?'同通道':'全部組合';
        for(const r of chosen)out.push({tx:t,rx:r,rule});
      }
    }
    return out;
  }
  /** Effective working frequency for one RF path: Link Budget setting, else parsed from its antenna / TRX. */
  function frequencyFor(row,state=P.state){
    const manual=state.linkBudget?.frequencyMHz??null;if(manual!==null)return {frequencyMHz:manual,source:'手動'};
    const ant=P.component(antennaOf(row)),trx=P.component(row.trxId),a=componentFrequency(ant),t=componentFrequency(trx);
    return a?{frequencyMHz:a,source:`自動（${ant.name}）`}:t?{frequencyMHz:t,source:`自動（${trx.name}）`}:{frequencyMHz:null,source:'未設定'};
  }
  function analyze(state=P.state,settings=state.prd||P.prdDefaults){
    const comps=state.components,missing=[];
    const need=(c,label,value)=>{if(value===null||value===undefined||value==='')missing.push(`${c.name}：缺少 ${label}`);return value;};
    const neighbours=c=>[...new Set(state.connections.flatMap(e=>e.source.componentId===c.id?[e.target.componentId]:e.target.componentId===c.id?[e.source.componentId]:[]))].map(id=>P.component(id)).filter(Boolean);
    const processors=comps.filter(c=>c.category==='Processor').map(c=>({c,cores:c.type==='CPU'?need(c,'CPU 核心數',c.cpuCores):c.cpuCores,clockMHz:c.type==='CPU'?need(c,'CPU 時脈',c.cpuClockMHz):c.cpuClockMHz,part:need(c,'Part number',c.partNumber),
      memory:neighbours(c).filter(n=>n.category==='Memory').map(n=>n.name)}));
    const memory=type=>comps.filter(c=>type(c)).map(c=>({c,gb:capacityGB(need(c,'容量',c.memoryCapacity)===null?{}:c),part:need(c,'Part number',c.partNumber),host:neighbours(c).filter(n=>n.category==='Processor').map(n=>n.name)}));
    const ddr=memory(c=>c.type==='DDR'),storage=memory(c=>c.category==='Memory'&&c.type!=='DDR');
    const rows=P.linkBudget.evaluate(state.linkBudget);
    for(const r of rows.filter(r=>!r.valid))missing.push(`${r.trx} ${r.kind.toUpperCase()}${r.channel}：Link Budget 未完成（${r.warnings[0]||'資料不足'}）`);
    const ranges=pairs(rows).map(p=>{
      const {frequencyMHz,source}=frequencyFor(p.tx,state);
      if(!frequencyMHz)return {...p,frequencyMHz:null,source};
      return {...p,frequencyMHz,source,...linkRange({...settings,txPowerDbm:p.tx.value,rxSensitivityDbm:p.rx.value,frequencyMHz})};
    });
    if(rows.some(r=>r.valid)&&ranges.some(r=>!r.frequencyMHz))missing.push('無法從天線／TRX 的 Frequency 欄位辨識工作頻率，請在第四頁 Link Budget（或本頁）填入工作頻率 (MHz)。');
    for(const issue of P.shieldCheck?.(state).issues||[])missing.push(`${issue}（Placement）`);
    for(const name of P.edgeMountIssues?.(state)||[])missing.push(`${name}：板邊接頭未貼齊板邊（Placement）`);
    const stack=state.subBoard&&P.stackCheck?P.stackCheck(state):null;if(stack){for(const issue of stack.issues)missing.push(`雙板堆疊：${issue}（Placement）`);for(const clash of stack.clashes)missing.push(`雙板 Z 向干涉：${clash}（Placement）`);}
    const byCategory={};for(const c of comps)(byCategory[c.category]??=[]).push(c.name);
    // Power budget: typical / peak per part, conversion loss via efficiency, board density, thermal peak.
    const eff=(settings.powerEfficiencyPct??85)/100,placed=id=>state.placements.find(p=>p.componentId===id);
    const powerRows=comps.filter(c=>!P.isScrewHole?.(c)).map(c=>{const p=placed(c.id),area=p?p.width*p.height/100:null,q=P.componentPower?P.componentPower(c,rows):{supplyW:c.powerW,peakSupplyW:c.powerMaxW??c.powerW,heatW:c.powerW,source:c.powerW===null?'missing':'manual'},typ=q.supplyW,peak=q.peakSupplyW;
      if(q.source==='missing'&&!P.powerOptional?.(c))missing.push(`${c.name}：缺少典型功耗 (W)${c.type==='PA'?'，或 PA 的 Vcc／電流':''}`);
      if(q.pa)for(const w of q.pa.warnings)missing.push(`${c.name}（PA 模型）：${w}`);
      return {c,typ,peak,heat:q.heatW,pa:q.pa||null,side:p?(p.side||'top'):null,board:p?(p.board||'main'):null,density:p&&Number.isFinite(q.heatW)&&area>0?q.heatW/area:null,optional:!!P.powerOptional?.(c)};})
      .sort((a,b)=>(b.typ??-1)-(a.typ??-1));
    const heatTotal=powerRows.reduce((s,r)=>s+(r.heat??0),0),typTotal=powerRows.reduce((s,r)=>s+(r.typ??0),0),peakTotal=powerRows.reduce((s,r)=>s+(r.peak??0),0);
    const powerByCategory={};for(const r of powerRows){const g=powerByCategory[r.c.category]??={typ:0,peak:0,count:0};g.typ+=r.typ??0;g.peak+=r.peak??0;g.count++;}
    let thermal=null;if(P.thermal&&state.placements.length&&typTotal>0){const t=P.thermal.solve(state);if(t.totalW>0)thermal={peakC:t.peakC,hottest:t.parts.find(p=>p.power>0)?.name||t.parts[0]?.name,placedW:t.totalW};}
    const power={rows:powerRows,typTotal,heatTotal,peakTotal,pas:powerRows.filter(r=>r.pa),efficiency:eff,inputTyp:typTotal/eff,inputPeak:peakTotal/eff,densityWcm2:typTotal/((P.boardGeom?P.boardGeom.netArea(state):state.board.width*state.board.height)/100),byCategory:powerByCategory,thermal,filled:powerRows.filter(r=>r.typ!==null).length,required:powerRows.filter(r=>!r.optional).length};
    return {processors,ddr,storage,rows,ranges,byCategory,power,stack,missing:[...new Set(missing)],settings,
      totals:{ddrGB:ddr.reduce((s,m)=>s+(m.gb??0),0),storageGB:storage.reduce((s,m)=>s+(m.gb??0),0),bestKm:Math.max(0,...ranges.filter(r=>Number.isFinite(r.rangeKm)).map(r=>r.rangeKm))}};
  }

  // ---------- UI ----------
  if(typeof document==='undefined'||!document.getElementById('checks-view')){P.prd={analyze,linkRange,fsplDb,distanceKm,parseFrequencyMHz,pairs,frequencyFor};return;}
  const $=id=>document.getElementById(id),view=$('checks-view');
  const make=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(className)n.className=className;return n;};
  const num=(v,d=2)=>Number.isFinite(v)?Number(v.toFixed(d)).toString():'—';
  const dist=km=>!Number.isFinite(km)?'—':km>=1?`${num(km,2)} km`:`${num(km*1000,km<0.01?2:0)} m`;
  const gb=v=>!Number.isFinite(v)?'—':v>=1?`${num(v,2)} GB`:`${num(v*1024,1)} MB`;
  const pending=v=>v===null||v===undefined||v===''?make('span','待補','prd-missing'):String(v);
  function table(headers,rows,empty){const wrap=make('div',undefined,'budget-table-wrap');if(!rows.length){wrap.append(make('p',empty,'prd-empty'));return wrap;}const t=make('table'),head=make('thead'),tr=make('tr');headers.forEach(h=>tr.append(make('th',h)));head.append(tr);t.append(head);const body=make('tbody');rows.forEach(row=>{const tr=make('tr');row.forEach(v=>{const td=make('td');if(v instanceof Node)td.append(v);else td.textContent=v??'—';tr.append(td);});body.append(tr);});t.append(body);wrap.append(t);return wrap;}
  function section(id,number,title,note){const s=make('section',undefined,'prd-section');s.id=id;const h=make('h2');h.append(make('span',number,'prd-num'),document.createTextNode(title));s.append(h);if(note)s.append(make('p',note,'prd-note'));return s;}

  view.replaceChildren();
  const heading=make('div',undefined,'stage-heading');heading.append(make('span','03 / PRD ANALYSIS','eyebrow'),make('h1','產品需求分析 · 由架構圖自動彙整'),make('p','自動讀取第一頁方塊的規格欄位（CPU、DDR、儲存記憶體）與第四頁 RF Link Budget 結果，並以自由空間路徑損耗估算兩台相同裝置對連的最大距離。修改方塊屬性後本頁即時更新；標示「待補」的欄位請在第一頁右側 Properties 填寫。'));
  const controls=make('div',undefined,'budget-controls prd-controls');
  const inputs={};
  for(const [key,label,attrs] of [['frequencyMHz','工作頻率 (MHz，與 Link Budget 共用)',{min:.001,max:1e6,step:'any',placeholder:'自動偵測'}],['txAntennaGainDbi','Tx 天線增益 (dBi)',{min:-50,max:60,step:.1}],['rxAntennaGainDbi','Rx 天線增益 (dBi)',{min:-50,max:60,step:.1}],['fadeMarginDb','衰落餘裕 Fade margin (dB)',{min:0,max:100,step:.5}],['powerEfficiencyPct','電源轉換效率 (%)',{min:1,max:100,step:1}]]){
    const l=make('label',label),i=make('input');i.type='number';i.id='prd-'+key;Object.assign(i,attrs);l.append(i);controls.append(l);inputs[key]=i;
    i.addEventListener('change',()=>{const raw=i.value.trim(),value=raw===''?(key==='frequencyMHz'?null:NaN):Number(raw);
      if(key==='frequencyMHz'){if(!P.validFrequency(value)){$('prd-status').textContent='工作頻率須為 0.001–1,000,000 MHz（空白＝自動偵測）。';render();return;}P.state.linkBudget={...P.state.linkBudget,frequencyMHz:value};$('prd-status').textContent='';P.notify('link-budget-update');return;}
      const next={...(P.state.prd||P.prdDefaults),[key]:value};
      if(!P.validPrd(next)){$('prd-status').textContent='請輸入有效數值：頻率 0.001–1,000,000 MHz（空白＝自動），天線增益 −50～60 dBi，Fade margin 0～100 dB。';render();return;}
      P.state.prd=next;$('prd-status').textContent='';P.notify('prd-update');});
  }
  const save=make('button','儲存專案');save.id='prd-save';save.onclick=()=>{if(P.saveProject())$('prd-status').textContent='專案與 PRD 設定已儲存。';};controls.append(save);
  const status=make('p',undefined,'prd-status');status.id='prd-status';status.setAttribute('role','status');
  const summary=make('div',undefined,'budget-summary');summary.id='prd-summary';
  const body=make('div',undefined,'prd-body');body.id='prd-body';
  view.append(heading,controls,status,summary,body);

  function render(){
    const s=P.state.prd||P.prdDefaults,a=analyze(P.state,s);
    for(const [key,input] of Object.entries(inputs))if(document.activeElement!==input)input.value=(key==='frequencyMHz'?P.state.linkBudget.frequencyMHz:s[key])??'';
    summary.replaceChildren();
    const okRows=a.rows.filter(r=>r.valid).length;
    for(const [label,value] of [['方塊總數',P.state.components.length],['總功耗（典型）',a.power.typTotal>0?`${num(a.power.typTotal)} W`:'—'],['處理器',a.processors.length],['DDR 總容量',a.ddr.length?gb(a.totals.ddrGB):'—'],['儲存記憶體',a.storage.length?gb(a.totals.storageGB):'—'],['RF 路徑完成',`${okRows} / ${a.rows.length}`],['最遠對連距離',a.ranges.length?dist(a.totals.bestKm):'—']]){const card=make('article');card.append(make('small',label),make('strong',value));summary.append(card);}
    body.replaceChildren();

    const sys=section('prd-system','1','系統組成','依方塊類別彙整第一頁架構圖。');
    sys.append(table(['類別','數量','方塊'],Object.entries(a.byCategory).map(([k,v])=>[k,v.length,v.join('、')]),'第一頁尚無方塊。'));
    if(a.stack){const st=a.stack,sb=P.state.subBoard,f=v=>v===null?pending(null):`${num(v,3)} mm`,pairTxt=x=>`${x.pair.rc?.name||'（缺母座）'} ⇄ ${x.pair.pc?.name||'（缺公座）'}${x.pair.rc?`（${x.pair.rc.b2bPins}P · 合高 ${x.pair.rc.b2bMatedHeight} mm）`:''}`;
      sys.append(make('h3','雙板堆疊（B2B）','prd-subtitle'));sys.id='prd-system';
      sys.append(table(['項目','內容'],[['主板',`${P.boardGeom.label(P.state.board)} · 板厚 ${P.state.board.thickness} mm`],['副板',`${P.boardGeom.label(sb)} · 板厚 ${sb.thickness} mm · 疊在主板${sb.stackSide==='top'?'上方（主板 Top 側）':'下方（主板 Bottom 側）'}`],
        ['B2B 母座 ⇄ 公座',st.pairs.length?st.pairs.map(pairTxt).join('、'):pending(null)],['對插檢查（位置／P1／Pin 數／合高）',st.pairs.length?(()=>{const bad=st.pairs.filter(x=>!x.check.ok);return bad.length?make('span',bad.flatMap(x=>x.check.issues).join('；'),'budget-invalid'):make('span','✓ 全部對齊，P1 對上','budget-valid');})():pending(null)],['板距（B2B 合高）',f(st.gap)],['兩板間元件可用高度',st.allowance===null?pending(null):`${num(Math.max(0,st.allowance),3)} mm（已扣最小 Z 間隙 ${sb.minGapMm} mm）`],
        ['副板相對主板偏移',`X ${num(st.offset.x,3)} mm · Y ${num(st.offset.y,3)} mm`],['堆疊總高',f(st.total)],['Z 向干涉',st.gap===null?'—':st.clashes.length?make('span',`${st.clashes.length} 處：${st.clashes.join('；')}`,'budget-invalid'):make('span','無','budget-valid')]]));}
    body.append(sys);

    const cpu=section('prd-cpu','2','運算 · CPU / 處理器規格','CPU 核心數與時脈取自方塊的「CPU 規格」欄位；電壓取自 Voltage 欄位，功耗取自「功耗 / POWER」典型值。');
    cpu.append(table(['方塊','類型','Vendor','Part number','核心數','時脈','電壓','功耗','連接記憶體'],a.processors.map(p=>[p.c.name,p.c.type,p.c.vendor||'—',pending(p.c.partNumber),p.c.type==='CPU'?pending(p.cores):(p.cores??'—'),p.clockMHz?`${num(p.clockMHz)} MHz`:(p.c.type==='CPU'?pending(null):'—'),p.c.voltage||'—',Number.isFinite(p.c.powerW)?`${num(p.c.powerW)} W`:(p.c.power||'—'),p.memory.join('、')||'—']),'架構圖中沒有 Processor 類別方塊（CPU／SoC／MCU／FPGA）。'));body.append(cpu);

    const memRows=list=>list.map(m=>[m.c.name,m.c.type,m.c.vendor||'—',pending(m.c.partNumber),Number.isFinite(m.c.memoryCapacity)?`${m.c.memoryCapacity} ${m.c.memoryUnit}`:pending(null),m.c.frequency||'—',m.c.voltage||'—',m.host.join('、')||'—']);
    const ddr=section('prd-ddr','3','DDR 規格','容量取自「記憶體 / 儲存容量」欄位，速率／頻率取自 Frequency 欄位；「連接處理器」依第一頁連線判斷。');
    ddr.append(table(['方塊','類型','Vendor','Part number','容量','速率 / 頻率','電壓','連接處理器'],memRows(a.ddr),'架構圖中沒有 DDR 方塊。'));body.append(ddr);
    const mem=section('prd-memory','4','記憶體 · 儲存規格（eMMC / Flash / EEPROM）');
    mem.append(table(['方塊','類型','Vendor','Part number','容量','速率 / 頻率','電壓','連接處理器'],memRows(a.storage),'架構圖中沒有 eMMC／Flash／EEPROM 方塊。'));body.append(mem);

    const pw=section('prd-power','5','功耗估算',`典型功耗與峰值功耗取自各方塊「功耗 / POWER」欄位（峰值未填時以典型值計）。電源輸入功率 = 元件總功耗 ÷ 電源轉換效率 ${num(a.power.efficiency*100,0)} %。`);
    const share=v=>a.power.typTotal>0&&Number.isFinite(v)?`${num(v/a.power.typTotal*100,1)} %`:'—';
    const ps=make('div',undefined,'prd-power-summary');
    for(const [label,value,cls] of [['元件總功耗（電源端）',`典型 ${num(a.power.typTotal)} W · 峰值 ${num(a.power.peakTotal)} W`],['總廢熱（發熱評估使用）',`${num(a.power.heatTotal)} W`],['電源輸入功率（含轉換損耗）',`典型 ${num(a.power.inputTyp)} W · 峰值 ${num(a.power.inputPeak)} W`],['板面平均功率密度',`${num(a.power.densityWcm2,3)} W/cm²（${P.boardGeom.label(P.state.board)}，淨面積 ${num(P.boardGeom.netArea(),1)} mm²）`],['發熱評估（Placement 3D）',a.power.thermal?`最高板溫 ${num(a.power.thermal.peakC,1)} °C · 最易發熱：${a.power.thermal.hottest}`:'擺放元件並填入功耗後可估算'],['功耗資料完整度',`${a.power.filled} / ${a.power.rows.length} 顆已填（${a.power.required} 顆需填）`]]){const card=make('div');card.append(make('small',label),make('strong',value));ps.append(card);}
    pw.append(ps);
    pw.append(table(['方塊','類別','擺放面','典型功耗 (W)','峰值功耗 (W)','廢熱 (W)','占比（典型）','廢熱密度 (W/cm²)'],a.power.rows.map(r=>[r.pa?`${r.c.name}（PA 模型）`:r.c.name,r.c.category,r.side?`${P.state.subBoard?(r.board==='sub'?'副板 ':'主板 '):''}${r.side.toUpperCase()}`:'未擺放',r.typ===null?(r.optional?'—':pending(null)):num(r.typ,3),r.peak===null?'—':num(r.peak,3),r.heat===null?'—':num(r.heat,3),share(r.typ),r.density===null?'—':num(r.density,3)]),'第一頁尚無方塊。'));
    if(a.power.pas.length){const pct=v=>Number.isFinite(v)?`${num(v*100,1)} %`:'—';pw.append(make('h3','PA 效率與廢熱（由 Gain、Iq／Icc、Vcc 估算）','prd-subtitle'));
      pw.append(table(['PA','Vcc (V)','電流 (mA)','P_DC (W)','P_in (dBm)','P_out (dBm)','Gain (dB)','PAE','汲極效率 η','廢熱 (W)'],a.power.pas.map(r=>{const m=r.pa;return [r.c.name,num(m.vcc),`${num(m.currentmA,1)} ${m.usingIcc?'Icc':'Iq'}`,num(m.pdcW,3),m.pinDbm===null?'—':num(m.pinDbm),m.poutDbm===null?'—':num(m.poutDbm),num(m.gainDb,1),pct(m.pae),pct(m.drainEff),num(m.heatW,3)];}),''));
      pw.append(make('p','P_DC = Vcc × I（有填工作電流 Icc 時用 Icc，否則用靜態電流 Iq，相當於 Class-A 假設）；P_out 取 Link Budget 經過此 PA 的 Tx 路徑最大輸出；P_in = P_out − Gain；PAE = (P_out − P_in) ÷ P_DC；汲極效率 = P_out ÷ P_DC；廢熱 = P_DC + P_in − P_out。','prd-note'));}
    pw.append(table(['類別','數量','典型功耗 (W)','峰值功耗 (W)','占比'],Object.entries(a.power.byCategory).filter(([,g])=>g.typ>0||g.peak>0).sort((x,y)=>y[1].typ-x[1].typ).map(([k,g])=>[k,g.count,num(g.typ,3),num(g.peak,3),share(g.typ)]),'尚無任何功耗資料。'));
    body.append(pw);
    const lb=section('prd-link-budget','6','RF Link Budget 結果',`取自第四頁計算：Rx 雜訊頻寬 ${P.state.linkBudget.bandwidthMHz} MHz、所需 SNR ${P.state.linkBudget.snrDb} dB。Tx 為天線饋入端最大功率；Rx 為天線端輸入靈敏度。`);
    lb.append(table(['TRX / 通道','RF 路徑','Tx Max power (dBm)','Rx Sensitivity (dBm)','Cascade NF (dB)','狀態'],a.rows.map(r=>[`${r.trx} / ${r.kind.toUpperCase()} ${r.channel}`,r.path,r.kind==='tx'?num(r.value):'—',r.kind==='rx'?num(r.value):'—',r.kind==='rx'?num(r.nf):'—',make('span',r.valid?(r.warnings.length?'有條件估算':'估算完成'):'未完成',r.valid?'budget-valid':'budget-invalid')]),'尚無 RF Transceiver（TRX），沒有 Link Budget 結果。'));body.append(lb);

    const range=section('prd-range','7','連線距離預估 · 裝置對連（自由空間）','假設兩端為相同裝置：A 的 Tx 路徑 → B 的 Rx 路徑，視距 (LOS) 且無遮蔽、無多路徑。MAPL = P_tx + G_tx + G_rx − Sensitivity；可用路損 = MAPL − Fade margin；FSPL(dB) = 20·log₁₀(d_km) + 20·log₁₀(f_MHz) + 32.44。');
    range.append(table(['TRX · 配對','頻率','EIRP (dBm)','Sensitivity (dBm)','MAPL (dB)','預估距離（含 margin）','理論上限（0 dB margin）','A · Tx 路徑 → B · Rx 路徑'],a.ranges.map(r=>[`${r.tx.trx}\nTX${r.tx.channel} → RX${r.rx.channel} · ${r.rule}`,r.frequencyMHz?`${num(r.frequencyMHz)} MHz\n${r.source}`:pending(null),num(r.eirp),num(r.rx.value),num(r.mapl),Object.assign(make('strong',dist(r.rangeKm)),{className:'prd-range'}),dist(r.rangeNoMarginKm),`A：${r.tx.path}\nB：${r.rx.path}`]),a.rows.length?'需同一顆 TRX 至少各有一條「估算完成」的 Tx 與 Rx 路徑，才能估算對連距離。':'尚無 RF Transceiver（TRX）。'));
    range.append(make('p','說明：自由空間模型為最佳情況（上限），未計入大氣／雨衰、地面反射、Fresnel 區遮蔽、極化不匹配、纜線至天線外部損耗與調變 back-off。天線增益為本頁的全域假設值，未從方塊讀取。','prd-note'));body.append(range);

    const gaps=section('prd-gaps','8','待補資料 / Open items');
    if(a.missing.length){const ul=make('ul',undefined,'prd-gaps');a.missing.forEach(m=>ul.append(make('li',m)));gaps.append(ul);}else gaps.append(make('p','所有 PRD 欄位皆已填寫。','budget-valid'));
    body.append(gaps);
  }
  P.subscribe(({type})=>{if(P.ui.tab==='checks'&&!['selection','tab','warning','mode','move'].includes(type))render();else if(['project-load','prd-update','link-budget-update'].includes(type))render();});
  P.prd={analyze,linkRange,fsplDb,distanceKm,parseFrequencyMHz,pairs,frequencyFor};
  P.prdUI={render};
})(window.Planner);
