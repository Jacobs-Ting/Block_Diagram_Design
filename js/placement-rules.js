(function(P){
  'use strict';
  const size=p=>p.rotation%180?{w:p.height,h:p.width}:{w:p.width,h:p.height};
  const rect=p=>({...size(p),x:p.x,y:p.y});
  const hit=(a,b)=>a.x<b.x+b.w-1e-8&&a.x+a.w>b.x+1e-8&&a.y<b.y+b.h-1e-8&&a.y+a.h>b.y+1e-8;
  const side=p=>p.side||'top';
  // ---- Board outline ----
  // Every outline is a rounded rectangle {x,y,w,h,r}: rectangle r = 0, rounded rectangle r = corner radius,
  // circle w = h = Ø and r = Ø/2. One point / rectangle test therefore covers all three shapes.
  // Cutouts (撈空區) are through-board rounded rectangles / circles placed from the component library.
  const G={};
  G.shapes=[['rect','矩形'],['round','圓角矩形'],['circle','圓形']];
  G.radius=b=>{const s=b.shape||'rect';return s==='circle'?Math.min(b.width,b.height)/2:s==='round'?Math.max(0,Math.min(Number(b.cornerRadius)||0,b.width/2,b.height/2)):0;};
  G.region=b=>({x:0,y:0,w:b.width,h:b.height,r:G.radius(b)});
  G.inRound=(z,x,y,tol=1e-6)=>{if(x<z.x-tol||x>z.x+z.w+tol||y<z.y-tol||y>z.y+z.h+tol)return false;const r=z.r||0;if(r<=0)return true;const qx=Math.max(z.x+r,Math.min(x,z.x+z.w-r)),qy=Math.max(z.y+r,Math.min(y,z.y+z.h-r));return Math.hypot(x-qx,y-qy)<=r+tol;};
  G.containsPoint=(b,x,y,tol)=>G.inRound(G.region(b),x,y,tol);
  // Does the axis-aligned rectangle a overlap the rounded rectangle z (touching does not count)?
  G.rectHitsRound=(a,z)=>{const r=z.r||0;if(r<=1e-9)return hit(a,z);const cx0=z.x+r,cx1=z.x+z.w-r,cy0=z.y+r,cy1=z.y+z.h-r,dx=Math.max(0,cx0-(a.x+a.w),a.x-cx1),dy=Math.max(0,cy0-(a.y+a.h),a.y-cy1);return Math.hypot(dx,dy)<r-1e-8;};
  // Rectangle fully on the board. Edge-mount parts (mouth = 0 top, 1 right, 2 bottom, 3 left) may let the two
  // mouth-side corners overhang a curved edge, as long as the middle of the mouth edge touches the outline.
  G.rectInside=(b,a,mouth=null)=>{const pts=[[a.x,a.y],[a.x+a.w,a.y],[a.x+a.w,a.y+a.h],[a.x,a.y+a.h]];
    if(mouth===null||mouth===undefined)return pts.every(q=>G.containsPoint(b,q[0],q[1],1e-6));
    const skip=[mouth,(mouth+1)%4],mid=[(pts[skip[0]][0]+pts[skip[1]][0])/2,(pts[skip[0]][1]+pts[skip[1]][1])/2];
    return pts.every((q,i)=>skip.includes(i)||G.containsPoint(b,q[0],q[1],1e-6))&&G.containsPoint(b,mid[0],mid[1],.06);};
  // Outline position for edge dir (0 top y, 1 right x, 2 bottom y, 3 left x) at coordinate t along that edge.
  G.edgeOffset=(b,dir,t)=>{const r=G.radius(b),len=dir%2?b.height:b.width;return t<r?r-t:t>len-r?t-(len-r):0;};
  G.boundary=(b,dir,t)=>{const r=G.radius(b),d=G.edgeOffset(b,dir,t);if(d>r+1e-9)return NaN;const inset=r-Math.sqrt(Math.max(0,r*r-d*d));return [inset,b.width-inset,b.height-inset,inset][dir];};
  // Gap between a part's mouth edge (middle point) and the outline; Infinity when the mouth is beyond the board.
  G.edgeGap=(b,a,dir)=>{const t=dir%2?a.y+a.h/2:a.x+a.w/2,B=G.boundary(b,dir,t);if(!Number.isFinite(B))return Infinity;return [a.y-B,B-(a.x+a.w),B-(a.y+a.h),a.x-B][dir];};
  // How far (degrees) the mouth axis deviates from the outline normal (0 on straight edges).
  G.edgeAngle=(b,a,dir)=>{const r=G.radius(b),t=dir%2?a.y+a.h/2:a.x+a.w/2,d=G.edgeOffset(b,dir,t);return r>0&&d>0?Math.asin(Math.min(1,d/r))*180/Math.PI:0;};
  G.roundArea=z=>z.w*z.h-(4-Math.PI)*(z.r||0)**2;
  G.area=b=>G.roundArea(G.region(b));
  const num=n=>Number(Number(n).toFixed(3));
  G.label=b=>{const s=b.shape||'rect';return s==='circle'?`圓形 Ø${num(b.width)} mm`:s==='round'?`${num(b.width)} × ${num(b.height)} mm（圓角 R${num(G.radius(b))}）`:`${num(b.width)} × ${num(b.height)} mm`;};
  G.path=z=>{const {x,y,w,h}=z,r=z.r||0;if(r<=1e-9)return `M${x} ${y}H${x+w}V${y+h}H${x}Z`;return `M${x+r} ${y}H${x+w-r}A${r} ${r} 0 0 1 ${x+w} ${y+r}V${y+h-r}A${r} ${r} 0 0 1 ${x+w-r} ${y+h}H${x+r}A${r} ${r} 0 0 1 ${x} ${y+h-r}V${y+r}A${r} ${r} 0 0 1 ${x+r} ${y}Z`;};
  // Sampled outline polygon (clockwise on screen), for the 3D board walls.
  G.points=(z,seg=10)=>{const r=z.r||0;if(r<=1e-9)return [[z.x,z.y],[z.x+z.w,z.y],[z.x+z.w,z.y+z.h],[z.x,z.y+z.h]];const out=[];
    for(const [cx,cy,a0] of [[z.x+z.w-r,z.y+r,-Math.PI/2],[z.x+z.w-r,z.y+z.h-r,0],[z.x+r,z.y+z.h-r,Math.PI/2],[z.x+r,z.y+r,Math.PI]])for(let i=0;i<=seg;i++){const a=a0+Math.PI/2*i/seg,q=[cx+r*Math.cos(a),cy+r*Math.sin(a)],last=out[out.length-1];if(!last||Math.hypot(q[0]-last[0],q[1]-last[1])>1e-6)out.push(q);}
    if(out.length>1&&Math.hypot(out[0][0]-out.at(-1)[0],out[0][1]-out.at(-1)[1])<1e-6)out.pop();return out;};
  // Cutout region of a placed cutout component (no clearance).
  G.cutoutRegion=(p,c)=>{const s=size(p),shape=c.cutoutShape||'rect',r=shape==='circle'?Math.min(s.w,s.h)/2:shape==='round'?Math.max(0,Math.min(c.cutoutRadius||0,s.w/2,s.h/2)):0;return {x:p.x,y:p.y,w:s.w,h:s.h,r};};
  G.cutouts=(state=P.state)=>state.placements.map(p=>{const c=state.components.find(c=>c.id===p.componentId);return P.isCutout?.(c)?{p,c,...G.cutoutRegion(p,c)}:null;}).filter(Boolean);
  G.netArea=(state=P.state)=>G.area(state.board)-G.cutouts(state).reduce((sum,z)=>sum+G.roundArea(z),0);
  G.solidAt=(state,x,y,cuts=G.cutouts(state))=>G.containsPoint(state.board,x,y,0)&&!cuts.some(z=>G.inRound(z,x,y,-1e-9));
  G.validBoard=b=>!!b&&['width','height'].every(k=>Number.isFinite(b[k])&&b[k]>=10&&b[k]<=1000)&&['rect','round','circle'].includes(b.shape||'rect')&&Number.isFinite(b.cornerRadius??0)&&(b.cornerRadius??0)>=0&&(b.cornerRadius??0)<=Math.min(b.width,b.height)/2+1e-9&&((b.shape||'rect')!=='circle'||Math.abs(b.width-b.height)<1e-9);
  P.boardGeom=G;
  function zones(p,c){const r=rect(p),out=[];if(P.isCutout?.(c)){const z=G.cutoutRegion(p,c),cl=c.cutoutClearance||0;for(const face of ['top','bottom'])out.push({x:z.x-cl,y:z.y-cl,w:z.w+2*cl,h:z.h+2*cl,r:z.r+cl,side:face,owner:p.componentId,kind:'cutout'});return out;}
    if(P.cableEntry?.(c)&&c.cableClearance>0){const d=c.cableClearance,dir=(p.rotation/90)%4;out.push({...[{x:r.x,y:r.y-d,w:r.w,h:d},{x:r.x+r.w,y:r.y,w:d,h:r.h},{x:r.x,y:r.y+r.h,w:r.w,h:d},{x:r.x-d,y:r.y,w:d,h:r.h}][dir],side:side(p),owner:p.componentId,kind:'cable'});}
    if(c.keepOutSame){const m=c.keepOutMargin;out.push({x:r.x-m,y:r.y-m,w:r.w+2*m,h:r.h+2*m,side:side(p),owner:p.componentId,kind:'same'});}if(c.keepOutOpposite)out.push({...r,side:side(p)==='top'?'bottom':'top',owner:p.componentId,kind:'opposite'});return out;}
  function conflict(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId);if(!c)return '找不到元件';
    for(const other of state.placements){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId);if(!owner)continue;
      if(P.isCutout?.(c)&&P.isCutout?.(owner))continue;
      const zoneHit=(z,a)=>z.kind==='cutout'?G.rectHitsRound(a,z):hit(z,a),label=z=>z.kind==='cutout'?'撈空區（含禁佈間距）':z.kind==='cable'?'排線／線材插入空間':'Keep Out 區域';
      {const z=zones(other,owner).find(z=>z.side===side(p)&&zoneHit(z,rect(p)));if(z)return `進入 ${owner.name} 的${label(z)}`;}
      {const z=zones(p,c).find(z=>z.side===side(other)&&zoneHit(z,rect(other)));if(z)return `${c.name} 的${label(z)}會涵蓋 ${owner.name}`;}
    }return '';
  }
  function valid(p,state=P.state){if(!['x','y','width','height','rotation'].every(k=>Number.isFinite(p[k]))||p.width<=0||p.height<=0||![0,90,180,270].includes(p.rotation)||!['top','bottom'].includes(side(p)))return '擺件座標或尺寸無效';const s=size(p),b=state.board;if(p.x<0||p.y<0||p.x+s.w>b.width+1e-8||p.y+s.h>b.height+1e-8)return 'IC 超出電路板範圍';const c=state.components.find(c=>c.id===p.componentId);if(!G.rectInside(b,{x:p.x,y:p.y,w:s.w,h:s.h},P.isEdgeMount?.(c)?(p.rotation/90)%4:null))return (b.shape||'rect')==='rect'?'IC 超出電路板範圍':'IC 超出電路板外型（圓角／圓形邊界）';return conflict(p,state);}
  function all(state=P.state){for(const p of state.placements){const message=valid(p,state);if(message)return message;}return '';}
  function findSpace(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId),s=size(p),xs=new Set([p.x,0,state.board.width-s.w]),ys=new Set([p.y,0,state.board.height-s.h]);
    const margin=c.keepOutSame?c.keepOutMargin:0;
    for(const other of state.placements){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId),r=rect(other);
      // Obstacle edges plus the candidate's own clearance cover free rectangular corners.
      for(const z of [r,...zones(other,owner)]){for(const pad of [0,margin]){xs.add(z.x+z.w+pad);xs.add(z.x-s.w-pad);ys.add(z.y+z.h+pad);ys.add(z.y-s.h-pad);}}
    }
    for(const y of ys)for(const x of xs){const q={...p,x,y};if(!valid(q,state))return q;}
    // Curved outlines leave the obstacle-edge candidates short of room: fall back to a coarse grid scan.
    const step=Math.max(.5,Math.min(state.board.width,state.board.height)/48);
    for(let y=0;y<=state.board.height-s.h+1e-9;y+=step)for(let x=0;x<=state.board.width-s.w+1e-9;x+=step){const q={...p,x:Math.round(x*10)/10,y:Math.round(y*10)/10};if(!valid(q,state))return q;}
    return null;
  }
  P.boardRules={size,rect,zones,conflict,valid,all,findSpace};
  P.componentExtraDefaults={keepOutSame:false,keepOutOpposite:false,keepOutMargin:1,cpuCores:null,cpuClockMHz:null,memoryCapacity:null,memoryUnit:'GB',powerW:null,powerMaxW:null,heatsinkThetaSa:null,heatsinkThetaCs:.5,heatsinkHeightMm:8};
  // Power: typical (powerW) and optional peak (powerMaxW) dissipation in watts.
  // Heat sink: sink-to-ambient θsa (null = none), interface θcs and fin height, all per component.
  P.heatsinkPresets=[['none','無散熱片',null,8],['small','小型散熱片 15×15×10 mm（自然對流）',25,10],['medium','中型散熱片 30×30×10 mm（自然對流）',12,10],['large','大型鰭片 40×40×15 mm（自然對流）',6,15],['fan','散熱片＋風扇 40×40 mm',2.5,20]];
  P.validHeatsink=c=>(c.heatsinkThetaSa===null||Number.isFinite(c.heatsinkThetaSa)&&c.heatsinkThetaSa>=.05&&c.heatsinkThetaSa<=200)&&Number.isFinite(c.heatsinkThetaCs)&&c.heatsinkThetaCs>=0&&c.heatsinkThetaCs<=50&&Number.isFinite(c.heatsinkHeightMm)&&c.heatsinkHeightMm>=.5&&c.heatsinkHeightMm<=100;
  P.hasHeatsink=c=>!!c&&Number.isFinite(c.heatsinkThetaSa)&&c.heatsinkThetaSa>0&&!P.isScrewHole?.(c)&&!P.isCutout?.(c)&&!P.rfConnectorKind?.(c)&&!P.ioKind?.(c);
  P.validPower=c=>[c.powerW,c.powerMaxW].every(v=>v===null||Number.isFinite(v)&&v>=0&&v<=1000)&&!(c.powerW!==null&&c.powerMaxW!==null&&c.powerMaxW<c.powerW);
  // Parse a legacy free-text power value such as "3 W", "500 mW" or "1.2W" into watts.
  P.parsePowerW=text=>{const m=String(text??'').match(/(\d+(?:\.\d+)?)\s*(mW|W|kW)\b/i);if(!m)return null;const v=Number(m[1]),u=m[2].toLowerCase();return u==='mw'?v/1000:u==='kw'?v*1000:v;};
  // Parts that dissipate no meaningful power on their own (no open item when left blank).
  P.powerOptional=c=>!!c&&(c.category==='Mechanical'||c.category==='Connector'||P.isPassive?.(c)||['Antenna','GNSS Antenna','Filter','Duplexer','Balun'].includes(c.type));
  P.validComponentExtras=c=>typeof c.keepOutSame==='boolean'&&typeof c.keepOutOpposite==='boolean'&&Number.isFinite(c.keepOutMargin)&&c.keepOutMargin>=0&&c.keepOutMargin<=1000&&(c.cpuCores===null||Number.isInteger(c.cpuCores)&&c.cpuCores>=1&&c.cpuCores<=1024)&&(c.cpuClockMHz===null||Number.isFinite(c.cpuClockMHz)&&c.cpuClockMHz>0&&c.cpuClockMHz<=100000)&&(c.memoryCapacity===null||Number.isFinite(c.memoryCapacity)&&c.memoryCapacity>0&&c.memoryCapacity<=1e9)&&['Mb','Gb','MB','GB','TB'].includes(c.memoryUnit)&&P.validPower(c)&&P.validHeatsink(c)&&(!P.isShield?.(c)||P.validShield(c))&&(!P.ioVariants?.[c.type]||(P.ioVariants[c.type].some(v=>v[0]===c.connectorVariant)))&&(!P.isScrewHole?.(c)||P.validScrewHole(c))&&(!P.isCutout?.(c)||P.validCutout(c))&&(!P.cableEntry?.(c)||Number.isFinite(c.cableClearance)&&c.cableClearance>=0&&c.cableClearance<=100);
  // Shield-can enclosure check: a same-side part overlapping a shield must sit fully inside its inner area
  // (wall + side clearance) and be low enough to clear the lid. Parts inside do not count as collisions.
  P.shieldCheck=(state=P.state)=>{
    const comp=id=>state.components.find(c=>c.id===id),rect=p=>{const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height;return {x:p.x,y:p.y,w,h};};
    const result=[],inside=new Set();
    for(const sp of state.placements){const sc=comp(sp.componentId);if(!P.isShield?.(sc))continue;
      const r=rect(sp),{wall,lid,sideClearance,lidClearance}=P.shieldRules,inset=wall+sideClearance,inner={x:r.x+inset,y:r.y+inset,w:r.w-2*inset,h:r.h-2*inset},clear=sc.icThickness-lid-lidClearance;
      const entry={shieldId:sc.id,name:sc.name,innerHeight:clear,enclosed:[],straddle:[],tooTall:[]};
      for(const p of state.placements){if(p===sp||(p.side||'top')!==(sp.side||'top'))continue;const c=comp(p.componentId);if(!c||P.isShield(c)||P.isCutout?.(c))continue;const q=rect(p);
        const overlap=q.x<r.x+r.w&&q.x+q.w>r.x&&q.y<r.y+r.h&&q.y+q.h>r.y;if(!overlap)continue;
        const within=q.x>=inner.x-1e-9&&q.y>=inner.y-1e-9&&q.x+q.w<=inner.x+inner.w+1e-9&&q.y+q.h<=inner.y+inner.h+1e-9;
        const height=(c.icThickness||0)+(P.hasHeatsink?.(c)?c.heatsinkHeightMm:0);
        if(!within)entry.straddle.push(c.name);else{entry.enclosed.push(c.name);inside.add(`${sc.id}|${c.id}`);if(height>clear+1e-9)entry.tooTall.push(`${c.name}（${height} mm > ${Math.max(0,clear).toFixed(2)} mm）`);}}
      result.push(entry);}
    return {shields:result,isInside:(shieldId,id)=>inside.has(`${shieldId}|${id}`),issues:result.flatMap(e=>[...e.straddle.map(n=>`${n}：跨越屏蔽罩「${e.name}」的牆面`),...e.tooTall.map(n=>`${n}：高於屏蔽罩「${e.name}」內部淨高`)])};
  };
})(window.Planner);
