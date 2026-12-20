(function(P){
  'use strict';
  const size=p=>p.rotation%180?{w:p.height,h:p.width}:{w:p.width,h:p.height};
  const rect=p=>({...size(p),x:p.x,y:p.y});
  const hit=(a,b)=>a.x<b.x+b.w-1e-8&&a.x+a.w>b.x+1e-8&&a.y<b.y+b.h-1e-8&&a.y+a.h>b.y+1e-8;
  const side=p=>p.side||'top';
  // ---- Board stack: an optional sub board (state.subBoard) joined to the main board by B2B connectors ----
  // Placements carry board:'sub' on the sub board (absent = main). The B2B pair is two components: a receptacle
  // (母座, 'B2B Connector') on the main board face toward the sub board and a plug (公座, 'B2B Plug') on the sub
  // board face toward the main board. The first placed pair (anchor) aligns the sub board: the plug centre sits on
  // the receptacle centre, so offset = receptacle centre − plug centre. Every pair is then checked for alignment,
  // matching pin count / series / mated height / orientation, and whether pin 1 of both halves coincide.
  const boardId=p=>p.board||'main';
  P.boardIdOf=boardId;
  P.isB2B=c=>c?.type==='B2B Connector'||c?.type==='B2B Plug';
  P.isB2BPlug=c=>c?.type==='B2B Plug';
  P.isB2BReceptacle=c=>c?.type==='B2B Connector';
  P.subBoardDefaults={name:'副板',width:60,height:40,thickness:1.0,unit:'mm',shape:'rect',cornerRadius:0,stackSide:'top',minGapMm:.2,offsetX:0,offsetY:0};
  P.boardOf=(state,id)=>id==='sub'?state.subBoard:state.board;
  P.b2bMatedHeight=c=>Number.isFinite(c?.b2bMatedHeight)?c.b2bMatedHeight:null;
  const centre=p=>{const s=size(p);return {x:p.x+s.w/2,y:p.y+s.h/2};};
  // Pairs: a plug names its receptacle (b2bMateId) or takes the first receptacle nobody else claims.
  P.b2bPairs=(state=P.state)=>{const recs=state.components.filter(P.isB2BReceptacle),plugs=state.components.filter(P.isB2BPlug),taken=new Set(plugs.map(c=>c.b2bMateId).filter(id=>recs.some(r=>r.id===id))),pairs=[];
    for(const pc of plugs){let rc=recs.find(r=>r.id===pc.b2bMateId);if(!rc){rc=recs.find(r=>!taken.has(r.id));if(rc)taken.add(rc.id);}
      pairs.push({rc:rc||null,pc,rp:rc?state.placements.find(p=>p.componentId===rc.id)||null:null,pp:state.placements.find(p=>p.componentId===pc.id)||null,auto:!!rc&&pc.b2bMateId!==rc.id});}
    for(const rc of recs)if(!pairs.some(x=>x.rc===rc))pairs.push({rc,pc:null,rp:state.placements.find(p=>p.componentId===rc.id)||null,pp:null,auto:false});
    return pairs;};
  const isMounted=(x,sb)=>x.rp&&x.pp&&boardId(x.rp)==='main'&&boardId(x.pp)==='sub'&&!!sb;
  P.stackOffset=(state=P.state)=>{const sb=state.subBoard;if(!sb)return null;const anchor=P.b2bPairs(state).find(x=>isMounted(x,sb));
    if(anchor){const a=centre(anchor.rp),b=centre(anchor.pp);return {x:a.x-b.x,y:a.y-b.y,anchor:anchor.rp,pair:anchor};}return {x:sb.offsetX||0,y:sb.offsetY||0,anchor:null,pair:null};};
  // Pin-1 corner of a placed B2B in board coordinates: the corner chosen at 0°, turned with the placement rotation.
  P.b2bPin1Dir=(c,p)=>{const k=c?.b2bPin1||'tl',u=k.endsWith('l')?-1:1,v=k.startsWith('t')?-1:1,r=((p.rotation||0)/90)%4;return [[u,v],[-v,u],[-u,-v],[v,-u]][r];};
  P.b2bPin1At=(c,p,dx=0,dy=0)=>{const d=P.b2bPin1Dir(c,p),s=size(p),o=centre(p);return {x:o.x+dx+d[0]*s.w/2,y:o.y+dy+d[1]*s.h/2,dir:d};};
  P.b2bPairCheck=(pair,state=P.state)=>{const out={ok:true,issues:[],aligned:null,p1:null};const name=`${pair.rc?.name||'母座'} ⇄ ${pair.pc?.name||'公座'}`;
    if(!pair.rc||!pair.pc){out.ok=false;out.issues.push(pair.rc?`${pair.rc.name}：沒有對插的 B2B 公座`:`${pair.pc.name}：沒有對插的 B2B 母座`);return out;}
    if(!pair.rp||!pair.pp){out.ok=false;out.issues.push(`${name}：${!pair.rp?'母座':'公座'}尚未擺放`);return out;}
    const off=P.stackOffset(state)||{x:0,y:0},a=centre(pair.rp),b=centre(pair.pp),err=Math.hypot(a.x-(b.x+off.x),a.y-(b.y+off.y));out.aligned=err<=.05;out.centerErr=err;
    if(!out.aligned)out.issues.push(`${name}：公座與母座中心未對齊（偏差 ${err.toFixed(2)} mm）`);
    if(pair.rp.rotation%180!==pair.pp.rotation%180)out.issues.push(`${name}：公座與母座方向不同（長邊未平行）`);
    const vr=P.ioVariant?.(pair.rc),vp=P.ioVariant?.(pair.pc);if(vr&&vp&&vr[7]!==vp[7])out.issues.push(`${name}：pitch 不同（${vr[7]} / ${vp[7]} mm）`);
    if(pair.rc.b2bPins!==pair.pc.b2bPins)out.issues.push(`${name}：Pin 數不同（母座 ${pair.rc.b2bPins}P / 公座 ${pair.pc.b2bPins}P）`);
    if(pair.rc.b2bMatedHeight!==pair.pc.b2bMatedHeight)out.issues.push(`${name}：合高不同（${pair.rc.b2bMatedHeight} / ${pair.pc.b2bMatedHeight} mm）`);
    const d1=P.b2bPin1Dir(pair.rc,pair.rp),d2=P.b2bPin1Dir(pair.pc,pair.pp);out.p1=d1[0]===d2[0]&&d1[1]===d2[1];
    const label=d=>(d[0]<0?'左':'右')+(d[1]<0?'上':'下');if(!out.p1)out.issues.push(`${name}：P1 沒有對上（母座 P1 在${label(d1)}、公座 P1 在${label(d2)}）`);
    out.ok=!out.issues.length;return out;};
  P.b2bMates=()=>[];
  P.boardPlacements=(state,id)=>id==='sub'?(state.subBoard?state.placements.filter(p=>p.board==='sub'):[]):state.placements.filter(p=>boardId(p)==='main');
  P.validSubBoard=s=>!!s&&typeof s.name==='string'&&['width','height'].every(k=>Number.isFinite(s[k])&&s[k]>=5&&s[k]<=1000)&&Number.isFinite(s.thickness)&&s.thickness>=.1&&s.thickness<=100&&['top','bottom'].includes(s.stackSide)&&Number.isFinite(s.minGapMm)&&s.minGapMm>=0&&s.minGapMm<=50&&Number.isFinite(s.offsetX)&&Number.isFinite(s.offsetY)
    &&['rect','round','circle'].includes(s.shape)&&Number.isFinite(s.cornerRadius)&&s.cornerRadius>=0&&s.cornerRadius<=Math.min(s.width,s.height)/2+1e-9&&(s.shape!=='circle'||Math.abs(s.width-s.height)<1e-9);
  // ---- Board outline ----
  // Every outline is a rounded rectangle {x,y,w,h,r}: rectangle r = 0, rounded rectangle r = corner radius,
  // circle w = h = Ø and r = Ø/2. One point / rectangle test therefore covers all three shapes.
  // Cutouts (撈空區) are through-board rounded rectangles / circles placed from the component library.
  const G={};
  G.shapes=[['rect','矩形'],['round','圓角矩形'],['circle','圓形']];
  G.radius=b=>{const s=b.shape||'rect';return s==='circle'?Math.min(b.width,b.height)/2:s==='round'?Math.max(0,Math.min(Number(b.cornerRadius)||0,b.width/2,b.height/2)):0;};
  // Imported layout outline (ODB++ profile): shape 'poly' with outline [[x,y]…] and holes [[[x,y]…]…], mm, y down.
  G.region=b=>(b.shape==='poly'?{x:0,y:0,w:b.width,h:b.height,r:0,poly:b.outline,holes:b.holes||[]}:{x:0,y:0,w:b.width,h:b.height,r:G.radius(b)});
  G.pip=(poly,x,y)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
  G.edgeDist=(poly,x,y)=>{let m=Infinity;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i],dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy,t=L?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/L)):0;m=Math.min(m,Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy));}return m;};
  G.polyArea=pts=>{let s=0;for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];s+=a[0]*b[1]-b[0]*a[1];}return Math.abs(s)/2;};
  const inPoly=(z,x,y,tol)=>{const inside=G.pip(z.poly,x,y)&&!(z.holes||[]).some(h=>G.pip(h,x,y));if(inside||tol<=0)return inside;return G.edgeDist(z.poly,x,y)<=tol||(z.holes||[]).some(h=>G.edgeDist(h,x,y)<=tol);};
  G.inRound=(z,x,y,tol=1e-6)=>{if(z.poly)return inPoly(z,x,y,tol);if(x<z.x-tol||x>z.x+z.w+tol||y<z.y-tol||y>z.y+z.h+tol)return false;const r=z.r||0;if(r<=0)return true;const qx=Math.max(z.x+r,Math.min(x,z.x+z.w-r)),qy=Math.max(z.y+r,Math.min(y,z.y+z.h-r));return Math.hypot(x-qx,y-qy)<=r+tol;};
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
  G.roundArea=z=>z.poly?G.polyArea(z.poly)-(z.holes||[]).reduce((s,h)=>s+G.polyArea(h),0):z.w*z.h-(4-Math.PI)*(z.r||0)**2;
  G.area=b=>G.roundArea(G.region(b));
  const num=n=>Number(Number(n).toFixed(3));
  G.label=b=>{const s=b.shape||'rect';if(s==='poly')return `Layout 外框 ${num(b.width)} × ${num(b.height)} mm`;return s==='circle'?`圓形 Ø${num(b.width)} mm`:s==='round'?`${num(b.width)} × ${num(b.height)} mm（圓角 R${num(G.radius(b))}）`:`${num(b.width)} × ${num(b.height)} mm`;};
  const polyPath=pts=>'M'+pts.map(p=>`${p[0]} ${p[1]}`).join('L')+'Z';
  G.path=z=>{if(z.poly)return polyPath(z.poly)+(z.holes||[]).map(polyPath).join('');const {x,y,w,h}=z,r=z.r||0;if(r<=1e-9)return `M${x} ${y}H${x+w}V${y+h}H${x}Z`;return `M${x+r} ${y}H${x+w-r}A${r} ${r} 0 0 1 ${x+w} ${y+r}V${y+h-r}A${r} ${r} 0 0 1 ${x+w-r} ${y+h}H${x+r}A${r} ${r} 0 0 1 ${x} ${y+h-r}V${y+r}A${r} ${r} 0 0 1 ${x+r} ${y}Z`;};
  // Sampled outline polygon (clockwise on screen), for the 3D board walls.
  G.points=(z,seg=10)=>{if(z.poly)return z.poly.map(p=>[p[0],p[1]]);const r=z.r||0;if(r<=1e-9)return [[z.x,z.y],[z.x+z.w,z.y],[z.x+z.w,z.y+z.h],[z.x,z.y+z.h]];const out=[];
    for(const [cx,cy,a0] of [[z.x+z.w-r,z.y+r,-Math.PI/2],[z.x+z.w-r,z.y+z.h-r,0],[z.x+r,z.y+z.h-r,Math.PI/2],[z.x+r,z.y+r,Math.PI]])for(let i=0;i<=seg;i++){const a=a0+Math.PI/2*i/seg,q=[cx+r*Math.cos(a),cy+r*Math.sin(a)],last=out[out.length-1];if(!last||Math.hypot(q[0]-last[0],q[1]-last[1])>1e-6)out.push(q);}
    if(out.length>1&&Math.hypot(out[0][0]-out.at(-1)[0],out[0][1]-out.at(-1)[1])<1e-6)out.pop();return out;};
  // Cutout region of a placed cutout component (no clearance).
  G.cutoutRegion=(p,c)=>{const s=size(p),shape=c.cutoutShape||'rect',r=shape==='circle'?Math.min(s.w,s.h)/2:shape==='round'?Math.max(0,Math.min(c.cutoutRadius||0,s.w/2,s.h/2)):0;return {x:p.x,y:p.y,w:s.w,h:s.h,r};};
  // Hole for a rear camera: the module footprint grown by cameraCutoutGap on every side (corner radius = gap).
  G.cameraRegion=(p,c)=>{const s=size(p),g=c.cameraCutoutGap||0;return {x:p.x-g,y:p.y-g,w:s.w+2*g,h:s.h+2*g,r:g};};
  G.cutouts=(state=P.state,id='main')=>P.boardPlacements(state,id).map(p=>{const c=state.components.find(c=>c.id===p.componentId);return P.isCutout?.(c)?{p,c,...G.cutoutRegion(p,c)}:P.cameraThrough?.(c)?{p,c,camera:true,...G.cameraRegion(p,c)}:null;}).filter(Boolean);
  G.netArea=(state=P.state,id='main')=>P.boardOf(state,id)?G.area(P.boardOf(state,id))-G.cutouts(state,id).reduce((sum,z)=>sum+G.roundArea(z),0):0;
  G.solidAt=(state,x,y,cuts=G.cutouts(state),id='main')=>G.containsPoint(P.boardOf(state,id),x,y,0)&&!cuts.some(z=>G.inRound(z,x,y,-1e-9));
  const validPts=p=>Array.isArray(p)&&p.length>=3&&p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite));
  G.validBoard=b=>(b?.shape==='poly')?['width','height'].every(k=>Number.isFinite(b[k])&&b[k]>0&&b[k]<=2000)&&Number.isFinite(b.thickness)&&validPts(b.outline)&&Array.isArray(b.holes||[])&&(b.holes||[]).every(validPts):!!b&&['width','height'].every(k=>Number.isFinite(b[k])&&b[k]>=10&&b[k]<=1000)&&['rect','round','circle'].includes(b.shape||'rect')&&Number.isFinite(b.cornerRadius??0)&&(b.cornerRadius??0)>=0&&(b.cornerRadius??0)<=Math.min(b.width,b.height)/2+1e-9&&((b.shape||'rect')!=='circle'||Math.abs(b.width-b.height)<1e-9);
  P.boardGeom=G;
  function zones(p,c){const r=rect(p),out=[];if(P.isCutout?.(c)||P.cameraThrough?.(c)){const z=P.isCutout(c)?G.cutoutRegion(p,c):G.cameraRegion(p,c),cl=c.cutoutClearance||0;for(const face of ['top','bottom'])out.push({x:z.x-cl,y:z.y-cl,w:z.w+2*cl,h:z.h+2*cl,r:z.r+cl,side:face,owner:p.componentId,kind:'cutout'});return out;}
    if(P.cableEntry?.(c)&&c.cableClearance>0){const d=c.cableClearance,dir=(p.rotation/90)%4;out.push({...[{x:r.x,y:r.y-d,w:r.w,h:d},{x:r.x+r.w,y:r.y,w:d,h:r.h},{x:r.x,y:r.y+r.h,w:r.w,h:d},{x:r.x-d,y:r.y,w:d,h:r.h}][dir],side:side(p),owner:p.componentId,kind:'cable'});}
    if(c.keepOutSame){const m=c.keepOutMargin;out.push({x:r.x-m,y:r.y-m,w:r.w+2*m,h:r.h+2*m,side:side(p),owner:p.componentId,kind:'same'});}if(c.keepOutOpposite)out.push({...r,side:side(p)==='top'?'bottom':'top',owner:p.componentId,kind:'opposite'});return out;}
  function conflict(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId);if(!c)return '找不到元件';
    for(const other of P.boardPlacements(state,boardId(p))){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId);if(!owner)continue;
      if(P.isCutout?.(c)&&P.isCutout?.(owner))continue;
      const zoneHit=(z,a)=>z.kind==='cutout'?G.rectHitsRound(a,z):hit(z,a),label=z=>z.kind==='cutout'?'撈空區（含禁佈間距）':z.kind==='cable'?'排線／線材插入空間':'Keep Out 區域';
      {const z=zones(other,owner).find(z=>z.side===side(p)&&zoneHit(z,rect(p)));if(z)return `進入 ${owner.name} 的${label(z)}`;}
      {const z=zones(p,c).find(z=>z.side===side(other)&&zoneHit(z,rect(other)));if(z)return `${c.name} 的${label(z)}會涵蓋 ${owner.name}`;}
    }return '';
  }
  function validLocal(p,state=P.state){if(!['x','y','width','height','rotation'].every(k=>Number.isFinite(p[k]))||p.width<=0||p.height<=0||![0,90,180,270].includes(p.rotation)||!['top','bottom'].includes(side(p)))return '擺件座標或尺寸無效';const s=size(p),b=P.boardOf(state,boardId(p));if(!b)return '副板不存在';if(p.x<0||p.y<0||p.x+s.w>b.width+1e-8||p.y+s.h>b.height+1e-8)return 'IC 超出電路板範圍';const c=state.components.find(c=>c.id===p.componentId);if(P.cameraThrough?.(c)){const z=G.cameraRegion(p,c);if(!G.rectInside(b,{x:z.x,y:z.y,w:z.w,h:z.h}))return '後鏡頭的撈空區超出電路板外型';}if(!G.rectInside(b,{x:p.x,y:p.y,w:s.w,h:s.h},P.isEdgeMount?.(c)?(p.rotation/90)%4:null))return (b.shape||'rect')==='rect'?'IC 超出電路板範圍':'IC 超出電路板外型（圓角／圓形邊界）';return conflict(p,state);}
  // B2B on the main board: it must face the sub board, and every mating half must fit the sub board.
  function valid(p,state=P.state){const local=validLocal(p,state);if(local)return local;const c=state.components.find(c=>c.id===p.componentId);
    // In a stack the receptacle sits on the main board face toward the sub board and the plug on the sub board face toward the main board.
    if(state.subBoard&&P.isB2B(c)){const sb=state.subBoard,plug=P.isB2BPlug(c),face=plug?(sb.stackSide==='top'?'bottom':'top'):sb.stackSide;
      if(boardId(p)!==(plug?'sub':'main'))return plug?'B2B 公座須放在副板':'B2B 母座須放在主板';
      if(side(p)!==face)return `B2B ${plug?'公座須放在副板':'母座須放在主板'} ${face==='top'?'Top':'Bottom'} 面（朝向${plug?'主板':'副板'}）`;}
    return '';}
  function all(state=P.state){for(const p of state.placements){const message=valid(p,state);if(message)return message;}return '';}
  function findSpace(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId),s=size(p),B=P.boardOf(state,boardId(p)),xs=new Set([p.x,0,B.width-s.w]),ys=new Set([p.y,0,B.height-s.h]);
    const margin=c.keepOutSame?c.keepOutMargin:0;
    for(const other of P.boardPlacements(state,boardId(p))){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId),r=rect(other);
      // Obstacle edges plus the candidate's own clearance cover free rectangular corners.
      for(const z of [r,...zones(other,owner)]){for(const pad of [0,margin]){xs.add(z.x+z.w+pad);xs.add(z.x-s.w-pad);ys.add(z.y+z.h+pad);ys.add(z.y-s.h-pad);}}
    }
    for(const y of ys)for(const x of xs){const q={...p,x,y};if(!valid(q,state))return q;}
    // Curved outlines leave the obstacle-edge candidates short of room: fall back to a coarse grid scan.
    const step=Math.max(.5,Math.min(B.width,B.height)/48);
    for(let y=0;y<=B.height-s.h+1e-9;y+=step)for(let x=0;x<=B.width-s.w+1e-9;x+=step){const q={...p,x:Math.round(x*10)/10,y:Math.round(y*10)/10};if(!valid(q,state))return q;}
    return null;
  }
  P.boardRules={size,rect,zones,conflict,valid,validLocal,all,findSpace};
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
  P.powerOptional=c=>!!c&&(c.category==='Mechanical'||c.category==='Audio'||c.category==='Connector'||P.isPassive?.(c)||['Antenna','GNSS Antenna','Filter','Duplexer','Balun','IPEX Cable'].includes(c.type));
  // Parts that live off the PCB (cables): listed on page 1 and in the Link Budget, never placed on the board.
  P.offBoard=c=>c?.type==='IPEX Cable';
  P.validComponentExtras=c=>typeof c.keepOutSame==='boolean'&&typeof c.keepOutOpposite==='boolean'&&Number.isFinite(c.keepOutMargin)&&c.keepOutMargin>=0&&c.keepOutMargin<=1000&&(c.cpuCores===null||Number.isInteger(c.cpuCores)&&c.cpuCores>=1&&c.cpuCores<=1024)&&(c.cpuClockMHz===null||Number.isFinite(c.cpuClockMHz)&&c.cpuClockMHz>0&&c.cpuClockMHz<=100000)&&(c.memoryCapacity===null||Number.isFinite(c.memoryCapacity)&&c.memoryCapacity>0&&c.memoryCapacity<=1e9)&&['Mb','Gb','MB','GB','TB'].includes(c.memoryUnit)&&P.validPower(c)&&P.validHeatsink(c)&&(!P.isShield?.(c)||P.validShield(c))&&(!P.ioVariants?.[c.type]||(P.ioVariants[c.type].some(v=>v[0]===c.connectorVariant)))&&(!P.isScrewHole?.(c)||P.validScrewHole(c))&&(!P.isCutout?.(c)||P.validCutout(c))&&(c.type!=='Camera Module'||P.validCamera(c))&&(!P.isB2B(c)||P.validB2B(c))&&(!P.cableEntry?.(c)||Number.isFinite(c.cableClearance)&&c.cableClearance>=0&&c.cableClearance<=100);
  // Shield-can enclosure check: a same-side part overlapping a shield must sit fully inside its inner area
  // (wall + side clearance) and be low enough to clear the lid. Parts inside do not count as collisions.
  // Height a part rises above (or below) its mounting face. B2B mates are the plug: mated height − receptacle height.
  P.partHeightOf=(c,p,state=P.state)=>{if(!c||P.isCutout?.(c))return 0;const b=P.boardOf(state,boardId(p))||state.board;if(P.cameraThrough?.(c))return Math.max(0,c.icThickness-b.thickness);return (c.icThickness||0)+(P.hasHeatsink?.(c)?c.heatsinkHeightMm:0);};
  // Two-board stack check: board gap (B2B mated height), Z interference between the facing faces, total stack height.
  P.stackCheck=(state=P.state)=>{const sb=state.subBoard;if(!sb)return null;const comp=id=>state.components.find(c=>c.id===id),off=P.stackOffset(state),main=state.board;
    const pairs=P.b2bPairs(state),mounted=pairs.filter(x=>isMounted(x,sb)),heights=[...new Set(mounted.map(x=>P.b2bMatedHeight(x.rc)))],gap=mounted.length?P.b2bMatedHeight(mounted[0].rc):null;
    const issues=[],pairChecks=pairs.map(x=>({pair:x,check:P.b2bPairCheck(x,state)}));
    if(!mounted.length)issues.push('尚未把 B2B 母座放到主板、公座放到副板，副板位置與板距無法決定');if(heights.length>1)issues.push(`B2B 合高不一致（${heights.join(' / ')} mm），兩板無法同時對插`);
    for(const {check} of pairChecks)issues.push(...check.issues);
    const faceMain=sb.stackSide,faceSub=faceMain==='top'?'bottom':'top',allowance=gap===null?null:gap-sb.minGapMm;
    const item=(p,dx,dy)=>{const c=comp(p.componentId);return {p,c,r:{...rect(p),x:p.x+dx,y:p.y+dy},h:P.partHeightOf(c,p,state)};};
    const mainFacing=P.boardPlacements(state,'main').filter(p=>side(p)===faceMain&&!P.isB2B(comp(p.componentId))&&!P.isCutout?.(comp(p.componentId))).map(p=>item(p,0,0));
    const subFacing=state.placements.filter(p=>p.board==='sub'&&side(p)===faceSub&&!P.isB2B(comp(p.componentId))&&!P.isCutout?.(comp(p.componentId))).map(p=>item(p,off.x,off.y));
    const subRegion={...G.region(sb),x:off.x,y:off.y},mainRegion=G.region(main),shift=(z,dx,dy)=>({...z,x:z.x+dx,y:z.y+dy});
    const subCuts=G.cutouts(state,'sub').map(z=>shift(z,off.x,off.y)),mainCuts=G.cutouts(state,'main');
    const inHole=(r,cuts)=>cuts.some(z=>[[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]].every(([x,y])=>G.inRound(z,x,y,1e-6)));
    const clashes=[],ids=new Set(),f=n=>Number(n.toFixed(3));
    if(allowance!==null){
      for(const a of mainFacing)if(a.h>allowance+1e-9&&G.rectHitsRound(a.r,subRegion)&&!inHole(a.r,subCuts)){clashes.push(`主板 ${a.c.name}（${f(a.h)} mm）頂到副板`);ids.add(a.c.id);}
      for(const b of subFacing)if(b.h>allowance+1e-9&&G.rectHitsRound(b.r,mainRegion)&&!inHole(b.r,mainCuts)){clashes.push(`副板 ${b.c.name}（${f(b.h)} mm）頂到主板`);ids.add(b.c.id);}
      for(const a of mainFacing)for(const b of subFacing)if(hit(a.r,b.r)&&a.h+b.h>allowance+1e-9&&a.h<=allowance+1e-9&&b.h<=allowance+1e-9){clashes.push(`主板 ${a.c.name}（${f(a.h)}）與副板 ${b.c.name}（${f(b.h)}）上下重疊，合計 ${f(a.h+b.h)} mm`);ids.add(a.c.id);ids.add(b.c.id);}
    }
    // Z extents (main board bottom face = 0).
    let total=null,subZ0=null,zMin=0,zMax=main.thickness;
    if(gap!==null){subZ0=faceMain==='top'?main.thickness+gap:-gap-sb.thickness;zMin=Math.min(0,subZ0);zMax=Math.max(main.thickness,subZ0+sb.thickness);
      for(const p of P.boardPlacements(state,'main')){const c=comp(p.componentId);if(!c||(P.isB2B(c)&&side(p)===faceMain))continue;const h=P.partHeightOf(c,p,state);if(side(p)==='top')zMax=Math.max(zMax,main.thickness+h);else zMin=Math.min(zMin,-h);}
      for(const p of state.placements.filter(p=>p.board==='sub')){const c=comp(p.componentId);if(!c||(P.isB2B(c)&&side(p)===faceSub))continue;const h=P.partHeightOf(c,p,state);if(side(p)==='top')zMax=Math.max(zMax,subZ0+sb.thickness+h);else zMin=Math.min(zMin,subZ0-h);}
      total=zMax-zMin;}
    return {gap,allowance,offset:off,b2bCount:mounted.length,pairs:pairChecks,mismatchIds:[...new Set(pairChecks.filter(x=>!x.check.ok).flatMap(x=>[x.pair.rc?.id,x.pair.pc?.id]).filter(Boolean))],issues,clashes,clashIds:[...ids],total,subZ0,zMin,zMax,faceMain,faceSub};};
  P.stackSummary=s=>{const f=n=>Number(n.toFixed(3));if(!s)return '';if(s.gap===null)return `⚠ ${s.issues.join('；')}`;
    return `板距（B2B 合高）${f(s.gap)} mm · 元件可用高度 ${f(Math.max(0,s.allowance))} mm（扣最小間隙）· 副板偏移 X ${f(s.offset.x)} / Y ${f(s.offset.y)} mm · 堆疊總高 ${f(s.total)} mm${s.clashes.length?` · ⚠ Z 向干涉 ${s.clashes.length} 處：${s.clashes.slice(0,3).join('；')}${s.clashes.length>3?'…':''}`:' · 無 Z 向干涉'}${s.issues.length?` · ⚠ ${s.issues.join('；')}`:''}`;};
  // ---- Imported layout (ODB++) ----
  // state.layout = {source, layers, copperLayers, parts:[{id, refdes, part, pkg, side, x, y, w, h (axis-aligned box),
  // cx, cy, rotation, bodyW, bodyL, poly (rotated body outline), height|null, pins, powerW|null}]} on the main board.
  P.layoutHeightGuess=refdes=>{const p=String(refdes).toUpperCase().replace(/[^A-Z].*$/,'');return /^(U|IC|Q)$/.test(p)?1.0:/^(R|C|L|FB|D|LED)$/.test(p)?.5:/^(J|P|CN|CON|X)$/.test(p)?3.0:/^(Y|XTAL|OSC)$/.test(p)?.8:/^(SW|S|BT)$/.test(p)?2.0:.8;};
  P.layoutPartHeight=p=>Number.isFinite(p?.height)?p.height:P.layoutHeightGuess(p?.refdes);
  P.validLayoutPart=p=>!!p&&typeof p.id==='string'&&typeof p.refdes==='string'&&['top','bottom'].includes(p.side)&&['x','y','w','h','cx','cy','rotation'].every(k=>Number.isFinite(p[k]))&&p.w>=0&&p.h>=0
    &&(p.height===null||Number.isFinite(p.height)&&p.height>=0&&p.height<=200)&&(p.powerW===null||Number.isFinite(p.powerW)&&p.powerW>=0&&p.powerW<=1000)&&Array.isArray(p.poly)&&p.poly.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))
    &&(p.heatsinkThetaSa===undefined||p.heatsinkThetaSa===null||P.validHeatsink({heatsinkThetaSa:p.heatsinkThetaSa,heatsinkThetaCs:p.heatsinkThetaCs,heatsinkHeightMm:p.heatsinkHeightMm}));
  // Heat sink on an imported layout part: same fields and presets as a page-1 component.
  P.layoutHasHeatsink=p=>!!p&&Number.isFinite(p.heatsinkThetaSa)&&p.heatsinkThetaSa>0;
  P.validLayout=l=>l===null||(!!l&&typeof l==='object'&&Array.isArray(l.parts)&&l.parts.every(P.validLayoutPart)&&new Set(l.parts.map(p=>p.id)).size===l.parts.length);
  P.shieldCheck=(state=P.state)=>{
    const comp=id=>state.components.find(c=>c.id===id),rect=p=>{const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height;return {x:p.x,y:p.y,w,h};};
    const result=[],inside=new Set();
    for(const sp of state.placements){const sc=comp(sp.componentId);if(!P.isShield?.(sc))continue;
      const r=rect(sp),{wall,lid,sideClearance,lidClearance}=P.shieldRules,inset=wall+sideClearance,inner={x:r.x+inset,y:r.y+inset,w:r.w-2*inset,h:r.h-2*inset},clear=sc.icThickness-lid-lidClearance;
      const entry={shieldId:sc.id,name:sc.name,innerHeight:clear,enclosed:[],straddle:[],tooTall:[]};
      for(const p of state.placements){if(p===sp||(p.side||'top')!==(sp.side||'top')||boardId(p)!==boardId(sp))continue;const c=comp(p.componentId);if(!c||P.isShield(c)||P.isCutout?.(c))continue;const q=rect(p);
        const overlap=q.x<r.x+r.w&&q.x+q.w>r.x&&q.y<r.y+r.h&&q.y+q.h>r.y;if(!overlap)continue;
        const within=q.x>=inner.x-1e-9&&q.y>=inner.y-1e-9&&q.x+q.w<=inner.x+inner.w+1e-9&&q.y+q.h<=inner.y+inner.h+1e-9;
        const height=(c.icThickness||0)+(P.hasHeatsink?.(c)?c.heatsinkHeightMm:0);
        if(!within)entry.straddle.push(c.name);else{entry.enclosed.push(c.name);inside.add(`${sc.id}|${c.id}`);if(height>clear+1e-9)entry.tooTall.push(`${c.name}（${height} mm > ${Math.max(0,clear).toFixed(2)} mm）`);}}
      result.push(entry);}
    return {shields:result,isInside:(shieldId,id)=>inside.has(`${shieldId}|${id}`),issues:result.flatMap(e=>[...e.straddle.map(n=>`${n}：跨越屏蔽罩「${e.name}」的牆面`),...e.tooTall.map(n=>`${n}：高於屏蔽罩「${e.name}」內部淨高`)])};
  };
})(window.Planner);
