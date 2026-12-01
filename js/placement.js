(function(P){
  'use strict';
  const $=id=>document.getElementById(id),svg=$('pcb-canvas'),NS='http://www.w3.org/2000/svg';
  let selected=null,drag=null,margin=5;const boardDraft=new Set();
  for(const key of ['width','height','thickness','radius','shape'])$('board-'+key).addEventListener(key==='shape'?'change':'input',()=>{boardDraft.add(key);if(key==='shape'||key==='width')syncShapeFields();});
  // Circle boards use one diameter (width = height); the corner radius only applies to rounded rectangles.
  function syncShapeFields(){const shape=$('board-shape').value;$('board-width-label').textContent=shape==='circle'?'直徑 Ø mm':'板寬 mm';$('board-height-field').hidden=shape==='circle';$('board-radius-field').hidden=shape!=='round';if(shape==='circle')$('board-height').value=$('board-width').value;}
  const side=p=>p.side||'top';
  const activeSide=()=>$('placement-side').value;
  const find=id=>P.state.placements.find(p=>p.componentId===id);
  const size=p=>p.rotation%180?{w:p.height,h:p.width}:{w:p.width,h:p.height};
  function node(tag,attrs={},text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;}
  function clamp(p){const {w,h}=size(p);p.x=Math.max(0,Math.min(p.x,P.state.board.width-w));p.y=Math.max(0,Math.min(p.y,P.state.board.height-h));}
  function reject(message){$('placement-rule-warning').textContent='無法擺放：'+message;return false;}
  function commit(p,changes){const next={...p,...changes};clamp(next);const error=P.boardRules.valid(next);if(error)return reject(error);Object.assign(p,next);$('placement-rule-warning').textContent='';changed();return true;}
  function changed(){P.notify('placement-update');}
  function cancelPlacement(id){
    if(!find(id))return;
    if(drag?.p.componentId===id)drag=null;
    P.state.placements=P.state.placements.filter(p=>p.componentId!==id);
    if(selected===id)selected=null;
    $('placement-rule-warning').textContent='';
    changed();
  }
  function place(id){if(find(id)||!P.component(id))return;const c=P.component(id);if(c.icWidth>P.state.board.width||c.icHeight>P.state.board.height){$('placement-message').textContent=`${c.name} 的 IC 尺寸超出電路板，請增加板尺寸。`;return;}const n=P.state.placements.length,p={id:P.uuid(),componentId:id,x:4+(n%8)*18,y:4+Math.floor(n/8)*18,width:P.component(id).icWidth,height:P.component(id).icHeight,rotation:0,side:activeSide()};clamp(p);const position=P.boardRules.findSpace(p);if(!position)return reject('此面沒有足以容納 IC 且符合 Keep Out 的位置。');P.state.placements.push(position);$('placement-rule-warning').textContent='';selected=id;if(P.isEdgeMount(c))snapToEdge(position);changed();}
  function showPlacement(id){const p=find(id);if(!p)return;selected=id;$('placement-side').value=side(p);$('view-top').click();render();}
  function assignSide(id,face){
    if(!['top','bottom'].includes(face))return;
    const p=find(id);
    if(p){if(!commit(p,{side:face}))return;selected=id;$('placement-side').value=face;render();}
    else {const previous=activeSide();$('placement-side').value=face;place(id);if(!find(id))$('placement-side').value=previous;}
    if(find(id))showPlacement(id);
  }
  // Edge-mount (side-launch) connectors must sit flush with a board edge.
  // The barrel points out of the edge selected by rotation: 0° top, 90° right, 180° bottom, 270° left.
  function edgeGap(p){const s=size(p);return P.boardGeom.edgeGap(P.state.board,{x:p.x,y:p.y,w:s.w,h:s.h},(p.rotation/90)%4);}
  function edgeAngle(p){const s=size(p);return P.boardGeom.edgeAngle(P.state.board,{x:p.x,y:p.y,w:s.w,h:s.h},(p.rotation/90)%4);}
  // On curved outlines the mouth is moved onto the straight part of the edge (a circle: the tangent point),
  // so the connector axis stays normal to the outline.
  function snapToEdge(p){const c=P.component(p.componentId),b=P.state.board,s=size(p),W=c.icWidth,L=c.icHeight,r=P.boardGeom.radius(b),along=(t,len)=>Math.max(Math.min(r,len/2),Math.min(t,len-Math.min(r,len/2))),cx=along(p.x+s.w/2,b.width),cy=along(p.y+s.h/2,b.height),B=(dir,t)=>P.boardGeom.boundary(b,dir,t);
    const options=[{rotation:0,x:cx-W/2,y:B(0,cx),d:p.y+s.h/2},{rotation:90,x:B(1,cy)-L,y:cy-W/2,d:b.width-(p.x+s.w/2)},{rotation:180,x:cx-W/2,y:B(2,cx)-L,d:b.height-(p.y+s.h/2)},{rotation:270,x:B(3,cy),y:cy-W/2,d:p.x+s.w/2}].sort((a,q)=>a.d-q.d);
    for(const o of options)if(commit(p,{rotation:o.rotation,x:o.x,y:o.y})){$('placement-rule-warning').textContent='';return true;}return reject('最近板邊皆被其他元件或 Keep Out 佔用，請手動調整。');}
  P.edgeMountIssues=(state=P.state)=>state.placements.filter(p=>P.isEdgeMount(state.components.find(c=>c.id===p.componentId))).map(p=>{const name=state.components.find(c=>c.id===p.componentId).name;return Math.abs(edgeGap(p))>0.05?name:edgeAngle(p)>20?`${name}（開口未垂直於圓弧板邊，偏 ${Math.round(edgeAngle(p))}°）`:null;}).filter(Boolean);
  function overlaps(a,b){const x=size(a),y=size(b);return a.x<b.x+y.w&&a.x+x.w>b.x&&a.y<b.y+y.h&&a.y+x.h>b.y;}
  function render(){
    const board=P.state.board;for(const key of ['width','height','thickness'])if(!boardDraft.has(key))$('board-'+key).value=board[key];if(!boardDraft.has('shape'))$('board-shape').value=board.shape||'rect';if(!boardDraft.has('radius'))$('board-radius').value=board.cornerRadius||0;syncShapeFields();P.pcb3d.render(selected);
    const cuts=P.boardGeom.cutouts(),outline=P.boardGeom.path(P.boardGeom.region(board))+cuts.map(z=>P.boardGeom.path(z)).join('');$('pcb-board').setAttribute('d',outline);$('pcb-clip-path').setAttribute('d',outline);
    const partHeight=c=>P.isCutout(c)?0:(c?.icThickness||0)+(P.hasHeatsink?.(c)?c.heatsinkHeightMm:0),highest=face=>Math.max(0,...P.state.placements.filter(p=>side(p)===face).map(p=>partHeight(P.component(p.componentId))));
    const top=highest('top'),bottom=highest('bottom');$('height-summary').textContent=`Top 最高 IC：${top} mm · Bottom 最高 IC：${bottom} mm · 整體高度：${Number((board.thickness+top+bottom).toFixed(3))} mm`;
    // Edge-launch connectors overhang the board: widen the view so their barrels stay visible.
    margin=Math.max(5,...P.state.placements.map(p=>(P.connectorModel(P.component(p.componentId),board.thickness)?.overhang||0)+2));
    svg.setAttribute('viewBox',`${-margin} ${-margin} ${board.width+2*margin} ${board.height+2*margin}`);
    for(const id of ['pcb-board','pcb-dots']){ $(id).setAttribute('width',board.width);$(id).setAttribute('height',board.height); }
    const keepouts=$('pcb-keepouts');keepouts.replaceChildren();for(const p of P.state.placements){const c=P.component(p.componentId);for(const z of P.boardRules.zones(p,c).filter(z=>z.side===activeSide())){const r=node('path',{d:P.boardGeom.path(z),class:'pcb-keepout '+z.kind,'pointer-events':'none'});r.append(node('title',{},`${c.name} · ${{same:'同面 Keep Out',opposite:'背面 Keep Out',cutout:'撈空區禁佈間距',cable:'排線／線材插入空間'}[z.kind]}`));keepouts.append(r);}}
    const parts=$('pcb-parts'),nets=$('pcb-nets');parts.replaceChildren();nets.replaceChildren();
    const shieldCheck=P.shieldCheck(),isShieldId=id=>P.isShield(P.component(id)),coveredOk=(a,b)=>isShieldId(b.componentId)&&shieldCheck.isInside(b.componentId,a.componentId)||isShieldId(a.componentId)&&shieldCheck.isInside(a.componentId,b.componentId);
    const isCutoutId=id=>P.isCutout(P.component(id)),collisions=new Set();for(const a of P.state.placements)for(const b of P.state.placements)if(a!==b&&!isCutoutId(a.componentId)&&!isCutoutId(b.componentId)&&side(a)===side(b)&&overlaps(a,b)&&!coveredOk(a,b))collisions.add(a.componentId);
    if($('show-ratsnest').checked)for(const e of P.state.connections){const a=find(e.source.componentId),b=find(e.target.componentId);if(!a||!b||side(a)!==activeSide()||side(b)!==activeSide())continue;const x=size(a),y=size(b);const l=node('line',{x1:a.x+x.w/2,y1:a.y+x.h/2,x2:b.x+y.w/2,y2:b.y+y.h/2,stroke:P.interfaceColors[e.interfaceType]||'#aaa','stroke-width':.25,'stroke-dasharray':'1 1'});l.append(node('title',{},e.label||e.interfaceType));nets.append(l);}
    const holeMarks=(c,cx,cy)=>[node('circle',{cx,cy,r:c.padDiameter/2,fill:c.plated?'#c9a64a':'#1d4a3d',stroke:'#e4e9ee','stroke-width':.25,class:'pcb-hole-pad'}),node('circle',{cx,cy,r:c.holeDiameter/2,fill:'#05100d',stroke:'#7f9a90','stroke-width':.15,class:'pcb-hole-drill'})];
    // Shield cans are drawn last so they cover the parts they enclose.
    for(const p of [...P.state.placements].sort((a,b)=>isShieldId(a.componentId)-isShieldId(b.componentId))){const c=P.component(p.componentId);
      // Screw holes go through the board: show them (not draggable) on the opposite face too.
      if(c&&P.isScrewHole(c)&&side(p)!==activeSide()){const through=node('g',{class:'pcb-hole-through',opacity:.75,'pointer-events':'none'});through.append(...holeMarks(c,p.x+p.width/2,p.y+p.height/2),node('title',{},`${c.name}（貫穿孔，螺絲頭在 ${side(p).toUpperCase()} 面）`));parts.append(through);continue;}
      // Cutouts are holes in the board path; draw a selectable outline (the opposite face shows it read-only).
      if(c&&P.isCutout(c)){const z=P.boardGeom.cutoutRegion(p,c),own=side(p)===activeSide(),g=node('g',own?{'data-component':c.id,tabindex:0,role:'button','aria-label':`${c.name} · ${p.x}, ${p.y} mm`,class:'pcb-chip pcb-cutout'+(selected===c.id?' selected':'')}:{class:'pcb-cutout-through','pointer-events':'none'});
        g.append(node('path',{d:P.boardGeom.path(z),fill:'transparent',stroke:selected===c.id&&own?'#ffffff':'#f08a7e','stroke-width':own?.3:.2,'stroke-dasharray':'.8 .5',class:'pcb-cutout-edge'}),node('text',{x:z.x+z.w/2,y:z.y+z.h/2+.4,'text-anchor':'middle','font-size':Math.min(1.4,z.w/Math.max(c.name.length*.7,1)),fill:'#f6b0a6','pointer-events':'none'},c.name),node('title',{},`${c.name}\n撈空區 ${p.width} × ${p.height} mm · ${(P.cutoutShapes.find(x=>x[0]===c.cutoutShape)||[])[1]||''}${c.cutoutShape==='round'?' R'+z.r:''}\n貫穿板子：Top／Bottom 同位置皆禁佈，元件須距孔邊 ≥ ${c.cutoutClearance} mm`));parts.append(g);continue;}
      const model=c&&P.connectorModel(c,board.thickness);
      if(model){
        const mount=side(p),face=activeSide(),t=board.thickness,mz=z=>mount==='bottom'?t-z:z,frame=P.connectorFrame(p,model),s=size(p);
        // Front-face decals are vertical (not visible from above); top decals render as flat rects.
        const span=part=>{if(part.type==='decal'){const z=mz(part.z??part.z1);return [z,z];}const a=mz(part.type==='pad'?part.z:part.type==='hcyl'?part.zc-part.r:part.z0),b=mz(part.type==='pad'?part.z:part.type==='hcyl'?part.zc+part.r:part.z1);return [Math.min(a,b),Math.max(a,b)];};
        const visible=model.parts.filter(part=>{if(part.type==='decal'&&part.plane!=='top')return false;const [lo,hi]=span(part);return part.type==='pad'||part.type==='decal'?(face==='top'?hi>=t-1e-9:lo<=1e-9):(face==='top'?hi>t/2:lo<t/2);})
          .sort((a,b)=>(a.type==='pad'?-1:0)-(b.type==='pad'?-1:0)||(face==='top'?span(a)[1]-span(b)[1]:span(b)[0]-span(a)[0]));
        if(!visible.length)continue;
        const own=mount===face,g=node('g',own?{'data-component':c.id,tabindex:0,role:'button','aria-label':`${c.name} · ${p.x}, ${p.y} mm`,class:'pcb-chip pcb-connector'+(selected===c.id?' selected':'')+(collisions.has(c.id)?' collision':'')}:{class:'pcb-connector-through',opacity:.55,'pointer-events':'none'});
        const inner=node('g',{transform:`translate(${frame.origin.x} ${frame.origin.y}) rotate(${frame.rot})`});
        for(const part of visible){
          const op=part.opacity??1,op2=c&&P.isShield(c)&&!c.shieldSeeThrough?Math.min(op,.82):op; // 2D lid keeps the enclosed parts faintly visible
          if(part.type==='decal'&&part.shape==='circle')inner.append(node('circle',{cx:part.cu,cy:part.cv,r:part.r,fill:part.color,opacity:op2,class:'pcb-connector-decal'}));
          else if(part.type==='decal')inner.append(node('rect',{x:part.u0,y:Math.min(part.v0,part.v1),width:part.u1-part.u0,height:Math.abs(part.v1-part.v0),fill:part.color,opacity:op2,class:'pcb-connector-decal'}));
          else if(part.type==='pad'||part.type==='box')inner.append(node('rect',{x:part.u0,y:Math.min(part.v0,part.v1),width:part.u1-part.u0,height:Math.abs(part.v1-part.v0),fill:part.color,opacity:part.type==='pad'?.85:op2,stroke:part.type==='pad'?'none':'#4a3a12','stroke-width':.05,class:'pcb-connector-'+part.type}));
          else if(part.type==='hcyl'){const y0=Math.min(part.v0,part.v1),len=Math.abs(part.v1-part.v0);inner.append(node('rect',{x:-part.r,y:y0,width:2*part.r,height:len,fill:part.color,stroke:'#4a3a12','stroke-width':.06,class:'pcb-connector-barrel'}));
            for(let v=y0+part.thread;v<y0+len-1e-6;v+=part.thread)inner.append(node('line',{x1:-part.r,y1:v,x2:part.r,y2:v,stroke:'#8a6a24','stroke-width':.07}));
            inner.append(node('rect',{x:-part.r*.45,y:y0,width:part.r*.3,height:len,fill:'#fff',opacity:.28}));}
          else if(part.type==='vcyl'){inner.append(node('circle',{cx:part.uc,cy:part.vc,r:part.r,fill:part.color,opacity:op2,stroke:'#59616a','stroke-width':.05,class:'pcb-connector-shell'}));if(part.inner>0)inner.append(node('circle',{cx:part.uc,cy:part.vc,r:part.inner,fill:'#2b3138'}));if(part.pin>0)inner.append(node('circle',{cx:part.uc,cy:part.vc,r:part.pin,fill:'#f0cf73'}));}
        }
        g.append(inner);
        if(own){if(selected===c.id)g.append(node('rect',{x:p.x,y:p.y,width:s.w,height:s.h,fill:'none',stroke:'#ffffff','stroke-width':.2,'stroke-dasharray':'.6 .4'}));
          g.append(node('text',{x:p.x+s.w/2,y:p.rotation===180?p.y-.8:p.y+s.h+1.5,'text-anchor':'middle','font-size':1.2,fill:'#eef4fa'},c.name),node('title',{},`${c.name}\n${c.packageSpec||c.type} · 佔位 ${p.width} × ${p.height} mm · ${p.rotation}°${model.origin==='edge'?'\n筒身朝向 '+['上','右','下','左'][(p.rotation/90)%4]+' 側板邊（旋轉可改變方向）':''}`));}
        else g.append(node('title',{},`${c.name}（${mount.toUpperCase()} 面元件，跨板部分）`));
        parts.append(g);continue;
      }
      if(!c||side(p)!==activeSide())continue;const {w,h}=size(p),g=node('g',{'data-component':c.id,transform:`translate(${p.x} ${p.y})`,tabindex:0,role:'button','aria-label':`${c.name} · ${p.x}, ${p.y} mm`,class:'pcb-chip'+(selected===c.id?' selected':'')+(collisions.has(c.id)?' collision':'')});
      const geometry=P.icGeometry(c),body=P.icRect(geometry.body,c,p.rotation);
      if(geometry.hole){g.append(...holeMarks(c,w/2,h/2),node('text',{x:w/2,y:h+1.6,'text-anchor':'middle','font-size':1.2,fill:'#dfe8ef'},`${c.name} · ${P.packageLabel(c)}`),node('title',{},`${c.name}\n${P.packageLabel(c)} · 墊 Ø${c.padDiameter} mm · 螺絲頭高 ${c.icThickness} mm\n貫穿孔：背面相同位置禁佈`));parts.append(g);continue;}
      for(const pad of geometry.pads){const r=P.icRect(pad,c,p.rotation);g.append(node('rect',{x:r.x,y:r.y,width:r.w,height:r.h,fill:'#c1cbd1',class:'pcb-lead'}));}
      g.append(node('rect',{x:body.x,y:body.y,width:body.w,height:body.h,rx:.6,fill:'#202b38',stroke:P.colors[c.category]||'#99aabb','stroke-width':.4}));
      // A pin marker and edge pads make the planning footprint distinct from a logical block.
      if(c.icPackage==='QFN')for(let i=1;i<=4;i++){g.append(node('rect',{x:-.8,y:h*i/5-.35,width:.8,height:.7,fill:'#c1cbd1'}),node('rect',{x:w,y:h*i/5-.35,width:.8,height:.7,fill:'#c1cbd1'}));}
      // Heat sink marker: fin stripes over the package in the top view.
      if(P.hasHeatsink(c)){const fins=Math.max(3,Math.round(w/1.4));for(let i=0;i<fins;i++)g.append(node('rect',{x:.4+i*(w-.8)/fins,y:.4,width:Math.max(.12,(w-.8)/fins*.35),height:h-.8,fill:'#c4ccd5',opacity:.55,'pointer-events':'none',class:'pcb-heatsink'}));}
      g.append(node('circle',{cx:1.3,cy:1.3,r:.45,fill:'#f5d17d'}),node('text',{x:w/2,y:h/2,'text-anchor':'middle','font-size':Math.min(2,w/Math.max(c.name.length*.6,1)),fill:'#eef4fa'},c.name),node('text',{x:w/2,y:h/2+2.5,'text-anchor':'middle','font-size':1.2,fill:'#a1b4c7'},`${p.width} × ${p.height} mm · ${p.rotation}°`),node('title',{},`${c.name}\n${c.partNumber||'虛擬 IC'} · ${c.icPackage==='Custom'?(c.packageSpec||'自訂'):c.icPackage}${['SOT','TQFP'].includes(c.icPackage)?' '+c.icPinCount+' PIN':''}\n${P.componentPorts(c.id).length} 個介面 Port（非實體腳位）`));parts.append(g);
    }
    $('placement-message').textContent=`PCB ${P.boardGeom.label(board)} · 面積 ${Number(P.boardGeom.netArea().toFixed(1))} mm²${cuts.length?`（已扣除 ${cuts.length} 個撈空區）`:''} · ${activeSide()==='top'?'Top 上表面':'Bottom 下表面'}（共用 Top 視角 XY 座標） · 已擺放 ${P.state.placements.length} / ${P.state.components.length} 顆 IC · ${collisions.size?collisions.size+' 顆元件重疊，請調整位置':'無元件重疊'} · 左上角為原點。虛擬尺寸供規劃使用。`;
    {const issues=shieldCheck.issues;if(issues.length)$('placement-message').textContent+=` · ⚠ 屏蔽罩：${issues.join('；')}`;for(const e of shieldCheck.shields)if(e.enclosed.length)$('placement-message').textContent+=` · 屏蔽罩「${e.name}」內含 ${e.enclosed.length} 顆元件（內部淨高 ${Math.max(0,e.innerHeight).toFixed(2)} mm）`;}
    {const edge=P.edgeMountIssues();if(edge.length)$('placement-message').textContent+=` · ⚠ 板邊接頭未貼齊板邊：${edge.join('、')}（選取後按「貼齊最近板邊」）`;}
    const inventory=$('inventory');inventory.replaceChildren();
    const table=document.createElement('table'),head=document.createElement('thead'),header=document.createElement('tr');
    for(const label of ['頁面 1 元件','封裝 / 尺寸 (mm)','目前狀態','選擇擺放面']){const th=document.createElement('th');th.scope='col';th.textContent=label;header.append(th);}head.append(header);table.append(head);
    const rows=document.createElement('tbody');
    for(const c of P.state.components){
      const p=find(c.id),row=document.createElement('tr');row.dataset.componentId=c.id;row.classList.toggle('selected',selected===c.id);
      const title=document.createElement('td'),name=document.createElement('button');name.className='inventory-select';name.textContent=c.name;name.disabled=!p;name.title=p?'選取並顯示此 IC':'請先選擇 TOP 或 Bottom';name.onclick=()=>showPlacement(c.id);title.append(name);row.append(title);
      const detail=document.createElement('td');detail.textContent=P.isCutout(c)?`撈空區 ${c.cutoutShape==='circle'?'Ø'+c.icWidth:c.icWidth+' × '+c.icHeight} · 貫穿`:P.isScrewHole(c)?`${P.packageLabel(c)} · 墊 Ø${c.padDiameter} · 頭高 ${c.icThickness}`:`${c.icPackage==='Custom'?(c.packageSpec||'自訂'):c.icPackage}${['SOT','TQFP'].includes(c.icPackage)?' '+c.icPinCount+' PIN':''} · ${c.icWidth} × ${c.icHeight} × ${c.icThickness}`;row.append(detail);
      const status=document.createElement('td');status.className='placement-side-status';status.textContent=p?side(p).toUpperCase():'未擺放';row.append(status);
      const actions=document.createElement('td');
      for(const face of ['top','bottom']){
        const button=document.createElement('button');button.dataset.placeSide=face;button.textContent=`放到 ${face==='top'?'TOP':'Bottom'}`;button.setAttribute('aria-label',`${c.name} 放到 ${face.toUpperCase()}`);button.setAttribute('aria-pressed',String(!!p&&side(p)===face));
        button.onclick=()=>assignSide(c.id,face);actions.append(button);
      }
      const cancel=document.createElement('button');cancel.dataset.cancelPlacement=c.id;cancel.textContent='取消擺放';cancel.disabled=!p;cancel.setAttribute('aria-label',`${c.name} 取消擺放`);cancel.title='將 IC 移回未擺放狀態';cancel.onclick=()=>cancelPlacement(c.id);actions.append(cancel);
      row.append(actions);rows.append(row);
    }
    table.append(rows);inventory.append(table);
    if(!P.state.components.length){const empty=document.createElement('p');empty.textContent='第一頁尚無元件，請先在 Architecture 新增元件。';inventory.append(empty);}
    $('inventory-count').textContent=` / TOP ${P.state.placements.filter(p=>side(p)==='top').length} · BOTTOM ${P.state.placements.filter(p=>side(p)==='bottom').length} · 未擺放 ${P.state.components.length-P.state.placements.length}`;
    const editor=$('placement-editor');editor.replaceChildren();const p=find(selected);if(!p)return;
    const title=document.createElement('strong');title.textContent=P.component(selected)?.name||'';editor.append(title);
    const faceLabel=document.createElement('label'),face=document.createElement('select');faceLabel.textContent='擺放面';face.id='selected-placement-side';
    for(const [value,label] of [['top','Top 上表面'],['bottom','Bottom 下表面']]){const option=document.createElement('option');option.value=value;option.textContent=label;face.append(option);}face.value=side(p);
    face.onchange=()=>{const value=face.value;if(commit(p,{side:value})){$('placement-side').value=value;render();}else face.value=side(p);};faceLabel.append(face);editor.append(faceLabel);
    for(const [key,label] of [['x','X mm'],['y','Y mm'],['width','IC 長 mm'],['height','IC 寬 mm'],['icThickness','IC 高 mm']]){const l=document.createElement('label'),input=document.createElement('input');l.textContent=label;input.type='number';input.step='.1';input.min=key==='width'||key==='height'?1:0;input.value=key==='icThickness'?P.component(p.componentId).icThickness:p[key];if(['width','height','icThickness'].includes(key)){input.readOnly=true;input.title='請在 Architecture 元件屬性修改 IC 尺寸';}input.onchange=()=>{if(['width','height','icThickness'].includes(key))return;const value=Number(input.value),next={...p,[key]:value};const {w,h}=size(next);if(!Number.isFinite(value)||value<Number(input.min)||w>board.width||h>board.height){render();return;}commit(p,next);};l.append(input);editor.append(l);}
    if(P.isEdgeMount(P.component(p.componentId))){const b=document.createElement('button');b.textContent='貼齊最近板邊';b.id='snap-edge';b.onclick=()=>snapToEdge(p);editor.append(b);}
    for(const [label,action] of [['旋轉 90°',()=>{const next={...p,rotation:(p.rotation+90)%360},s=size(next);if(s.w>board.width||s.h>board.height)return;commit(p,next);}],['取消擺放',()=>cancelPlacement(p.componentId)]]){const b=document.createElement('button');b.textContent=label;b.onclick=action;editor.append(b);}
  }
  function point(e){const r=svg.getBoundingClientRect(),b=P.state.board,M=2*margin,scale=Math.min(r.width/(b.width+M),r.height/(b.height+M));return {x:(e.clientX-r.left-(r.width-(b.width+M)*scale)/2)/scale-margin,y:(e.clientY-r.top-(r.height-(b.height+M)*scale)/2)/scale-margin};}
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;const g=e.target.closest('[data-component]');selected=g?.dataset.component||null;const p=find(selected);if(p){e.preventDefault();drag={p,start:point(e),x:p.x,y:p.y};svg.setPointerCapture?.(e.pointerId);}render();});
  svg.addEventListener('pointermove',e=>{if(!drag)return;const q=point(e),snap=n=>$('placement-snap').checked?Math.round(n):Math.round(n*10)/10;commit(drag.p,{x:snap(drag.x+q.x-drag.start.x),y:snap(drag.y+q.y-drag.start.y)});});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(event,()=>drag=null);
  $('place-all').onclick=()=>{for(const c of P.state.components)place(c.id);};
  $('apply-board').onclick=()=>{const shape=$('board-shape').value,width=Number($('board-width').value),height=shape==='circle'?width:Number($('board-height').value),thickness=Number($('board-thickness').value),cornerRadius=shape==='round'?Number($('board-radius').value):0;
    if(!Number.isFinite(thickness)||thickness<0.1||thickness>100){$('board-message').textContent='板厚須為 0.1–100 mm。';return;}
    if(![width,height].every(n=>Number.isFinite(n)&&n>=10&&n<=1000)||P.state.placements.some(p=>size(p).w>width||size(p).h>height)){ $('board-message').textContent='板尺寸須為 10–1000 mm，且可容納每顆 IC。';return;}
    if(!Number.isFinite(cornerRadius)||cornerRadius<0||cornerRadius>Math.min(width,height)/2){$('board-message').textContent=`圓角 R 須為 0–${Math.min(width,height)/2} mm（不可超過短邊的一半）。`;return;}
    const board={width,height,thickness,unit:'mm',shape,cornerRadius},placements=P.state.placements.map(p=>{const s=size(p);return {...p,x:Math.max(0,Math.min(p.x,width-s.w)),y:Math.max(0,Math.min(p.y,height-s.h))};});
    // Edge-mount parts follow the new outline before the rules are checked.
    const probe={...P.state,board,placements};for(const q of placements){const c=P.component(q.componentId);if(!P.isEdgeMount(c))continue;const s=size(q),dir=(q.rotation/90)%4,G=P.boardGeom,r=G.radius(board),along=(t,len)=>Math.max(Math.min(r,len/2),Math.min(t,len-Math.min(r,len/2)));
      if(dir%2===0){const cx=along(q.x+s.w/2,width),B=G.boundary(board,dir,cx);if(Number.isFinite(B)){q.x=cx-s.w/2;q.y=dir===0?B:B-s.h;}}else{const cy=along(q.y+s.h/2,height),B=G.boundary(board,dir,cy);if(Number.isFinite(B)){q.y=cy-s.h/2;q.x=dir===3?B:B-s.w;}}}
    const error=P.boardRules.all(probe);if(error){$('board-message').textContent='無法套用板外型：'+error+'（請先移動元件）';return;}
    P.state.board=board;placements.forEach(next=>Object.assign(find(next.componentId),next));boardDraft.clear();$('board-message').textContent=`已套用 PCB ${P.boardGeom.label(board)}，面積 ${Number(P.boardGeom.netArea().toFixed(1))} mm²；超出邊界的元件已移回板內。`;changed();};
  $('placement-side').onchange=()=>{drag=null;selected=null;render();};
  $('show-ratsnest').onchange=render;$('placement-save').onclick=()=>P.saveProject();$('placement-export').onclick=()=>P.exportProject();
  P.subscribe(({type})=>{if(['tab','clear','project-load','remove'].includes(type))drag=null;if(type==='clear'||type==='project-load'){selected=null;boardDraft.clear();$('board-message').textContent='';$('placement-rule-warning').textContent='';}if(P.ui.tab==='placement'||['clear','project-load'].includes(type))render();});
  P.placement={render,place,size,commit,select:id=>{selected=id;const p=find(id);if(p)$('placement-side').value=side(p);render();}};
})(window.Planner);
