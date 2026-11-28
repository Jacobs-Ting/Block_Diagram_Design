(function(P){
  'use strict';
  const size=p=>p.rotation%180?{w:p.height,h:p.width}:{w:p.width,h:p.height};
  const rect=p=>({...size(p),x:p.x,y:p.y});
  const hit=(a,b)=>a.x<b.x+b.w-1e-8&&a.x+a.w>b.x+1e-8&&a.y<b.y+b.h-1e-8&&a.y+a.h>b.y+1e-8;
  const side=p=>p.side||'top';
  function zones(p,c){const r=rect(p),out=[];if(c.keepOutSame){const m=c.keepOutMargin;out.push({x:r.x-m,y:r.y-m,w:r.w+2*m,h:r.h+2*m,side:side(p),owner:p.componentId,kind:'same'});}if(c.keepOutOpposite)out.push({...r,side:side(p)==='top'?'bottom':'top',owner:p.componentId,kind:'opposite'});return out;}
  function conflict(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId);if(!c)return '找不到元件';
    for(const other of state.placements){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId);if(!owner)continue;
      if(zones(other,owner).some(z=>z.side===side(p)&&hit(z,rect(p))))return `進入 ${owner.name} 的 Keep Out 區域`;
      if(zones(p,c).some(z=>z.side===side(other)&&hit(z,rect(other))))return `${c.name} 的 Keep Out 區域會涵蓋 ${owner.name}`;
    }return '';
  }
  function valid(p,state=P.state){if(!['x','y','width','height','rotation'].every(k=>Number.isFinite(p[k]))||p.width<=0||p.height<=0||![0,90,180,270].includes(p.rotation)||!['top','bottom'].includes(side(p)))return '擺件座標或尺寸無效';const s=size(p),b=state.board;if(p.x<0||p.y<0||p.x+s.w>b.width+1e-8||p.y+s.h>b.height+1e-8)return 'IC 超出電路板範圍';return conflict(p,state);}
  function all(state=P.state){for(const p of state.placements){const message=valid(p,state);if(message)return message;}return '';}
  function findSpace(p,state=P.state){
    const c=state.components.find(c=>c.id===p.componentId),s=size(p),xs=new Set([p.x,0,state.board.width-s.w]),ys=new Set([p.y,0,state.board.height-s.h]);
    const margin=c.keepOutSame?c.keepOutMargin:0;
    for(const other of state.placements){if(other.componentId===p.componentId)continue;const owner=state.components.find(c=>c.id===other.componentId),r=rect(other);
      // Obstacle edges plus the candidate's own clearance cover free rectangular corners.
      for(const z of [r,...zones(other,owner)]){for(const pad of [0,margin]){xs.add(z.x+z.w+pad);xs.add(z.x-s.w-pad);ys.add(z.y+z.h+pad);ys.add(z.y-s.h-pad);}}
    }
    for(const y of ys)for(const x of xs){const q={...p,x,y};if(!valid(q,state))return q;}return null;
  }
  P.boardRules={size,rect,zones,conflict,valid,all,findSpace};
  P.componentExtraDefaults={keepOutSame:false,keepOutOpposite:false,keepOutMargin:1,cpuCores:null,cpuClockMHz:null,memoryCapacity:null,memoryUnit:'GB',powerW:null,powerMaxW:null,heatsinkThetaSa:null,heatsinkThetaCs:.5,heatsinkHeightMm:8};
  // Power: typical (powerW) and optional peak (powerMaxW) dissipation in watts.
  // Heat sink: sink-to-ambient θsa (null = none), interface θcs and fin height, all per component.
  P.heatsinkPresets=[['none','無散熱片',null,8],['small','小型散熱片 15×15×10 mm（自然對流）',25,10],['medium','中型散熱片 30×30×10 mm（自然對流）',12,10],['large','大型鰭片 40×40×15 mm（自然對流）',6,15],['fan','散熱片＋風扇 40×40 mm',2.5,20]];
  P.validHeatsink=c=>(c.heatsinkThetaSa===null||Number.isFinite(c.heatsinkThetaSa)&&c.heatsinkThetaSa>=.05&&c.heatsinkThetaSa<=200)&&Number.isFinite(c.heatsinkThetaCs)&&c.heatsinkThetaCs>=0&&c.heatsinkThetaCs<=50&&Number.isFinite(c.heatsinkHeightMm)&&c.heatsinkHeightMm>=.5&&c.heatsinkHeightMm<=100;
  P.hasHeatsink=c=>!!c&&Number.isFinite(c.heatsinkThetaSa)&&c.heatsinkThetaSa>0&&!P.isScrewHole?.(c)&&!P.rfConnectorKind?.(c)&&!P.ioKind?.(c);
  P.validPower=c=>[c.powerW,c.powerMaxW].every(v=>v===null||Number.isFinite(v)&&v>=0&&v<=1000)&&!(c.powerW!==null&&c.powerMaxW!==null&&c.powerMaxW<c.powerW);
  // Parse a legacy free-text power value such as "3 W", "500 mW" or "1.2W" into watts.
  P.parsePowerW=text=>{const m=String(text??'').match(/(\d+(?:\.\d+)?)\s*(mW|W|kW)\b/i);if(!m)return null;const v=Number(m[1]),u=m[2].toLowerCase();return u==='mw'?v/1000:u==='kw'?v*1000:v;};
  // Parts that dissipate no meaningful power on their own (no open item when left blank).
  P.powerOptional=c=>!!c&&(c.category==='Mechanical'||c.category==='Connector'||P.isPassive?.(c)||['Antenna','GNSS Antenna','Filter','Duplexer','Balun'].includes(c.type));
  P.validComponentExtras=c=>typeof c.keepOutSame==='boolean'&&typeof c.keepOutOpposite==='boolean'&&Number.isFinite(c.keepOutMargin)&&c.keepOutMargin>=0&&c.keepOutMargin<=1000&&(c.cpuCores===null||Number.isInteger(c.cpuCores)&&c.cpuCores>=1&&c.cpuCores<=1024)&&(c.cpuClockMHz===null||Number.isFinite(c.cpuClockMHz)&&c.cpuClockMHz>0&&c.cpuClockMHz<=100000)&&(c.memoryCapacity===null||Number.isFinite(c.memoryCapacity)&&c.memoryCapacity>0&&c.memoryCapacity<=1e9)&&['Mb','Gb','MB','GB','TB'].includes(c.memoryUnit)&&P.validPower(c)&&P.validHeatsink(c)&&(!P.isShield?.(c)||P.validShield(c))&&(!P.ioVariants?.[c.type]||(P.ioVariants[c.type].some(v=>v[0]===c.connectorVariant)))&&(!P.isScrewHole?.(c)||P.validScrewHole(c));
  // Shield-can enclosure check: a same-side part overlapping a shield must sit fully inside its inner area
  // (wall + side clearance) and be low enough to clear the lid. Parts inside do not count as collisions.
  P.shieldCheck=(state=P.state)=>{
    const comp=id=>state.components.find(c=>c.id===id),rect=p=>{const w=p.rotation%180?p.height:p.width,h=p.rotation%180?p.width:p.height;return {x:p.x,y:p.y,w,h};};
    const result=[],inside=new Set();
    for(const sp of state.placements){const sc=comp(sp.componentId);if(!P.isShield?.(sc))continue;
      const r=rect(sp),{wall,lid,sideClearance,lidClearance}=P.shieldRules,inset=wall+sideClearance,inner={x:r.x+inset,y:r.y+inset,w:r.w-2*inset,h:r.h-2*inset},clear=sc.icThickness-lid-lidClearance;
      const entry={shieldId:sc.id,name:sc.name,innerHeight:clear,enclosed:[],straddle:[],tooTall:[]};
      for(const p of state.placements){if(p===sp||(p.side||'top')!==(sp.side||'top'))continue;const c=comp(p.componentId);if(!c||P.isShield(c))continue;const q=rect(p);
        const overlap=q.x<r.x+r.w&&q.x+q.w>r.x&&q.y<r.y+r.h&&q.y+q.h>r.y;if(!overlap)continue;
        const within=q.x>=inner.x-1e-9&&q.y>=inner.y-1e-9&&q.x+q.w<=inner.x+inner.w+1e-9&&q.y+q.h<=inner.y+inner.h+1e-9;
        const height=(c.icThickness||0)+(P.hasHeatsink?.(c)?c.heatsinkHeightMm:0);
        if(!within)entry.straddle.push(c.name);else{entry.enclosed.push(c.name);inside.add(`${sc.id}|${c.id}`);if(height>clear+1e-9)entry.tooTall.push(`${c.name}（${height} mm > ${Math.max(0,clear).toFixed(2)} mm）`);}}
      result.push(entry);}
    return {shields:result,isInside:(shieldId,id)=>inside.has(`${shieldId}|${id}`),issues:result.flatMap(e=>[...e.straddle.map(n=>`${n}：跨越屏蔽罩「${e.name}」的牆面`),...e.tooTall.map(n=>`${n}：高於屏蔽罩「${e.name}」內部淨高`)])};
  };
})(window.Planner);
