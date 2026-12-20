(function(P){
  'use strict';
  // Planning-level steady-state board heat-spreading model.
  // The PCB is treated as a thin plate (temperature uniform through its thickness) with an effective
  // in-plane conductivity k. Both faces lose heat by convection (h) and thermal radiation
  // (εσ(T⁴−Tₐ⁴), solved non-linearly). A placed part injects its power over its footprint and adds
  // its own exposed surface (top + four sides) on its mounting face. Board edges are adiabatic.
  // A part with a heat sink also loses heat straight to ambient through 1/(θcs + θsa), spread over its footprint.
  //   k·t·∇²ΔT − Σfaces A·[h·ΔT + εσ(T⁴−Tₐ⁴)] − g_sink·ΔT + q'' = 0      (ΔT = T − T_ambient, q'' in W/m²)
  // Solved by finite differences with successive over-relaxation. Results compare hot spots between
  // parts; they are not junction temperatures (no θJC, enclosure, radiation or airflow pattern).
  P.thermalDefaults={ambientC:25,hConvWm2K:10,kInplaneWmK:30,emissivity:.9,usePeak:false,b2bWPerKPerPin:.002};
  const SIGMA=5.670374419e-8;
  P.validThermal=s=>!!s&&Number.isFinite(s.ambientC)&&s.ambientC>=-60&&s.ambientC<=150&&Number.isFinite(s.hConvWm2K)&&s.hConvWm2K>=1&&s.hConvWm2K<=10000
    &&Number.isFinite(s.kInplaneWmK)&&s.kInplaneWmK>=.1&&s.kInplaneWmK<=2000&&Number.isFinite(s.emissivity)&&s.emissivity>=0&&s.emissivity<=1&&typeof s.usePeak==='boolean'&&(s.b2bWPerKPerPin===undefined||Number.isFinite(s.b2bWPerKPerPin)&&s.b2bWPerKPerPin>=0&&s.b2bWPerKPerPin<=1);

  function partPower(c,usePeak,rows){if(P.componentPower){const q=P.componentPower(c,rows);const v=usePeak?q.peakHeatW:q.heatW;return Number.isFinite(v)?v:0;}const v=usePeak?(c.powerMaxW??c.powerW):c.powerW;return Number.isFinite(v)?v:0;}

  // Two-board stack: each board is its own plate grid. Where the boards overlap, the facing faces stop shedding heat
  // to ambient and instead exchange heat across the air gap (k_air/gap + linearised radiation between the faces);
  // B2B contacts add a metal path (b2bWPerKPerPin per contact, an editable planning estimate).
  const K_AIR=.026;
  function grid(state,spec,s,rows,maxCells,find){
    const b=spec.board,G=P.boardGeom,cuts=G?G.cutouts(state,spec.id):[];
    const sources=P.boardPlacements(state,spec.id).map(p=>{const c=find(p.componentId);if(!c||P.isCutout?.(c))return null;const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height;return {p,c,x:p.x,y:p.y,w,h,power:p.mate?0:partPower(c,s.usePeak,rows),height:p.mate||P.cameraThrough?.(c)?(P.partHeightOf?.(c,p,state)??0):(c.icThickness||0)};}).filter(Boolean);
    // Imported layout parts (ODB++) are heat sources on the main board; their power is entered per part.
    if(spec.id==='main'&&state.layout)for(const lp of state.layout.parts){const h=P.layoutPartHeight?P.layoutPartHeight(lp):(lp.height||.8);sources.push({p:{side:lp.side,layout:true},c:{id:'L:'+lp.id,name:lp.refdes+(lp.part?` (${lp.part})`:''),icThickness:h,...(P.layoutHasHeatsink?.(lp)?{heatsinkThetaSa:lp.heatsinkThetaSa,heatsinkThetaCs:lp.heatsinkThetaCs,heatsinkHeightMm:lp.heatsinkHeightMm}:{})},layout:lp,x:lp.x,y:lp.y,w:lp.w,h:lp.h,power:lp.powerW>0?lp.powerW:0,height:h});}
    const dx=Math.max(.25,Math.sqrt(b.width*b.height/maxCells)),nx=Math.max(4,Math.ceil(b.width/dx)),ny=Math.max(4,Math.ceil(b.height/dx)),cx=b.width/nx,cy=b.height/ny,n=nx*ny;
    const q=new Float64Array(n),cellArea=(cx/1000)*(cy/1000),areaTop=new Float64Array(n).fill(1),areaBottom=new Float64Array(n).fill(1),sink=new Float64Array(n);
    // Board material mask: cells whose centre lies outside the outline or inside a cutout are removed (adiabatic edges).
    const solid=new Uint8Array(n).fill(1);if(G)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)solid[j*nx+i]=G.solidAt(state,(i+.5)*cx,(j+.5)*cy,cuts,spec.id)?1:0;
    for(let k=0;k<n;k++)if(!solid[k]){areaTop[k]=0;areaBottom[k]=0;}
    const span=src=>[Math.max(0,Math.floor(src.x/cx)),Math.min(nx-1,Math.floor((src.x+src.w)/cx)),Math.max(0,Math.floor(src.y/cy)),Math.min(ny-1,Math.floor((src.y+src.h)/cy))];
    const overlap=(src,i,j)=>[Math.min((i+1)*cx,src.x+src.w)-Math.max(i*cx,src.x),Math.min((j+1)*cy,src.y+src.h)-Math.max(j*cy,src.y)];
    // Exposed component surface: its top replaces the board face it covers; its four sides add area.
    for(const src of sources){const height=Math.max(0,src.height),extra=src.w*src.h>0?2*(src.w+src.h)*height/(src.w*src.h):0,arr=src.p.side==='bottom'?areaBottom:areaTop;if(!(extra>0))continue;
      const [i0,i1,j0,j1]=span(src);for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const [ox,oy]=overlap(src,i,j);if(ox>0&&oy>0&&solid[j*nx+i])arr[j*nx+i]+=extra*ox*oy/(cx*cy);}}
    // Heat-sink conductance per unit area (W/m²K) over each sinked part's footprint.
    for(const src of sources){if(!P.hasHeatsink?.(src.c)||src.p.mate)continue;const g=1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)),area=src.w*src.h;
      const [i0,i1,j0,j1]=span(src);for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const [ox,oy]=overlap(src,i,j);if(ox>0&&oy>0)sink[j*nx+i]+=g*(ox*oy/area)/cellArea;}}
    for(const src of sources){if(!(src.power>0))continue;const [i0,i1,j0,j1]=span(src);
      // Power goes only into board cells (a footprint corner may overhang a curved edge); the total is preserved.
      const cells=[];let covered=0;for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const [ox,oy]=overlap(src,i,j);if(ox>0&&oy>0&&solid[j*nx+i]){cells.push([j*nx+i,ox*oy]);covered+=ox*oy;}}
      // A part sitting in a hole (rear camera) sinks its heat into the ring of board cells around the hole.
      for(let g=1;!cells.length&&g<Math.max(nx,ny);g++)for(let j=Math.max(0,j0-g);j<=Math.min(ny-1,j1+g);j++)for(let i=Math.max(0,i0-g);i<=Math.min(nx-1,i1+g);i++)if(solid[j*nx+i]){cells.push([j*nx+i,1]);covered++;}
      for(const [k,a] of cells)q[k]+=src.power*(a/covered)/cellArea;}
    const t=b.thickness/1000,kt=s.kInplaneWmK*t;
    return {id:spec.id,board:b,ox:spec.ox,oy:spec.oy,nx,ny,cx,cy,n,q,cellArea,areaTop,areaBottom,sink,solid,sources,ax:kt/((cx/1000)**2),ay:kt/((cy/1000)**2),kt,cuts,base:0,
      cellAt(x,y){const i=Math.floor(x/cx),j=Math.floor(y/cy);return i>=0&&i<nx&&j>=0&&j<ny?j*nx+i:-1;}};
  }

  function solve(state=P.state,settings=state.thermal||P.thermalDefaults,{maxCells=9000,maxIterations=6000,tolerance=1e-5,initial=null}={}){
    const s={...P.thermalDefaults,...settings},find=id=>state.components.find(c=>c.id===id),rows=P.linkBudget?P.linkBudget.evaluate(state.linkBudget):[];
    const sb=state.subBoard,off=sb?P.stackOffset(state):{x:0,y:0},specs=[{id:'main',board:state.board,ox:0,oy:0},...(sb?[{id:'sub',board:sb,ox:off.x,oy:off.y}]:[])];
    const areaSum=specs.reduce((a,x)=>a+x.board.width*x.board.height,0),grids=specs.map(x=>grid(state,x,s,rows,Math.max(400,maxCells*x.board.width*x.board.height/areaSum),find));
    let N=0;for(const g of grids){g.base=N;N+=g.n;}
    const Ta=s.ambientC+273.15,eps=s.emissivity,coupling=new Map(),link=(a,b,G,ga,gb)=>{for(const [k,o,area] of [[a,b,ga.cellArea],[b,a,gb.cellArea]]){if(!coupling.has(k))coupling.set(k,[]);coupling.get(k).push([o,G/area]);}};
    let overlapM2=0,gapMm=null,b2bG=0;
    if(sb){const main=grids[0],sub=grids[1],chk=P.stackCheck(state);gapMm=chk?.gap??null;
      if(gapMm!==null){const faceMain=sb.stackSide,faceSub=faceMain==='top'?'bottom':'top',epsEff=eps>0?1/(2/eps-1):0,hGap=K_AIR/(gapMm/1000)+4*SIGMA*epsEff*Ta**3;
        for(let k=0;k<main.n;k++){if(!main.solid[k])continue;const x=(k%main.nx+.5)*main.cx,y=(Math.floor(k/main.nx)+.5)*main.cy,o=sub.cellAt(x-off.x,y-off.y);if(o<0||!sub.solid[o])continue;
          // Facing faces inside the gap no longer see ambient.
          (faceMain==='top'?main.areaTop:main.areaBottom)[k]=0;(faceSub==='top'?sub.areaTop:sub.areaBottom)[o]=0;
          link(main.base+k,sub.base+o,hGap*main.cellArea,main,sub);overlapM2+=main.cellArea;}
        // B2B contacts: metal path between the two footprints.
        for(const pair of P.b2bPairs(state)){const p=pair.rp,c=pair.rc;if(!p||!pair.pp||P.boardIdOf(p)!=='main'||pair.pp.board!=='sub')continue;const pins=c.b2bPins||(P.ioVariant?.(c)||[])[6]||40,G=pins*(s.b2bWPerKPerPin||0);if(!(G>0))continue;b2bG+=G;
          const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height,cells=[];
          for(let k=0;k<main.n;k++){const x=(k%main.nx+.5)*main.cx,y=(Math.floor(k/main.nx)+.5)*main.cy;if(!main.solid[k]||x<p.x||x>p.x+w||y<p.y||y>p.y+h)continue;const o=sub.cellAt(x-off.x,y-off.y);if(o>=0&&sub.solid[o])cells.push([k,o]);}
          if(!cells.length){const k=main.cellAt(p.x+w/2,p.y+h/2),o=sub.cellAt(p.x+w/2-off.x,p.y+h/2-off.y);if(k>=0&&o>=0)cells.push([k,o]);}
          for(const [k,o] of cells)link(main.base+k,sub.base+o,G/cells.length,main,sub);}}}
    const totalW=grids.reduce((a,g)=>a+g.sources.reduce((b,x)=>b+x.power,0),0);
    const hLoss=(g,k,dT)=>{const T=Ta+Math.max(0,dT),hr=eps*SIGMA*(T*T+Ta*Ta)*(T+Ta);return (g.areaTop[k]+g.areaBottom[k])*(s.hConvWm2K+hr)+g.sink[k];};
    // Warm start from a previous solution on the same grid (e.g. while dragging parts).
    const T=initial&&initial.length===N?Float64Array.from(initial):new Float64Array(N);for(const g of grids)for(let k=0;k<g.n;k++)if(!g.solid[k])T[g.base+k]=0;let iterations=0,converged=totalW===0;
    if(totalW>0){
      // Over-relaxation factor near-optimal for the largest grid.
      const omega=2/(1+Math.sin(Math.PI/Math.max(...grids.map(g=>Math.max(g.nx,g.ny)))));
      for(;iterations<maxIterations;iterations++){
        let maxDelta=0,maxT=0;
        for(const g of grids){const {nx,ny,ax,ay,solid,q,base}=g;
          for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
            const k=j*nx+i;if(!solid[k])continue;const K=base+k;let sum=0,diag=hLoss(g,k,T[K]);
            if(i>0&&solid[k-1]){sum+=ax*T[K-1];diag+=ax;}if(i<nx-1&&solid[k+1]){sum+=ax*T[K+1];diag+=ax;}
            if(j>0&&solid[k-nx]){sum+=ay*T[K-nx];diag+=ay;}if(j<ny-1&&solid[k+nx]){sum+=ay*T[K+nx];diag+=ay;}
            const cp=coupling.get(K);if(cp)for(const [o,c] of cp){sum+=c*T[o];diag+=c;}
            if(diag<=0)continue;
            const next=T[K]+omega*((sum+q[k])/diag-T[K]),d=Math.abs(next-T[K]);T[K]=next;if(d>maxDelta)maxDelta=d;if(next>maxT)maxT=next;
          }}
        if(maxDelta<=tolerance*Math.max(1,maxT)){converged=true;iterations++;break;}
      }
    }
    let convW=0,radW=0,sinkW=0;for(const g of grids)for(let k=0;k<g.n;k++){const dT=Math.max(0,T[g.base+k]),Tk=Ta+dT,A=(g.areaTop[k]+g.areaBottom[k])*g.cellArea;convW+=A*s.hConvWm2K*dT;radW+=A*eps*SIGMA*(Tk**4-Ta**4);sinkW+=g.sink[k]*g.cellArea*dT;}
    let peak=0,peakAt={x:0,y:0,board:'main'};for(const g of grids)for(let k=0;k<g.n;k++)if(g.solid[k]&&T[g.base+k]>peak){peak=T[g.base+k];peakAt={x:(k%g.nx+.5)*g.cx,y:(Math.floor(k/g.nx)+.5)*g.cy,board:g.id};}
    const boards=grids.map(g=>({id:g.id,board:g.board,ox:g.ox,oy:g.oy,nx:g.nx,ny:g.ny,cx:g.cx,cy:g.cy,solid:g.solid,T:T.subarray(g.base,g.base+g.n)}));
    const m=boards[0],sample=(x,y,id='main')=>{const g=boards.find(b=>b.id===id)||m;return g.T[Math.min(g.ny-1,Math.max(0,Math.floor(y/g.cy)))*g.nx+Math.min(g.nx-1,Math.max(0,Math.floor(x/g.cx)))];};
    const parts=grids.flatMap(g=>g.sources.filter(src=>!src.p.mate).map(src=>{let max=0,sum=0,n=0;const {nx,ny,cx,cy,solid,base}=g;
      const i0=Math.max(0,Math.floor(src.x/cx)),i1=Math.min(nx-1,Math.max(i0,Math.ceil((src.x+src.w)/cx)-1)),j0=Math.max(0,Math.floor(src.y/cy)),j1=Math.min(ny-1,Math.max(j0,Math.ceil((src.y+src.h)/cy)-1));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){if(!solid[j*nx+i])continue;const v=T[base+j*nx+i];sum+=v;n++;if(v>max)max=v;}
      const area=src.w*src.h/100; // cm²
      const hs=P.hasHeatsink?.(src.c),G=hs?1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)):0;
      return {board:g.id,heatsink:hs?{thetaSa:src.c.heatsinkThetaSa,thetaCs:src.c.heatsinkThetaCs,heatW:G*(n?sum/n:0)}:null,id:src.c.id,name:src.c.name,side:src.p.side||'top',x:src.x+src.w/2,y:src.y+src.h/2,power:src.power,density:area>0?src.power/area:0,dtAvg:n?sum/n:0,dtMax:max,tMax:s.ambientC+max,tAvg:s.ambientC+(n?sum/n:0),missing:src.layout?false:(P.componentPower?P.componentPower(src.c,rows).source==='missing':src.c.powerW===null)&&!P.powerOptional?.(src.c),pa:src.layout?null:P.componentPower?.(src.c,rows).pa||null,layout:!!src.layout};
    })).sort((a,z)=>z.dtMax-a.dtMax||z.power-a.power);
    const hRadAmbient=eps*SIGMA*4*Ta**3,G=P.boardGeom;
    // Upper bound on what the boards can shed if they were perfectly isothermal at the scale limit (exposed faces).
    const limitC=(P.thermalScale?.max??110),dLimit=Math.max(0,limitC-s.ambientC),boardArea=Math.max(0,specs.reduce((a,x)=>a+2*(G?G.netArea(state,x.id):x.board.width*x.board.height)/1e6,0)-2*overlapM2),Tl=Ta+dLimit;
    const sinkG=grids.reduce((a,g)=>a+g.sources.reduce((b,src)=>b+(P.hasHeatsink?.(src.c)&&!src.p.mate?1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)):0),0),0);
    const capacityW=boardArea*(s.hConvWm2K*dLimit+eps*SIGMA*(Tl**4-Ta**4))+sinkG*dLimit,hRadLimit=dLimit>0?eps*SIGMA*(Tl**4-Ta**4)/dLimit:0;
    const requiredHConv=dLimit>0&&boardArea>0?Math.max(0,(totalW-sinkG*dLimit)/(boardArea*dLimit)-hRadLimit):Infinity;
    return {nx:m.nx,ny:m.ny,cx:m.cx,cy:m.cy,T:m.T,solid:m.solid,boards,stack:sb?{gapMm,overlapMm2:overlapM2*1e6,b2bConductanceWK:b2bG}:null,ambientC:s.ambientC,totalW,peakDt:peak,peakC:s.ambientC+peak,peakAt,parts,iterations,converged,settings:s,spreadingMm:Math.sqrt(grids[0].kt/(2*(s.hConvWm2K+hRadAmbient)))*1000,convectionW:convW,radiationW:radW,heatsinkW:sinkW,heatsinkG:sinkG,capacityW,capacityLimitC:limitC,exposedAreaCm2:boardArea*1e4,requiredHConv,overheated:s.ambientC+peak>P.thermalScale.max,sample,Tall:T};
  }

  // Colour map (dark blue → cyan → green → yellow → red), value v in [0,1].
  const stops=[[0,[22,38,92]],[.25,[24,130,190]],[.5,[46,190,120]],[.75,[245,205,60]],[1,[220,45,40]]];
  function color(v){v=Math.min(1,Math.max(0,v));for(let i=1;i<stops.length;i++)if(v<=stops[i][0]){const [a,ca]=stops[i-1],[b,cb]=stops[i],f=(v-a)/(b-a);return ca.map((x,k)=>Math.round(x+(cb[k]-x)*f));}return stops.at(-1)[1];}
  // Fixed display scale in absolute °C (colours only; computed temperatures are never altered).
  P.thermalScale={min:0,max:110,over:[200,40,210]};
  function tempColor(c){return c>P.thermalScale.max?P.thermalScale.over:color((c-P.thermalScale.min)/(P.thermalScale.max-P.thermalScale.min));}
  P.thermal={solve,color,tempColor,partPower};
})(window.Planner);
