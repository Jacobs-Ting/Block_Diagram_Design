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
  P.thermalDefaults={ambientC:25,hConvWm2K:10,kInplaneWmK:30,emissivity:.9,usePeak:false};
  const SIGMA=5.670374419e-8;
  P.validThermal=s=>!!s&&Number.isFinite(s.ambientC)&&s.ambientC>=-60&&s.ambientC<=150&&Number.isFinite(s.hConvWm2K)&&s.hConvWm2K>=1&&s.hConvWm2K<=10000
    &&Number.isFinite(s.kInplaneWmK)&&s.kInplaneWmK>=.1&&s.kInplaneWmK<=2000&&Number.isFinite(s.emissivity)&&s.emissivity>=0&&s.emissivity<=1&&typeof s.usePeak==='boolean';

  function partPower(c,usePeak,rows){if(P.componentPower){const q=P.componentPower(c,rows);const v=usePeak?q.peakHeatW:q.heatW;return Number.isFinite(v)?v:0;}const v=usePeak?(c.powerMaxW??c.powerW):c.powerW;return Number.isFinite(v)?v:0;}

  function solve(state=P.state,settings=state.thermal||P.thermalDefaults,{maxCells=9000,maxIterations=6000,tolerance=1e-5,initial=null}={}){
    const b=state.board,s={...P.thermalDefaults,...settings},find=id=>state.components.find(c=>c.id===id),rows=P.linkBudget?P.linkBudget.evaluate(state.linkBudget):[];
    const G=P.boardGeom,cuts=G?G.cutouts(state):[];
    const sources=state.placements.map(p=>{const c=find(p.componentId);if(P.isCutout?.(c))return null;const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height;return c&&{p,c,x:p.x,y:p.y,w,h,power:partPower(c,s.usePeak,rows)};}).filter(Boolean);
    const totalW=sources.reduce((sum,x)=>sum+x.power,0);
    // Grid: square cells, at most maxCells, at least 0.25 mm.
    const dx=Math.max(.25,Math.sqrt(b.width*b.height/maxCells)),nx=Math.max(4,Math.ceil(b.width/dx)),ny=Math.max(4,Math.ceil(b.height/dx)),cx=b.width/nx,cy=b.height/ny;
    const q=new Float64Array(nx*ny),cellArea=(cx/1000)*(cy/1000),areaTop=new Float64Array(nx*ny).fill(1),areaBottom=new Float64Array(nx*ny).fill(1);
    // Board material mask: cells whose centre lies outside the outline or inside a cutout are removed (adiabatic edges).
    const solid=new Uint8Array(nx*ny).fill(1);if(G)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)solid[j*nx+i]=G.solidAt(state,(i+.5)*cx,(j+.5)*cy,cuts)?1:0;
    for(let k=0;k<nx*ny;k++)if(!solid[k]){areaTop[k]=0;areaBottom[k]=0;}
    // Exposed component surface: its top replaces the board face it covers; its four sides add area.
    for(const src of sources){const height=Math.max(0,src.c.icThickness||0),extra=src.w*src.h>0?2*(src.w+src.h)*height/(src.w*src.h):0,arr=src.p.side==='bottom'?areaBottom:areaTop;if(!(extra>0))continue;
      const i0=Math.max(0,Math.floor(src.x/cx)),i1=Math.min(nx-1,Math.floor((src.x+src.w)/cx)),j0=Math.max(0,Math.floor(src.y/cy)),j1=Math.min(ny-1,Math.floor((src.y+src.h)/cy));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const ox=Math.min((i+1)*cx,src.x+src.w)-Math.max(i*cx,src.x),oy=Math.min((j+1)*cy,src.y+src.h)-Math.max(j*cy,src.y);if(ox>0&&oy>0)arr[j*nx+i]+=extra*ox*oy/(cx*cy);}}
    // Heat-sink conductance per unit area (W/m²K) over each sinked part's footprint.
    const sink=new Float64Array(nx*ny);
    for(const src of sources){if(!P.hasHeatsink?.(src.c))continue;const G=1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)),area=src.w*src.h;
      const i0=Math.max(0,Math.floor(src.x/cx)),i1=Math.min(nx-1,Math.floor((src.x+src.w)/cx)),j0=Math.max(0,Math.floor(src.y/cy)),j1=Math.min(ny-1,Math.floor((src.y+src.h)/cy));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const ox=Math.min((i+1)*cx,src.x+src.w)-Math.max(i*cx,src.x),oy=Math.min((j+1)*cy,src.y+src.h)-Math.max(j*cy,src.y);if(ox>0&&oy>0)sink[j*nx+i]+=G*(ox*oy/area)/cellArea;}}
    for(const src of sources){if(!(src.power>0))continue;
      const i0=Math.max(0,Math.floor(src.x/cx)),i1=Math.min(nx-1,Math.floor((src.x+src.w)/cx)),j0=Math.max(0,Math.floor(src.y/cy)),j1=Math.min(ny-1,Math.floor((src.y+src.h)/cy));
      // Power goes only into board cells (a footprint corner may overhang a curved edge); the total is preserved.
      const cells=[];let covered=0;for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const ox=Math.min((i+1)*cx,src.x+src.w)-Math.max(i*cx,src.x),oy=Math.min((j+1)*cy,src.y+src.h)-Math.max(j*cy,src.y);if(ox>0&&oy>0&&solid[j*nx+i]){cells.push([j*nx+i,ox*oy]);covered+=ox*oy;}}
      if(!cells.length){let best=-1,bd=Infinity;const mx=src.x+src.w/2,my=src.y+src.h/2;for(let k=0;k<nx*ny;k++)if(solid[k]){const d=Math.hypot(((k%nx)+.5)*cx-mx,(Math.floor(k/nx)+.5)*cy-my);if(d<bd){bd=d;best=k;}}if(best>=0)cells.push([best,1]),covered=1;}
      for(const [k,a] of cells)q[k]+=src.power*(a/covered)/cellArea;}
    const t=b.thickness/1000,kt=s.kInplaneWmK*t,ax=kt/((cx/1000)**2),ay=kt/((cy/1000)**2),h2=2*s.hConvWm2K,Ta=s.ambientC+273.15,eps=s.emissivity;
    // Effective surface coefficient per unit cell area at rise dT: convection + linearised radiation (secant form).
    const hLoss=(k,dT)=>{const T=Ta+Math.max(0,dT),hr=eps*SIGMA*(T*T+Ta*Ta)*(T+Ta);return (areaTop[k]+areaBottom[k])*(s.hConvWm2K+hr)+sink[k];};
    // Warm start from a previous solution on the same grid (e.g. while dragging parts).
    const T=initial&&initial.length===nx*ny?Float64Array.from(initial):new Float64Array(nx*ny);for(let k=0;k<nx*ny;k++)if(!solid[k])T[k]=0;let iterations=0,converged=totalW===0;
    if(totalW>0){
      // Over-relaxation factor near-optimal for this grid size.
      const omega=2/(1+Math.sin(Math.PI/Math.max(nx,ny)));
      for(;iterations<maxIterations;iterations++){
        let maxDelta=0,maxT=0;
        for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
          const k=j*nx+i;if(!solid[k])continue;let sum=0,diag=hLoss(k,T[k]);
          if(i>0&&solid[k-1]){sum+=ax*T[k-1];diag+=ax;}if(i<nx-1&&solid[k+1]){sum+=ax*T[k+1];diag+=ax;}
          if(j>0&&solid[k-nx]){sum+=ay*T[k-nx];diag+=ay;}if(j<ny-1&&solid[k+nx]){sum+=ay*T[k+nx];diag+=ay;}
          if(diag<=0)continue;
          const next=T[k]+omega*((sum+q[k])/diag-T[k]),d=Math.abs(next-T[k]);T[k]=next;if(d>maxDelta)maxDelta=d;if(next>maxT)maxT=next;
        }
        if(maxDelta<=tolerance*Math.max(1,maxT)){converged=true;iterations++;break;}
      }
    }
    let convW=0,radW=0,sinkW=0;for(let k=0;k<T.length;k++){const dT=Math.max(0,T[k]),Tk=Ta+dT,A=(areaTop[k]+areaBottom[k])*cellArea;convW+=A*s.hConvWm2K*dT;radW+=A*eps*SIGMA*(Tk**4-Ta**4);sinkW+=sink[k]*cellArea*dT;}
    let peak=0,peakAt={x:0,y:0};for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(solid[j*nx+i]&&T[j*nx+i]>peak){peak=T[j*nx+i];peakAt={x:(i+.5)*cx,y:(j+.5)*cy};}
    const sample=(x,y)=>T[Math.min(ny-1,Math.max(0,Math.floor(y/cy)))*nx+Math.min(nx-1,Math.max(0,Math.floor(x/cx)))];
    const parts=sources.map(src=>{let max=0,sum=0,n=0;
      const i0=Math.max(0,Math.floor(src.x/cx)),i1=Math.min(nx-1,Math.max(i0,Math.ceil((src.x+src.w)/cx)-1)),j0=Math.max(0,Math.floor(src.y/cy)),j1=Math.min(ny-1,Math.max(j0,Math.ceil((src.y+src.h)/cy)-1));
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){if(!solid[j*nx+i])continue;const v=T[j*nx+i];sum+=v;n++;if(v>max)max=v;}
      const area=src.w*src.h/100; // cm²
      const hs=P.hasHeatsink?.(src.c),G=hs?1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)):0;
      return {heatsink:hs?{thetaSa:src.c.heatsinkThetaSa,thetaCs:src.c.heatsinkThetaCs,heatW:G*(n?sum/n:0)}:null,id:src.c.id,name:src.c.name,side:src.p.side||'top',x:src.x+src.w/2,y:src.y+src.h/2,power:src.power,density:area>0?src.power/area:0,dtAvg:n?sum/n:0,dtMax:max,tMax:s.ambientC+max,tAvg:s.ambientC+(n?sum/n:0),missing:(P.componentPower?P.componentPower(src.c,rows).source==='missing':src.c.powerW===null)&&!P.powerOptional?.(src.c),pa:P.componentPower?.(src.c,rows).pa||null};
    }).sort((a,z)=>z.dtMax-a.dtMax||z.power-a.power);
    const hRadAmbient=eps*SIGMA*4*Ta**3;
    // Upper bound on what the board can shed if it were perfectly isothermal at the scale limit (both faces).
    const limitC=(P.thermalScale?.max??110),dLimit=Math.max(0,limitC-s.ambientC),boardArea=2*(G?G.netArea(state):b.width*b.height)/1e6,Tl=Ta+dLimit;
    const sinkG=sources.reduce((g,src)=>g+(P.hasHeatsink?.(src.c)?1/(src.c.heatsinkThetaSa+(src.c.heatsinkThetaCs||0)):0),0);
    const capacityW=boardArea*(s.hConvWm2K*dLimit+eps*SIGMA*(Tl**4-Ta**4))+sinkG*dLimit,hRadLimit=dLimit>0?eps*SIGMA*(Tl**4-Ta**4)/dLimit:0;
    const requiredHConv=dLimit>0?Math.max(0,(totalW-sinkG*dLimit)/(boardArea*dLimit)-hRadLimit):Infinity;
    return {nx,ny,cx,cy,T,solid,ambientC:s.ambientC,totalW,peakDt:peak,peakC:s.ambientC+peak,peakAt,parts,iterations,converged,settings:s,spreadingMm:Math.sqrt(kt/(2*(s.hConvWm2K+hRadAmbient)))*1000,convectionW:convW,radiationW:radW,heatsinkW:sinkW,heatsinkG:sinkG,capacityW,capacityLimitC:limitC,requiredHConv,overheated:s.ambientC+peak>P.thermalScale.max,sample};
  }

  // Colour map (dark blue → cyan → green → yellow → red), value v in [0,1].
  const stops=[[0,[22,38,92]],[.25,[24,130,190]],[.5,[46,190,120]],[.75,[245,205,60]],[1,[220,45,40]]];
  function color(v){v=Math.min(1,Math.max(0,v));for(let i=1;i<stops.length;i++)if(v<=stops[i][0]){const [a,ca]=stops[i-1],[b,cb]=stops[i],f=(v-a)/(b-a);return ca.map((x,k)=>Math.round(x+(cb[k]-x)*f));}return stops.at(-1)[1];}
  // Fixed display scale in absolute °C (colours only; computed temperatures are never altered).
  P.thermalScale={min:0,max:110,over:[200,40,210]};
  function tempColor(c){return c>P.thermalScale.max?P.thermalScale.over:color((c-P.thermalScale.min)/(P.thermalScale.max-P.thermalScale.min));}
  P.thermal={solve,color,tempColor,partPower};
})(window.Planner);
