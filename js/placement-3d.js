(function(P){
  'use strict';
  const $=id=>document.getElementById(id),svg=$('pcb-3d'),NS='http://www.w3.org/2000/svg';
  let yaw=-.55,tilt=1.05,zoom=1,gesture=null,selection=null;
  // Interactive LOD: while rotating / zooming, imported layout passives are skipped and labels are not drawn; the
  // full scene is drawn again when the gesture ends. Frames are coalesced to one per animation frame.
  let fast=false,frame=0,wheelTimer=0;const FAST_MIN_AREA=6,FAST_MIN_HEIGHT=1.5;
  const nextFrame=window.requestAnimationFrame?f=>window.requestAnimationFrame(f):f=>setTimeout(f,16),cancelFrame=id=>{(window.cancelAnimationFrame||clearTimeout)(id);};
  function schedule(){if(frame)return;frame=nextFrame(()=>{frame=0;render();});}
  function settle(){if(frame){cancelFrame(frame);frame=0;}if(fast){fast=false;render();}}
  const keepWhileMoving=(lp,id)=>lp.powerW>0||P.layoutHasHeatsink(lp)||id===selection||lp.w*lp.h>=FAST_MIN_AREA||P.layoutPartHeight(lp)>=FAST_MIN_HEIGHT;
  function node(tag,attrs,text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
  function projectWorld(x,y,z){const b=P.state.board,X=x-b.width/2,Y=y-b.height/2,u=X*Math.cos(yaw)-Y*Math.sin(yaw),v=X*Math.sin(yaw)+Y*Math.cos(yaw);return {x:u,y:v*Math.cos(tilt)-z*Math.sin(tilt),depth:v*Math.sin(tilt)+z*Math.cos(tilt)};}
  // ---- Heat-up assessment (熱力圖) ----
  let thermalOn=false,thermalCache=null;
  function thermalResult(){
    const s=P.state,key=JSON.stringify([s.board.width,s.board.height,s.board.thickness,s.board.shape,s.board.cornerRadius,s.board.outline?.length,s.layout?.parts.map(p=>[p.id,p.powerW,p.height,p.heatsinkThetaSa,p.heatsinkThetaCs,p.heatsinkHeightMm]),s.subBoard,s.thermal,s.placements.map(p=>[p.componentId,p.x,p.y,p.width,p.height,p.rotation,p.side,p.board,p.subX,p.subY]),(()=>{const rows=P.linkBudget.evaluate();return s.components.map(c=>{const q=P.componentPower(c,rows);return [c.id,q.heatW,q.peakHeatW,c.heatsinkThetaSa,c.heatsinkThetaCs,c.icThickness,c.b2bMatedHeight];});})()]);
    if(thermalCache?.key===key)return thermalCache;
    const previous=thermalCache?.result,result=P.thermal.solve(s,s.thermal,{initial:previous?.Tall});const images={};
    // One heat-map image per board.
    for(const bd of result.boards||[{id:'main',nx:result.nx,ny:result.ny,T:result.T,solid:result.solid}]){let image=null;
      try{const canvas=/jsdom/i.test(navigator.userAgent)?null:document.createElement('canvas'),ctx=canvas?.getContext&&canvas.getContext('2d');
        if(ctx&&result.totalW>0){canvas.width=bd.nx;canvas.height=bd.ny;const img=ctx.createImageData(bd.nx,bd.ny);
          // Off-board / cutout cells borrow their nearest board neighbour so the smoothed image has no cold fringe at the clip edge.
          const T=Float64Array.from(bd.T),known=Uint8Array.from(bd.solid||T.map(()=>1)),{nx}=bd;
          for(let pass=0;pass<4;pass++){const add=[];for(let k=0;k<T.length;k++){if(known[k])continue;let sum=0,n=0;const i=k%nx;for(const q of [i>0?k-1:-1,i<nx-1?k+1:-1,k-nx,k+nx])if(q>=0&&q<T.length&&known[q]){sum+=T[q];n++;}if(n)add.push([k,sum/n]);}for(const [k,v] of add){T[k]=v;known[k]=1;}}
          for(let k=0;k<T.length;k++){const [r,g,bl]=P.thermal.tempColor(result.ambientC+T[k]);img.data.set([r,g,bl,255],k*4);}
          ctx.putImageData(img,0,0);image=canvas.toDataURL('image/png');}}catch{image=null;}
      images[bd.id]=image;}
    thermalCache={key,result,images,image:images.main};return thermalCache;
  }
  const heatColor=(result,dt)=>{const [r,g,b]=P.thermal.tempColor(result.ambientC+dt);return `rgb(${r},${g},${b})`;};
  function thermalPanel(){
    const panel=$('thermal-panel');panel.hidden=!thermalOn;if(!thermalOn){panel.replaceChildren();return;}
    const {result}=thermalResult(),s=P.state.thermal,el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
    const active=document.activeElement?.closest?.('#thermal-panel')?document.activeElement.name:null;
    panel.replaceChildren();
    const head=el('div',undefined,'thermal-head');head.append(el('strong','發熱評估 · 板面溫度分布（穩態）'));
    const legend=el('div',undefined,'thermal-legend'),bar=el('span',undefined,'thermal-bar');const over=el('span',undefined,'thermal-over');legend.append(el('small',`${P.thermalScale.min} °C`),bar,el('small',`${P.thermalScale.max} °C`),over,el('small',`> ${P.thermalScale.max} °C 超溫`));head.append(legend);panel.append(head);
    const controls=el('div',undefined,'thermal-controls');
    for(const [key,label,min,max,step,hint] of [['ambientC','環境溫度 (°C)',-60,150,.5,''],['hConvWm2K','對流係數 h (W/m²K)',1,10000,1,'自然對流約 5–10；風扇強制對流約 25–100'],['kInplaneWmK','板面等效熱傳導 k (W/mK)',.1,2000,1,'多層板含銅約 20–40；FR-4 本體約 0.3'],['emissivity','表面放射率 ε（0＝不計輻射）',0,1,.05,'防焊漆約 0.9；裸銅／金屬約 0.05–0.3'],...(P.state.subBoard?[['b2bWPerKPerPin','B2B 每 pin 熱導 (W/K)',0,1,.0005,'規劃估算值：銅合金接點約 0.001–0.003 W/K／pin，請依連接器資料調整']]:[])]){
      const l=el('label',label),i=el('input');i.type='number';i.name=key;i.min=min;i.max=max;i.step=step;i.value=s[key]??P.thermalDefaults[key];if(hint)i.title=hint;
      i.onchange=()=>{const next={...P.state.thermal,[key]:Number(i.value)};if(i.value===''||!P.validThermal(next)){i.value=P.state.thermal[key];return;}P.state.thermal=next;P.notify('thermal-update');};l.append(i);controls.append(l);}
    const peak=el('label'),box=el('input');box.type='checkbox';box.name='usePeak';box.checked=s.usePeak;box.onchange=()=>{P.state.thermal={...P.state.thermal,usePeak:box.checked};P.notify('thermal-update');};peak.append(box,document.createTextNode(' 使用峰值功耗（最壞情況）'));controls.append(peak);
    panel.append(controls);
    if(!P.state.placements.length&&!P.state.layout?.parts.length){panel.append(el('p','尚未擺放任何元件；請先將 IC 放到 Top／Bottom。','thermal-empty'));return;}
    if(!(result.totalW>0)){panel.append(el('p','已擺放元件都沒有功耗資料。請在 Architecture 選取元件，於 Properties「功耗 / POWER」填入典型功耗 (W)。','thermal-empty'));return;}
    panel.append(el('p',`總功耗 ${result.totalW.toFixed(2)} W（對流散出 ${result.convectionW.toFixed(2)} W · 輻射散出 ${result.radiationW.toFixed(2)} W${result.heatsinkW>0?` · 散熱片帶走 ${result.heatsinkW.toFixed(2)} W`:''}）· 最高板溫 ${result.peakC.toFixed(1)} °C（溫升 ${result.peakDt.toFixed(1)} °C）· 熱擴散特徵長度約 ${result.spreadingMm.toFixed(0)} mm · 網格 ${result.nx}×${result.ny}${result.converged?'':' · ⚠ 未完全收斂'}`,'thermal-summary'));
    {const over=result.totalW>result.capacityW,b=P.state.board,need=result.requiredHConv;
      panel.append(el('p',`散熱能力：${P.state.subBoard?`主板 ${P.boardGeom.label(b)} ＋ 副板 ${P.boardGeom.label(P.state.subBoard)}（扣除兩板相對的夾層面後，外露 ${result.exposedAreaCm2.toFixed(0)} cm²）`:`${P.boardGeom.label(b)} 電路板（雙面 ${result.exposedAreaCm2.toFixed(0)} cm²）`}在目前 h、ε 條件下，即使熱完全均勻擴散，整板維持 ≤ ${result.capacityLimitC} °C 最多約可散 ${result.capacityW.toFixed(1)} W${result.heatsinkG>0?`（含散熱片 ${(result.heatsinkG*(result.capacityLimitC-s.ambientC)).toFixed(1)} W）`:''}；目前總廢熱 ${result.totalW.toFixed(1)} W（${(result.totalW/Math.max(result.capacityW,1e-9)*100).toFixed(0)} %）。${over?`已超過整板散熱上限，無論怎麼擺放都會超溫：需減少功耗、加大板子、加散熱片／導熱至機殼，或提高 h（整板均溫下，對流係數 h 至少需約 ${need.toFixed(0)} W/m²K，已扣除輻射）。`:'整板總量在範圍內；若仍有局部超溫，代表熱太集中，可分散高功耗元件或加強局部散熱。'}`,over?'thermal-capacity over':'thermal-capacity'));}
    if(result.overheated){const hot=result.parts.filter(p=>p.power>0&&p.tMax>P.thermalScale.max).slice(0,4).map(p=>`${p.name}（${p.power.toFixed(1)} W，${p.density.toFixed(1)} W/cm²）`).join('、');
      panel.append(el('p',`⚠ 超過 ${P.thermalScale.max} °C（色階上限，以紫紅色標示）：只靠電路板自然散熱無法帶走這些熱量。高溫元件：${hot||'—'}。實際設計需加散熱片、導熱墊／銅塊導熱至機殼、熱過孔或風扇；可先將 h 調到 25–100（強制風冷）評估。功率密度超過約 1 W/cm² 的元件通常需要額外散熱。`,'thermal-warning'));}
    const table=el('table'),hr=el('tr');['排名','元件',P.state.subBoard?'板／面':'面','散熱片','功耗 (W)','功率密度 (W/cm²)','元件下方最高溫 (°C)','平均溫 (°C)'].forEach(h=>hr.append(el('th',h)));const thead=el('thead');thead.append(hr);table.append(thead);const tb=el('tbody');
    result.parts.filter(p=>p.power>0||p.missing).forEach((p,i)=>{const tr=el('tr');if(i===0&&p.power>0)tr.className='thermal-hottest';const sw=el('span',undefined,'thermal-swatch');sw.style.background=heatColor(result,p.dtMax);const name=el('td');name.append(sw,document.createTextNode(p.name));
      const sel=el('button','顯示');sel.className='thermal-select';sel.onclick=()=>p.layout?P.layoutUI?.select(p.id.slice(2)):P.placement.select(p.id);name.append(sel);
      tr.append(el('td',String(i+1)),name,el('td',P.state.subBoard?`${p.board==='sub'?'副板':'主板'} ${p.side.toUpperCase()}`:p.side.toUpperCase()),el('td',p.heatsink?`θ ${(p.heatsink.thetaSa+(p.heatsink.thetaCs||0)).toFixed(1)} °C/W · ${p.heatsink.heatW.toFixed(2)} W`:'—'),el('td',p.missing?'未填':p.power.toFixed(2)),el('td',p.density.toFixed(3)),el('td',p.tMax.toFixed(1)),el('td',p.tAvg.toFixed(1)));tb.append(tr);});
    table.append(tb);const wrap=el('div',undefined,'budget-table-wrap');wrap.append(table);panel.append(wrap);
    const unpowered=result.parts.filter(p=>p.missing).length;
    panel.append(el('p',`${P.state.subBoard?`雙板堆疊：副板以 B2B 合高 ${result.stack?.gapMm??'—'} mm 疊在主板${P.state.subBoard.stackSide==='top'?'上方':'下方'}；兩板重疊的 ${(result.stack?.overlapMm2||0).toFixed(0)} mm² 夾層面不對外散熱，改以空氣層傳導（k_air／板距）與兩面間輻射互相傳熱，B2B 接點另計 ${(result.stack?.b2bConductanceWK||0).toFixed(3)} W/K 金屬熱路徑。`:''}模型：電路板視為薄板（板厚內溫度一致），以等效熱傳導 k 在板面擴散，兩面以對流 h 與輻射 εσ(T⁴−Tₐ⁴) 散熱至環境，元件本體的上表面與四周側面也計入散熱面積，板邊絕熱；元件功耗均勻注入其佔位。有設定散熱片的元件，另經熱阻 θcs + θsa 直接散熱至環境（溫度以元件下方板溫計，未含 θJC）。未計入經鎖孔導熱至機殼。結果為「板面溫度」，用於比較哪顆元件最容易發熱，不含封裝熱阻 θJC、機殼、輻射與實際風道。${unpowered?` 有 ${unpowered} 顆元件未填功耗，視為 0 W。`:''}`,'thermal-note'));
    if(active)panel.querySelector(`[name="${active}"]`)?.focus();
  }
  function render(selected=selection){
    selection=selected;svg.replaceChildren();const points=[];
    // Boards: the main board (z 0 … t) and, in a stack, the sub board offset by the B2B alignment and lifted by the
    // B2B mated height (or hung below the main board).
    const sb=P.state.subBoard,off=sb?P.stackOffset():null,chk=sb?P.stackCheck():null,gap=chk?.gap??(sb?1:0);
    const specs=[{id:'main',board:P.state.board,ox:0,oy:0,z0:0}];
    if(sb)specs.push({id:'sub',board:sb,ox:off.x,oy:off.y,z0:sb.stackSide==='top'?P.state.board.thickness+gap:-gap-sb.thickness});
    for(const spec of specs)drawBoard(spec);
    function drawBoard(spec){
    const xray=spec.id==='sub'&&!!$('sub-xray')?.checked,faces=spec.faces=[],bottomFaces=spec.bottomFaces=[],boardFaces=spec.boardFaces=[],b=spec.board,project=(x,y,z)=>projectWorld(x+spec.ox,y+spec.oy,z+spec.z0);spec.project=project;let boardClip='';
    function box(x,y,w,h,z,height,color,id,label,isPad=false,mount='top'){
      const vertices=[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],[x,y,z+height],[x+w,y,z+height],[x+w,y+h,z+height],[x,y+h,z+height]].map(v=>project(...v));points.push(...vertices);
      for(const [i,indices] of [[0,[0,3,2,1]],[1,[0,1,5,4]],[2,[1,2,6,5]],[3,[2,3,7,6]],[4,[3,0,4,7]],[5,[4,5,6,7]]]){
        const ps=indices.map(k=>vertices[k]),g=node('g',id?{'data-component':id,class:isPad?'pcb-lead':'pcb-solid'}:{}),poly=node('polygon',{points:ps.map(p=>`${p.x},${p.y}`).join(' '),fill:color,stroke:id===selected?'#fff':'#102d32','stroke-width':id===selected?.5:.18});
        g.append(poly,node('polygon',{points:poly.getAttribute('points'),fill:i===5?'#ffffff':'#000000',opacity:i===5?.06:[.4,.22,.38,.15,.3][i],'pointer-events':'none'}));
        if(id&&!fast)g.append(node('title',{},label));
        if(!fast&&i===(mount==='bottom'?0:5)&&id&&!isPad){const center=project(x+w/2,y+h/2,mount==='bottom'?z-.02:z+height+.02);g.append(node('text',{x:center.x,y:center.y,'text-anchor':'middle','font-size':Math.min(2,w/Math.max(label.split('\n')[0].length*.6,1)),fill:'#ffffff','pointer-events':'none'},label.split('\n')[0]));}
        (id?(mount==='bottom'?bottomFaces:faces):boardFaces).push({depth:ps.reduce((s,p)=>s+p.depth,0)/4,node:g});
      }
    }
    // Board slab: outline (rectangle / rounded rectangle / circle) with through cutouts. Every loop is convex, so
    // walls are back-face culled; the visible face (top or bottom) is painted last with the cutouts as holes.
    const G=P.boardGeom,cuts=G.cutouts(P.state,spec.id),outlineLoops=[{pts:G.points(G.region(b),12),hole:false},...(G.region(b).holes||[]).map(h=>({pts:h,hole:true})),...cuts.map(z=>({pts:G.points(z,10),hole:true}))];
    const camera=[Math.sin(yaw)*Math.sin(tilt),Math.cos(yaw)*Math.sin(tilt)],aboveBoard=Math.cos(tilt)>=0;
    for(const loop of outlineLoops){const q=loop.pts,n=q.length;let area2=0;for(let i=0;i<n;i++){const a=q[i],c2=q[(i+1)%n];area2+=a[0]*c2[1]-c2[0]*a[1];}
      // Outward edge normal from the loop's winding (works for concave layout outlines); holes face into the hole.
      for(let i=0;i<n;i++){const a=q[i],c2=q[(i+1)%n];let nx=c2[1]-a[1],ny=-(c2[0]-a[0]);if(area2<0){nx=-nx;ny=-ny;}if(loop.hole){nx=-nx;ny=-ny;}
        const len=Math.hypot(nx,ny)||1,facing=(nx*camera[0]+ny*camera[1])/len;if(facing<=1e-9)continue;
        const ps=[[a[0],a[1],0],[c2[0],c2[1],0],[c2[0],c2[1],b.thickness],[a[0],a[1],b.thickness]].map(v=>project(...v));points.push(...ps);
        const g=node('g',{'pointer-events':'none',...(xray?{opacity:.22}:{})}),pts=ps.map(p=>`${p.x},${p.y}`).join(' ');g.append(node('polygon',{points:pts,fill:loop.hole?'#1f5c49':'#28775e',stroke:'#102d32','stroke-width':.05}),node('polygon',{points:pts,fill:'#000',opacity:.12+.3*(1-facing)}));
        boardFaces.push({depth:-1e6+ps.reduce((sum,p)=>sum+p.depth,0)/4,node:g});}}
    {const z=aboveBoard?b.thickness:0,d=outlineLoops.map(l=>'M'+l.pts.map(([x,y])=>{const p=project(x,y,z);return `${p.x} ${p.y}`;}).join('L')+'Z').join('');for(const [x,y] of outlineLoops[0].pts)points.push(project(x,y,z));
      const g=node('g',{'data-layer':'board-face',...(xray?{opacity:.28,'data-xray':'1'}:{})});g.append(node('path',{d,'fill-rule':'evenodd',fill:'#28775e',stroke:'#102d32','stroke-width':.18}),node('path',{d,'fill-rule':'evenodd',fill:aboveBoard?'#ffffff':'#000000',opacity:aboveBoard?.06:.3,'pointer-events':'none'}),node('title',{},`${P.state.subBoard?(spec.id==='sub'?'副板':'主板')+' ':''}PCB ${G.label(b)}${cuts.length?` · ${cuts.length} 個撈空區`:''}`));
      boardFaces.push({depth:1e6,node:g});boardClip=d;}
    const PTFE3='#f2f0ea';
    const N=24,ring=(cx,cy,r,z)=>Array.from({length:N},(_,i)=>project(cx+r*Math.cos(2*Math.PI*i/N),cy+r*Math.sin(2*Math.PI*i/N),z));
    function disc(cx,cy,r,z,color,mount,id,label){const ps=ring(cx,cy,r,z);points.push(...ps);const g=node('g',id?{'data-component':id,class:'pcb-solid'}:{'pointer-events':'none'});g.append(node('polygon',{points:ps.map(p=>`${p.x},${p.y}`).join(' '),fill:color,stroke:id&&id===selected?'#fff':'#102d32','stroke-width':id&&id===selected?.4:.12}));if(id)g.append(node('title',{},label));(mount==='bottom'?bottomFaces:faces).push({depth:ps.reduce((s,p)=>s+p.depth,0)/N,node:g});}
    // Screw head as a shaded N-gon prism standing on the mounting face.
    function cylinder(cx,cy,r,z,height,color,id,label,mount){
      for(let i=0;i<N;i++){const a=2*Math.PI*i/N,a2=2*Math.PI*(i+1)/N,ps=[[a,z],[a2,z],[a2,z+height],[a,z+height]].map(([t,zz])=>project(cx+r*Math.cos(t),cy+r*Math.sin(t),zz));points.push(...ps);
        const g=node('g',{'data-component':id,class:'pcb-solid'}),pts=ps.map(p=>`${p.x},${p.y}`).join(' ');g.append(node('polygon',{points:pts,fill:color,stroke:color,'stroke-width':.05}),node('polygon',{points:pts,fill:'#000',opacity:.12+.28*(.5+.5*Math.cos((a+a2)/2+yaw)),'pointer-events':'none'}),node('title',{},label));
        (mount==='bottom'?bottomFaces:faces).push({depth:ps.reduce((s,p)=>s+p.depth,0)/4,node:g});}
      disc(cx,cy,r,mount==='bottom'?z:z+height,'#c3ccd5',mount,id,label);
    }
    for(const p of P.boardPlacements(P.state,spec.id)){
      const c=P.component(p.componentId);if(!c)continue;
      // Cutouts are holes in the slab; a dashed outline on the mounting face keeps them selectable.
      if(P.isCutout(c)){const z=P.boardGeom.cutoutRegion(p,c),mount=p.side||'top',zz=mount==='bottom'?-.03:b.thickness+.03,ps=P.boardGeom.points(z,10).map(([x,y])=>project(x,y,zz));
        const g=node('g',{'data-component':c.id,class:'pcb-solid pcb-cutout-3d'});g.append(node('polygon',{points:ps.map(q=>`${q.x},${q.y}`).join(' '),fill:'transparent',stroke:c.id===selected?'#ffffff':'#f08a7e','stroke-width':c.id===selected?.35:.22,'stroke-dasharray':'.8 .5'}),node('title',{},`${c.name}\n撈空區 ${p.width} × ${p.height} mm（貫穿）`));
        (mount==='bottom'?bottomFaces:faces).push({depth:-1e5,node:g});continue;}
      const model=P.connectorModel(c,b.thickness,{half:p.mate?'sub':'main'});
      if(model){
        // Each part is a convex solid: cull faces pointing away from the camera, then paint parts back to front.
        const mount=p.side||'top',t=b.thickness,mz=z=>mount==='bottom'?t-z:z,frame=P.connectorFrame(p,model),label=`${c.name}\n${c.packageSpec||c.type}\n佔位 ${p.width} × ${p.height} mm`;
        const W=(u,v,z)=>{const q=frame.map(u,v);return [q.x,q.y,mz(z)];},view=[Math.sin(yaw)*Math.sin(tilt),Math.cos(yaw)*Math.sin(tilt),Math.cos(tilt)];
        const solids=[],decals=[];
        for(const part of model.parts){
          if(part.type==='decal'){
            // Flat marking on a shell face: drawn only when its outward normal faces the camera, in list order.
            const ring=n=>Array.from({length:n},(_,i)=>2*Math.PI*i/n);
            const local=part.shape==='circle'?(part.plane==='front'?ring(24).map(a=>[part.cu+part.r*Math.cos(a),part.v,part.cz+part.r*Math.sin(a)]):ring(24).map(a=>[part.cu+part.r*Math.cos(a),part.cv+part.r*Math.sin(a),part.z])):part.plane==='front'||part.plane==='back'?[[part.u0,part.v,part.z0],[part.u1,part.v,part.z0],[part.u1,part.v,part.z1],[part.u0,part.v,part.z1]]:[[part.u0,part.v0,part.z],[part.u1,part.v0,part.z],[part.u1,part.v1,part.z],[part.u0,part.v1,part.z]];
            const o=frame.map(0,0),fwd=frame.map(0,-1),n=part.plane==='front'?[fwd.x-o.x,fwd.y-o.y,0]:part.plane==='back'?[o.x-fwd.x,o.y-fwd.y,0]:[0,0,mount==='bottom'?-1:1];
            if(n[0]*view[0]+n[1]*view[1]+n[2]*view[2]>1e-9)decals.push({zc:part.plane==='front'||part.plane==='back'?(part.z0+part.z1)/2:part.z,pts:local.map(q=>W(...q)),color:part.color,name:part.name,opacity:part.opacity??1});
            continue;
          }
          const faces3=[],add=(pts,color,shade,decal=false,line=false)=>faces3.push({pts,color,shade,decal,line});
          if(part.type==='box'){const {u0,u1,v0,v1,z0,z1}=part,V=[[u0,v0,z0],[u1,v0,z0],[u1,v1,z0],[u0,v1,z0],[u0,v0,z1],[u1,v0,z1],[u1,v1,z1],[u0,v1,z1]].map(q=>W(...q));
            [[0,3,2,1],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7]].forEach((idx,i)=>add(idx.map(k=>V[k]),part.color,[.4,.22,.38,.15,.3,0][i]));}
          else if(part.type==='hcyl'){const n=24,ang=i=>2*Math.PI*i/n,ring=(v,r=part.r)=>Array.from({length:n},(_,i)=>W(r*Math.cos(ang(i)),v,part.zc+r*Math.sin(ang(i))));
            const A=ring(part.v0),B=ring(part.v1);
            for(let i=0;i<n;i++){const j=(i+1)%n;add([A[i],A[j],B[j],B[i]],part.color,.06+.32*(.5-.5*Math.sin(ang(i+.5))));}
            add([...A].reverse(),part.color,.25);add(B,part.color,.15);
            add(ring(part.v1-.01,part.dielectric),'#f2f0ea',0,true);add(ring(part.v1-.02,part.pin),'#f0cf73',0,true);
            for(let v=part.v0-part.thread;v>part.v1+1e-6;v-=part.thread){const R=ring(v,part.r*1.003);for(let i=0;i<n;i++)add([R[i],R[(i+1)%n]],'#7a5c1e',0,true,{quad:i});}}
          else if(part.type==='vcyl'){const n=24,ang=i=>2*Math.PI*i/n,ring=(z,r)=>Array.from({length:n},(_,i)=>W(part.uc+r*Math.cos(ang(i)),part.vc+r*Math.sin(ang(i)),z));
            const A=ring(part.z0,part.r),B=ring(part.z1,part.r);
            for(let i=0;i<n;i++){const j=(i+1)%n;add([A[i],A[j],B[j],B[i]],part.color,.1+.28*(.5+.5*Math.cos(ang(i+.5)+yaw)));}
            add([...A].reverse(),part.color,.3);add(B,part.color,0);if(part.inner>0)add(ring(part.z1+.005,part.inner),'#2b3138',0,true);if(part.pin>0)add(ring(part.z1+.01,part.pin),'#f0cf73',0,true);}
          const all=faces3.filter(f=>!f.line).flatMap(f=>f.pts),centre=[0,1,2].map(k=>all.reduce((sum,q)=>sum+q[k],0)/all.length);
          const facing=pts=>{const [a,b2,c2]=pts,u=[0,1,2].map(k=>b2[k]-a[k]),w=[0,1,2].map(k=>c2[k]-a[k]),nrm=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],mid=[0,1,2].map(k=>pts.reduce((sum,q)=>sum+q[k],0)/pts.length);
            const out=nrm[0]*(mid[0]-centre[0])+nrm[1]*(mid[1]-centre[1])+nrm[2]*(mid[2]-centre[2]);return Math.sign(out||1)*(nrm[0]*view[0]+nrm[1]*view[1]+nrm[2]*view[2])>1e-9;};
          const sideVisible=faces3.filter(f=>!f.decal&&f.pts.length===4).map(f=>facing(f.pts));
          const shown=faces3.filter(f=>f.line?sideVisible[f.line.quad]:facing(f.pts));
          const projected=all.map(q=>project(...q));points.push(...projected);
          solids.push({zc:part.type==='hcyl'?part.zc:part.type==='pad'?part.z:(part.z0+part.z1)/2,depth:projected.reduce((sum,q)=>sum+q.depth,0)/projected.length,shown,name:part.name,opacity:part.opacity??1});
        }
        for(const top of [true,false]){
          const mine=solids.filter(sd=>sd.shown.length&&(mz(sd.zc)>=t/2-1e-6)===top).sort((a,q)=>a.depth-q.depth),myDecals=decals.filter(d=>(mz(d.zc)>=t/2-1e-6)===top);if(!mine.length)continue;
          const g=node('g',{'data-component':c.id,class:'pcb-solid pcb-connector-3d'});
          for(const sd of mine)for(const f of [...sd.shown.filter(f=>!f.decal),...sd.shown.filter(f=>f.decal)]){
            const pts=f.pts.map(q=>project(...q)),poly=pts.map(q=>`${q.x},${q.y}`).join(' ');
            if(f.line){g.append(node('line',{x1:pts[0].x,y1:pts[0].y,x2:pts[1].x,y2:pts[1].y,stroke:f.color,'stroke-width':.05,'pointer-events':'none'}));continue;}
            g.append(node('polygon',{points:poly,fill:f.color,'fill-opacity':sd.opacity,stroke:c.id===selected?'#fff':f.decal?'none':'#3d2f10','stroke-opacity':Math.max(.3,sd.opacity),'stroke-width':c.id===selected?.2:.035}));
            if(f.shade)g.append(node('polygon',{points:poly,fill:'#000',opacity:f.shade*sd.opacity,'pointer-events':'none'}));
          }
          for(const d of myDecals){const pts=d.pts.map(q=>project(...q));g.append(node('polygon',{points:pts.map(q=>`${q.x},${q.y}`).join(' '),fill:d.color,'fill-opacity':d.opacity,stroke:'none','pointer-events':'none'}));}
          g.append(node('title',{},label));
          let depth=mine.reduce((sum,sd)=>sum+sd.depth,0)/mine.length;
          // A shield can must paint after the parts it encloses (their tops sit under its lid).
          if(model.kind==='shield'){const chk=P.shieldCheck(),entry=chk.shields.find(e=>e.shieldId===c.id);
            for(const q of P.boardPlacements(P.state,spec.id)){const qc=P.component(q.componentId);if(!qc||!chk.isInside(c.id,qc.id)||(qc.icThickness||0)>entry.innerHeight+1e-9)continue; // too-tall parts are left to poke through the lid
const qw=q.rotation%180?q.height:q.width,qh=q.rotation%180?q.width:q.height,zt=mount==='bottom'?-(qc.icThickness||0):b.thickness+(qc.icThickness||0);for(const [cx,cy] of [[q.x,q.y],[q.x+qw,q.y],[q.x,q.y+qh],[q.x+qw,q.y+qh]])depth=Math.max(depth,project(cx,cy,zt).depth+.01);}}
          (top?faces:bottomFaces).push({depth,node:g});
        }
        continue;
      }
      if(P.isScrewHole(c)){const cx=p.x+p.width/2,cy=p.y+p.height/2,mount=p.side||'top',label=`${c.name}\n${P.packageLabel(c)} · 墊 Ø${c.padDiameter} mm\n螺絲頭高 ${c.icThickness} mm`;
        for(const face of ['top','bottom']){const z=face==='top'?b.thickness+.01:-.01;disc(cx,cy,c.padDiameter/2,z,c.plated?'#c9a64a':'#1d4a3d',face,null);if(face!==mount)disc(cx,cy,c.holeDiameter/2,face==='top'?z+.005:z-.005,'#05100d',face,null);}
        cylinder(cx,cy,c.padDiameter*.45,mount==='bottom'?-c.icThickness-.01:b.thickness+.01,c.icThickness,'#8f9ba7',c.id,label,mount);continue;}
      const geometry=P.icGeometry(c),body=P.icRect(geometry.body,c,p.rotation),label=`${c.name}\n${c.icPackage==='Custom'?(c.packageSpec||'自訂'):c.icPackage}${['SOT','TQFP'].includes(c.icPackage)?' · '+c.icPinCount+' pins':''}\n${c.icWidth} × ${c.icHeight} × ${c.icThickness} mm`;
      const mount=p.side||'top',z=mount==='bottom'?-c.icThickness:b.thickness;
      const heat=thermalOn?thermalResult():null,partHeat=heat?.result.totalW>0?heat.result.parts.find(x=>x.id===c.id):null;
      box(p.x+body.x,p.y+body.y,body.w,body.h,z,c.icThickness,partHeat?heatColor(heat.result,partHeat.dtMax):'#111111',c.id,partHeat?`${label}\n發熱評估：${partHeat.tMax.toFixed(1)} °C · ${partHeat.power.toFixed(2)} W`:label,false,mount);
      if(P.hasHeatsink(c)){const base=Math.min(1,c.heatsinkHeightMm*.2),finH=c.heatsinkHeightMm-base,fins=Math.max(3,Math.round(body.w/1.6)),pitch=body.w/fins,t=Math.min(.5,pitch*.45),hsLabel=`${c.name} 散熱片\nθsa ${c.heatsinkThetaSa} °C/W · θcs ${c.heatsinkThetaCs} °C/W · 高 ${c.heatsinkHeightMm} mm`;
        const zb=mount==='bottom'?z-base:z+c.icThickness;box(p.x+body.x,p.y+body.y,body.w,body.h,zb,base,'#aeb8c3',c.id,hsLabel,true,mount);
        for(let k=0;k<fins;k++){const fx=p.x+body.x+k*pitch+(pitch-t)/2;box(fx,p.y+body.y,t,body.h,mount==='bottom'?zb-finH:zb+base,finH,'#c9d1da',c.id,hsLabel,true,mount);}}
      geometry.pads.forEach((pad,index)=>{const r=P.icRect(pad,c,p.rotation);const leadHeight=Math.min(.25,c.icThickness*.35);box(p.x+r.x,p.y+r.y,r.w,r.h,mount==='bottom'?-leadHeight:b.thickness,leadHeight,'#bbc3cc',c.id,`${c.name} · ${c.icPackage} lead ${index+1}`,true,mount);});
    }
    // Imported layout parts (ODB++) on the main board: bounding boxes with their (or estimated) heights.
    if(spec.id==='main'&&P.state.layout){const heat=thermalOn?thermalResult():null,byId=heat?.result.totalW>0?new Map(heat.result.parts.filter(x=>x.layout).map(x=>[x.id,x])):null;
      for(const lp of P.state.layout.parts){const id='L:'+lp.id;if(fast&&!keepWhileMoving(lp,id)){points.push(project(lp.x,lp.y,0),project(lp.x+lp.w,lp.y+lp.h,0));continue;}const h=P.layoutPartHeight(lp),mount=lp.side,ph=byId?.get(id),label=`${lp.refdes}${lp.part?' · '+lp.part:''}${lp.pkg?' · '+lp.pkg:''}\n${lp.powerW>0?`功耗 ${lp.powerW} W`:'功耗未設定'}${ph?` · ${ph.tMax.toFixed(1)} °C`:''}`;
        box(lp.x,lp.y,Math.max(lp.w,.05),Math.max(lp.h,.05),mount==='bottom'?-h:b.thickness,Math.max(h,.02),ph?heatColor(heat.result,ph.dtMax):lp.powerW>0?'#6b4220':'#23282f',id,label,false,mount);
        // Heat sink drawn on top of the part body (base plate + fins), like a page-1 component's.
        if(P.layoutHasHeatsink(lp)){const H=lp.heatsinkHeightMm,base=Math.min(1,H*.2),finH=H-base,bw=Math.max(lp.w,.05),fins=Math.max(3,Math.round(bw/1.6)),pitch=bw/fins,t=Math.min(.5,pitch*.45),hsLabel=`${lp.refdes} 散熱片\nθsa ${lp.heatsinkThetaSa} °C/W · θcs ${lp.heatsinkThetaCs} °C/W · 高 ${H} mm`,zb=mount==='bottom'?-h-base:b.thickness+h;
          box(lp.x,lp.y,bw,Math.max(lp.h,.05),zb,base,'#aeb8c3',id,hsLabel,true,mount);
          if(!fast||fins<=40)for(let k=0;k<fins;k++)box(lp.x+k*pitch+(pitch-t)/2,lp.y,t,Math.max(lp.h,.05),mount==='bottom'?zb-finH:zb+base,finH,'#c9d1da',id,hsLabel,true,mount);}}}
    spec.clip=boardClip;
    }
    {const {project,faces,bottomFaces,board:b}=specs[0],mainPl=P.boardPlacements(P.state,'main');
    if($('show-ratsnest').checked)for(const e of P.state.connections){const a=mainPl.find(p=>p.componentId===e.source.componentId),c=mainPl.find(p=>p.componentId===e.target.componentId);if(!a||!c)continue;const sa=P.placement.size(a),sc=P.placement.size(c),v=project(a.x+sa.w/2,a.y+sa.h/2,a.side==='bottom'?-P.component(a.componentId).icThickness-.1:b.thickness+P.component(a.componentId).icThickness+.1),w=project(c.x+sc.w/2,c.y+sc.h/2,c.side==='bottom'?-P.component(c.componentId).icThickness-.1:b.thickness+P.component(c.componentId).icThickness+.1);((a.side||'top')==='bottom'&&(c.side||'top')==='bottom'?bottomFaces:faces).push({depth:(v.depth+w.depth)/2,node:node('line',{x1:v.x,y1:v.y,x2:w.x,y2:w.y,stroke:P.interfaceColors[e.interfaceType]||'#ccc','stroke-width':.25,'stroke-dasharray':'1 1','pointer-events':'none'})});}
    }
    // Paint order: each board's far side, the board, its near side. Between two stacked boards the facing sides
    // share one depth-sorted layer.
    const above=Math.cos(tilt)>=0,ordered=[...specs].sort((a,c)=>above?a.z0-c.z0:c.z0-a.z0),layers=[];
    ordered.forEach((spec,i)=>{const far=above?spec.bottomFaces:spec.faces,near=above?spec.faces:spec.bottomFaces;
      if(i===0){if(far.length)layers.push({name:'far-components',items:far});}else{const prev=layers.at(-1);prev.items=[...prev.items,...far];prev.name='between-boards';}
      layers.push({name:'board',items:spec.boardFaces,spec},{name:'components',items:near});});
    const heat=thermalOn?thermalResult():null;
    for(const {name,items,spec} of layers){
      const layer=node('g',{'data-layer':name,...(spec&&specs.length>1?{'data-board':spec.id}:{})});
      items.sort((a,b)=>a.depth-b.depth);for(const f of items)layer.append(f.node);
      svg.append(layer);
      if(!spec)continue;
      const b=spec.board,project=spec.project;
      if(thermalOn){const {result,images}=heat,image=images?.[spec.id];
        if(image&&result.totalW>0){const z=above?b.thickness+.02:-.02,o=project(0,0,z),ex=project(1,0,z),ey=project(0,1,z);
          const clipId='pcb3d-clip-'+spec.id;const defs=node('defs',{});const cp=node('clipPath',{id:clipId});cp.append(node('path',{d:spec.clip,'clip-rule':'evenodd'}));defs.append(cp);svg.append(defs);
          const holder=node('g',{'clip-path':`url(#${clipId})`,'data-layer':'thermal-map-clip','pointer-events':'none'});svg.append(holder);
          holder.append(node('image',{href:image,x:0,y:0,width:b.width,height:b.height,preserveAspectRatio:'none',opacity:.9,'pointer-events':'none','data-layer':'thermal-map',transform:`matrix(${ex.x-o.x} ${ex.y-o.y} ${ey.x-o.x} ${ey.y-o.y} ${o.x} ${o.y})`,style:'image-rendering:auto'}));}
      }
      const keepouts=node('g',{'data-layer':'keepouts','pointer-events':'none'}),face=above?'top':'bottom',z=above?b.thickness+.03:-.03;
      for(const placement of P.boardPlacements(P.state,spec.id))for(const area of P.boardRules.zones(placement,P.component(placement.componentId)).filter(a=>a.side===face)){
        const corners=P.boardGeom.points(area,6).map(([x,y])=>project(x,y,z)),tone={same:'#f5b85b',opposite:'#d68df1',cutout:'#f08a7e',cable:'#5fc8e8'}[area.kind]||'#d68df1';
        const poly=node('polygon',{points:corners.map(p=>`${p.x},${p.y}`).join(' '),fill:tone,'fill-opacity':.12,stroke:tone,'stroke-width':.3,'stroke-dasharray':'1 .8'});keepouts.append(poly);
      }
      if(keepouts.childNodes.length)svg.append(keepouts);
    }
    // B2B pin-1 tags: drawn on top of everything so pin 1 stays visible between stacked boards.
    {const tags=node('g',{'data-layer':'b2b-p1','pointer-events':'none'});
      for(const spec of specs)for(const p of P.boardPlacements(P.state,spec.id)){const c=P.component(p.componentId);if(!P.isB2B(c))continue;const at=P.b2bPin1At(c,p),mount=p.side||'top',z=mount==='bottom'?-(c.icThickness+.15):spec.board.thickness+c.icThickness+.15,q=spec.project(at.x,at.y,z),txt=`${c.name} P1`,w=txt.length*.62+1.4,up=mount==='bottom'?3.2:-3.2;
        tags.append(node('line',{x1:q.x,y1:q.y,x2:q.x,y2:q.y+up,stroke:'#ff8f8f','stroke-width':.12}),node('circle',{cx:q.x,cy:q.y,r:.42,fill:'#e5484d',stroke:'#fff','stroke-width':.1}),node('rect',{x:q.x-w/2,y:q.y+up-(up<0?1.6:0),width:w,height:1.6,rx:.4,fill:'#7f1d1d',stroke:'#ffb4b4','stroke-width':.08}),node('text',{x:q.x,y:q.y+up+(up<0?-.45:1.15),'text-anchor':'middle','font-size':1.05,'font-weight':700,fill:'#fff'},txt));}
      if(tags.childNodes.length)svg.append(tags);}
    if(thermalOn){const {result}=heat,face=above?'top':'bottom',labels=node('g',{'data-layer':'thermal-labels','pointer-events':'none'});
      // In a stack, parts on the facing sides that sit under the other board are hidden from view: no label.
      const hidden=p=>{if(!sb||!chk)return false;const own=p.board||'main',facing=own==='main'?chk.faceMain:chk.faceSub;if(p.side!==facing)return false;const other=own==='main'?{...P.boardGeom.region(sb),x:off.x,y:off.y}:P.boardGeom.region(P.state.board),dx=own==='main'?0:off.x,dy=own==='main'?0:off.y;return P.boardGeom.inRound(other,p.x+dx,p.y+dy,0);};
      if(result.totalW>0)result.parts.filter(p=>p.power>0&&p.side===face&&!hidden(p)).forEach((p,i)=>{const spec=specs.find(x=>x.id===(p.board||'main'))||specs[0],c=p.layout?null:P.component(p.id),lp=p.layout?P.state.layout?.parts.find(x=>'L:'+x.id===p.id):null,h=(lp?P.layoutPartHeight(lp):c?.icThickness||1)+.6,q=spec.project(p.x,p.y,face==='top'?spec.board.thickness+h:-h),over=p.tMax>P.thermalScale.max,txt=`${p.tMax.toFixed(1)}°C${over?' 超溫':''}`,w=txt.length*.95+1.2;
        labels.append(node('rect',{x:q.x-w/2,y:q.y-1.5,width:w,height:2.1,rx:.5,fill:over?'#a21caf':i===0?'#b4231d':'#10161ecc',stroke:'#fff','stroke-width':.08}),node('text',{x:q.x,y:q.y,'text-anchor':'middle','font-size':1.45,'font-weight':700,fill:'#fff'},txt));});
      if(labels.childNodes.length)svg.append(labels);}
    const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y)),w=(maxX-minX+14)/zoom,h=(maxY-minY+14)/zoom;
    svg.setAttribute('viewBox',`${(minX+maxX-w)/2} ${(minY+maxY-h)/2} ${w} ${h}`);
  }
  function view(is3d){svg.toggleAttribute('hidden',!is3d);$('pcb-canvas').toggleAttribute('hidden',is3d);$('view-3d').setAttribute('aria-pressed',String(is3d));$('view-top').setAttribute('aria-pressed',String(!is3d));if(is3d)render();}
  $('view-3d').onclick=()=>view(true);$('view-top').onclick=()=>view(false);
  $('look-bottom').onclick=()=>{tilt=Math.PI-1.05;view(true);};
  $('reset-3d').onclick=()=>{yaw=-.55;tilt=1.05;zoom=1;render();};
  $('thermal-toggle').onclick=()=>{thermalOn=!thermalOn;$('thermal-toggle').setAttribute('aria-pressed',String(thermalOn));$('thermal-toggle').textContent=thermalOn?'關閉發熱評估':'啟動發熱評估';if(thermalOn)view(true);else render();thermalPanel();};
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();gesture={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,id:e.target.closest('[data-component]')?.dataset.component};svg.setPointerCapture?.(e.pointerId);svg.focus();});
  svg.addEventListener('pointermove',e=>{if(!gesture)return;yaw+=(e.clientX-gesture.x)*.01;tilt=Math.max(-Math.PI,Math.min(Math.PI,tilt+(e.clientY-gesture.y)*.01));gesture.x=e.clientX;gesture.y=e.clientY;if(!fast&&P.state.layout?.parts.length&&Math.hypot(e.clientX-gesture.startX,e.clientY-gesture.startY)>=4)fast=true;if(fast)schedule();else render();});
  svg.addEventListener('pointerup',e=>{const g=gesture;gesture=null;settle();if(g&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)<4&&g.id){if(g.id.startsWith('L:'))P.layoutUI?.select(g.id.slice(2));else{P.layoutUI?.select?.(null,{reveal:false});P.placement.select(g.id);}}});
  for(const event of ['pointercancel','lostpointercapture'])svg.addEventListener(event,()=>{gesture=null;settle();});
  svg.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.4,Math.min(4,zoom*Math.exp(-e.deltaY*.001)));if(P.state.layout?.parts.length){fast=true;schedule();clearTimeout(wheelTimer);wheelTimer=setTimeout(settle,180);}else render();},{passive:false});
  svg.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')yaw-=.1;if(e.key==='ArrowRight')yaw+=.1;if(e.key==='ArrowUp')tilt=Math.min(Math.PI,tilt+.1);if(e.key==='ArrowDown')tilt=Math.max(-Math.PI,tilt-.1);if(e.key==='+'||e.key==='=')zoom=Math.min(4,zoom*1.1);if(e.key==='-')zoom=Math.max(.4,zoom/1.1);render();});
  P.subscribe(({type})=>{if(['tab','clear','project-load','remove'].includes(type))gesture=null;if(thermalOn&&P.ui.tab==='placement'&&!['selection','tab','warning','mode'].includes(type)){render();thermalPanel();}});
  P.pcb3d={render,interactive:()=>fast,project:projectWorld,thermal:()=>thermalOn?thermalResult().result:null,thermalPanel};
})(window.Planner);
