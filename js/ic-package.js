(function(P){
  'use strict';
  // All geometry fits within the configured IC envelope, including SOT leads.
  P.icGeometry=c=>{
    const w=c.icWidth,h=c.icHeight,pads=[];
    if(c.icPackage==='Hole')return {body:{x:0,y:0,w,h},pads,hole:{cx:w/2,cy:h/2,r:c.holeDiameter/2,pad:c.padDiameter/2}};
    const body=c.icPackage==='SOT'?{x:w*.18,y:0,w:w*.64,h}:c.icPackage==='TQFP'?{x:w*.18,y:h*.18,w:w*.64,h:h*.64}:{x:0,y:0,w,h};
    if(c.icPackage==='SOT')for(let i=0;i<c.icPinCount/2;i++){
      const pitch=h/(c.icPinCount/2+1),height=pitch*.45,y=(i+1)*pitch-height/2;
      pads.push({x:0,y,w:w*.22,h:height},{x:w*.78,y,w:w*.22,h:height});
    }
    if(c.icPackage==='TQFP')for(let i=0;i<c.icPinCount/4;i++){
      const n=c.icPinCount/4, px=w*.64/(n+1),py=h*.64/(n+1),x=w*.18+(i+1)*px,y=h*.18+(i+1)*py;
      pads.push({x:x-px*.225,y:0,w:px*.45,h:h*.22},{x:x-px*.225,y:h*.78,w:px*.45,h:h*.22},{x:0,y:y-py*.225,w:w*.22,h:py*.45},{x:w*.78,y:y-py*.225,w:w*.22,h:py*.45});
    }
    return {body,pads};
  };
  P.icRect=(r,c,rotation)=>{
    if(rotation===90)return {x:c.icHeight-r.y-r.h,y:r.x,w:r.h,h:r.w};
    if(rotation===180)return {x:c.icWidth-r.x-r.w,y:c.icHeight-r.y-r.h,w:r.w,h:r.h};
    if(rotation===270)return {x:r.y,y:c.icWidth-r.x-r.w,w:r.h,h:r.w};
    return {...r};
  };
})(window.Planner);
(function(P){
  'use strict';
  // Realistic planning models for RF connectors, shared by the 2D and 3D placement views.
  // Local frame: u across the part, v into the board (SMA: v=0 is the board edge, barrel at v<0;
  // IPEX: origin at the footprint centre). z is absolute for a top-mounted part (board top = t);
  // a bottom-mounted part mirrors z about the board centre (z' = t - z).
  const GOLD='#d9b45a',GOLD_DARK='#b8923c',COPPER='#c98a4b',STEEL='#c9cfd6',PTFE='#f2f0ea',LCP='#e6dcc2';
  P.rfConnectorKind=c=>c?.type==='SMA Edge Mount'?'sma':c?.type==='IPEX'?'ipex':null;
  P.ioKind=c=>({'Shield Can':'shield','Power Jack':'power','RJ45 Jack':'rj45','USB Receptacle':'usb','HDMI Receptacle':'hdmi','SIM Card Slot':'sim','SD Card Slot':'sd'})[c?.type]||null;
  const STEEL2='#c3c9d0',DARK='#121417',GOLD2='#e0bd55';
  // I/O connector / card-slot models. Edge parts (RJ45, USB, HDMI): v=0 is the board edge, the mating face
  // sits slightly beyond it (v<0). Card slots: origin at the centre, card opening on the −v side.
  function ioModel(c,t){
    const kind=P.ioKind(c),variant=P.ioVariant(c)||[null,'',c.icWidth,c.icHeight,c.icThickness],key=variant?.[0],W=c.icWidth,L=c.icHeight,H=Math.max(.3,c.icThickness),parts=[];
    const su=W/variant[2],sz=H/variant[4],box=(name,u0,u1,v0,v1,z0,z1,color)=>parts.push({type:'box',name,u0,u1,v0,v1,z0:t+z0,z1:t+z1,color});
    const pad=(u0,u1,v0,v1,both=false,color=COPPER)=>{parts.push({type:'pad',u0,u1,v0,v1,z:t,color});if(both)parts.push({type:'pad',u0,u1,v0,v1,z:0,color});};
    // Decals: flat faces drawn in list order on top of the shell face they sit on (mouth details, markings).
    const front=(f,name,u0,u1,z0,z1,color)=>parts.push({type:'decal',plane:'front',name,u0,u1,v:-f,z0:t+z0,z1:t+z1,color});
    const top=(name,u0,u1,v0,v1,color)=>parts.push({type:'decal',plane:'top',name,u0,u1,v0,v1,z:t+H,color});
    const frontCircle=(f,name,cu,cz,r,color)=>parts.push({type:'decal',plane:'front',shape:'circle',name,cu,cz:t+cz,r,v:-f,u0:cu-r,u1:cu+r,z0:t+cz-r,z1:t+cz+r,color});
    const topCircle=(name,cu,cv,r,color)=>parts.push({type:'decal',plane:'top',shape:'circle',name,cu,cv,r,u0:cu-r,u1:cu+r,v0:cv-r,v1:cv+r,z:t+H,color});
    // Common shell surface details seen from above: spring tabs near the mouth and a seam / emboss.
    const shellTop=(f,tabs,embossInset)=>{for(const u of tabs)top('Spring tab',u-.6*su,u+.6*su,-f+.4,-f+2.2*Math.min(1,L/8),'#8f98a3');
      if(embossInset)top('Emboss',-W/2+embossInset,W/2-embossInset,-f+Math.min(4,L*.3),L-Math.min(2,L*.15),'#b3bac2');
      top('Seam',-.12,.12,Math.min(4,L*.3),L-.4,'#9aa3ad',.025);};
    if(kind==='shield'){
      const {wall,lid}=P.shieldRules,two=c.shieldStyle==='two',op=c.shieldSeeThrough?.3:1,NICKEL='#b9c1ca';
      // Solder fence: pad segments along the wall line.
      const seg=(len,n)=>Array.from({length:n},(_,i)=>-len/2+len*(i+.5)/n);
      for(const u of seg(W-1,Math.max(2,Math.round(W/2.2)))){pad(u-.6,u+.6,-L/2-.15,-L/2+.45);pad(u-.6,u+.6,L/2-.45,L/2+.15);}
      for(const v of seg(L-1,Math.max(2,Math.round(L/2.2)))){pad(-W/2-.15,-W/2+.45,v-.6,v+.6);pad(W/2-.45,W/2+.15,v-.6,v+.6);}
      const wallColor=two?'#a9b2bc':NICKEL,wallTop=two?H-lid:H;
      for(const [u0,u1,v0,v1] of [[-W/2,W/2,-L/2,-L/2+wall],[-W/2,W/2,L/2-wall,L/2],[-W/2,-W/2+wall,-L/2+wall,L/2-wall],[W/2-wall,W/2,-L/2+wall,L/2-wall]])parts.push({type:'box',name:two?'Shield frame':'Shield wall',u0,u1,v0,v1,z0:t,z1:t+wallTop,color:wallColor,opacity:op});
      const e=two?.15:0;parts.push({type:'box',name:two?'Shield lid (removable)':'Shield lid',u0:-W/2-e,u1:W/2+e,v0:-L/2-e,v1:L/2+e,z0:t+H-lid,z1:t+H,color:NICKEL,opacity:op});
      // Perforation grid on the lid, leaving a solid pick-up area in the middle.
      const pitch=1.6,r=.35,inset=1.2,pick=Math.min(6,Math.min(W,L)*.3);
      for(let u=-W/2+inset;u<=W/2-inset+1e-6;u+=pitch)for(let v=-L/2+inset;v<=L/2-inset+1e-6;v+=pitch){if(Math.abs(u)<pick/2+.4&&Math.abs(v)<pick/2+.4)continue;parts.push({type:'decal',plane:'top',shape:'circle',name:'Vent hole',cu:u,cv:v,r,u0:u-r,u1:u+r,v0:v-r,v1:v+r,z:t+H,color:'#4b545e',opacity:op});}
      parts.push({type:'decal',plane:'top',name:'Pick-up area',u0:-pick/2,u1:pick/2,v0:-pick/2,v1:pick/2,z:t+H,color:'#c9d0d8',opacity:op});
      if(two){for(const u of seg(W-2,Math.max(2,Math.round(W/5))))for(const sv of [-1,1])parts.push({type:'decal',plane:'top',shape:'circle',name:'Lock dimple',cu:u,cv:sv*(L/2-.5),r:.3,u0:u-.3,u1:u+.3,v0:sv*(L/2-.5)-.3,v1:sv*(L/2-.5)+.3,z:t+H,color:'#8c959f',opacity:op});}
      else for(const [su2,sv2] of [[-1,-1],[1,-1],[-1,1],[1,1]])parts.push({type:'decal',plane:'top',name:'Corner relief',u0:su2>0?W/2-.9:-W/2,u1:su2>0?W/2:-W/2+.9,v0:sv2>0?L/2-.9:-L/2,v1:sv2>0?L/2:-L/2+.9,z:t+H,color:'#6f7882',opacity:op});
      return {kind:'shield',origin:'center',overhang:0,parts};
    }
    if(kind==='power'){
      const f=.5,BLACK='#1d2024';
      if(key==='tb2'){
        for(const sgn of [-1,1]){const u=sgn*2.54*su;pad(u-1.1,u+1.1,L*.55-1.1,L*.55+1.1,true);}
        box('Terminal body',-W/2,W/2,-f,L,0,H,'#2f8f4e');
        for(const sgn of [-1,1]){const u=sgn*2.54*su;front(f,'Wire entry',u-1.6*su,u+1.6*su,1.3*sz,4.6*sz,DARK);front(f,'Clamp',u-1.2*su,u+1.2*su,2.1*sz,3.8*sz,'#8a939d');
          topCircle('Screw head',u,L*.42,1.7*su,'#c3c9d0');top('Screw slot',u-1.2*su,u+1.2*su,L*.42-.18,L*.42+.18,'#4b535c');}
        top('Pitch rib',-.25,.25,0,L,'#277a42');
        return {kind:'power',origin:'edge',overhang:f,parts};
      }
      const smt=key==='dc135',barrelR=(smt?1.9:3.15)*Math.min(su,sz),pinR=key==='dc25'?1.25:key==='dc21'?1.05:.68,cz=smt?H*.5:H*.58;
      if(smt){for(const [u,v] of [[-W/2-.3,L*.25],[W/2+.3,L*.25],[-W/2-.3,L*.75],[W/2+.3,L*.75]])pad(u-.8,u+.8,v-.9,v+.9);}
      else{pad(-1.5*su,1.5*su,L-2.6,L-1.2,true);pad(-1.5*su,1.5*su,L*.42-.7,L*.42+.7,true);pad(W/2-1.6*su,W/2+.2,L*.62-1.5,L*.62+1.5,true);}
      box('Jack body',-W/2,W/2,-f,L,0,H,BLACK);
      frontCircle(f,'Barrel opening',0,cz,barrelR,'#08090a');frontCircle(f,'Center pin',0,cz,pinR*Math.min(su,sz),'#d4d9de');
      top('Body mould',-W/2+.8,W/2-.8,1.5,L-1.5,'#25292e');
      return {kind:'power',origin:'edge',overhang:f,parts};
    }
    if(kind==='rj45'){
      const f=1.2,open=8.3*sz,ob=1.6*sz;
      for(let i=0;i<8;i++){const u=(-4.445+i*1.27)*su,v=L-3-(i%2)*1.6;pad(u-.45,u+.45,v-.45,v+.45,true);}
      for(const sgn of [-1,1]){pad(sgn*5.7*su-1.6,sgn*5.7*su+1.6,L-9.5-1.6,L-9.5+1.6,true,'#2a2f35');pad(sgn*(W/2-.8)-.8,sgn*(W/2-.8)+.8,L*.35-1.1,L*.35+1.1,true);}
      box('Shield',-W/2,W/2,-f,L,0,H,STEEL2);shellTop(f,[-W*.3,W*.3],1.4);
      for(let i=0;i<4;i++)top('Vent',-W/2+2.2+i*(W-4.4)/3.5,-W/2+2.2+i*(W-4.4)/3.5+1.6,L-5.5,L-3.2,'#99a2ac');
      front(f,'Plug opening',-5.85*su,5.85*su,ob,ob+open,DARK);front(f,'Latch slot',-1.6*su,1.6*su,ob-1.3*sz,ob,DARK);
      front(f,'Contacts',-4.2*su,4.2*su,ob+open-1.7*sz,ob+open-.7*sz,GOLD2);
      front(f,'LED (link)',-W/2+.8,-W/2+2.4,H-2.4*sz,H-1.2*sz,'#3ddc84');front(f,'LED (activity)',W/2-2.4,W/2-.8,H-2.4*sz,H-1.2*sz,'#f5c542');
      return {kind:'rj45',origin:'edge',overhang:f,parts};
    }
    if(kind==='usb'){
      if(key==='a'){const f=1;for(let i=0;i<4;i++){const u=(-3.5+i*2.33)*su;pad(u-.6,u+.6,L-3.1,L-1.9,true);}
        for(const sgn of [-1,1])pad(sgn*(W/2-.5)-.8,sgn*(W/2-.5)+.8,L*.45-1.3,L*.45+1.3,true);
        box('Shell',-W/2,W/2,-f,L,0,H,STEEL2);shellTop(f,[-W*.25,W*.25],1.1);const ob=.9*sz,oh=5.12*sz,tz=ob+1.6*sz;
        front(f,'Opening',-6*su,6*su,ob,ob+oh,DARK);front(f,'Tongue',-5.5*su,5.5*su,tz,tz+1.84*sz,'#f2f2f2');front(f,'Contacts',-4.6*su,4.6*su,tz+1.5*sz,tz+1.84*sz,GOLD2);
        return {kind:'usb',origin:'edge',overhang:f,parts};}
      const f=key==='microb'?.4:.6;
      for(let i=0;i<(key==='microb'?5:12);i++){const n=key==='microb'?5:12,pitch=key==='microb'?.65:.5,u=(i-(n-1)/2)*pitch*su;pad(u-.14,u+.14,L-1,L+.4);}
      for(const sgn of [-1,1]){pad(sgn*(W/2)-.4,sgn*(W/2)+.4,1.2,2.4,true);pad(sgn*(W/2)-.4,sgn*(W/2)+.4,L-2.6,L-1.6,true);}
      box('Shell',-W/2,W/2,-f,L,0,H,STEEL2);shellTop(f,key==='microb'?[0]:[-W*.22,W*.22],key==='microb'?0:.8);
      if(key==='microb'){front(f,'Opening (upper)',-3.4*su,3.4*su,.95*sz,1.95*sz,DARK);front(f,'Opening (lower)',-2.8*su,2.8*su,.35*sz,.95*sz,DARK);front(f,'Tongue',-2.4*su,2.4*su,1.35*sz,1.6*sz,'#3d4552');}
      else{front(f,'Opening',-(W/2-.45),W/2-.45,.4*sz,H-.4*sz,DARK);front(f,'Tongue',-(W/2-1.9),W/2-1.9,H/2-.35*sz,H/2+.35*sz,'#454d5a');front(f,'Contacts',-(W/2-2.3),W/2-2.3,H/2+.2*sz,H/2+.35*sz,GOLD2);}
      return {kind:'usb',origin:'edge',overhang:f,parts};
    }
    if(kind==='hdmi'){
      const f=key==='a'?.8:.5,n=19,pitch=key==='a'?.5:key==='mini'?.4:.4;
      for(let i=0;i<n;i++){const u=(i-(n-1)/2)*pitch*su,v=L-.6-(i%2)*1;pad(u-.13,u+.13,v-.5,v+.5);}
      for(const sgn of [-1,1]){pad(sgn*(W/2-.3)-.6,sgn*(W/2-.3)+.6,1.2,3.2,true);pad(sgn*(W/2-.3)-.6,sgn*(W/2-.3)+.6,L-3.8,L-2.4,true);}
      box('Shell',-W/2,W/2,-f,L,0,H,STEEL2);shellTop(f,[-W*.28,0,W*.28],1.2);
      const wTop=W/2-.95*su,wBot=W/2-2.3*su;
      front(f,'Opening (upper)',-wTop,wTop,.36*H,.87*H,DARK);front(f,'Opening (lower)',-wBot,wBot,.13*H,.36*H,DARK);
      front(f,'Tongue',-(wBot-.3*su),wBot-.3*su,.42*H,.6*H,'#4a525e');front(f,'Contacts',-(wBot-.7*su),wBot-.7*su,.55*H,.6*H,GOLD2);
      return {kind:'hdmi',origin:'edge',overhang:f,parts};
    }
    // Card slots (SIM / SD)
    const card={nano:[12.3,8.8],micro:kind==='sim'?[15,12]:[11,15],sd:[24,32]}[key]||[W*.85,L*.7],cw=Math.min(card[0]*su,W-.6),cl=Math.min(card[1]*(L/variant[3]),L-.3);
    const nPads=kind==='sim'?6:(key==='sd'?9:8),pitch=(W-2)/(nPads);
    for(let i=0;i<nPads;i++){const u=-W/2+1+pitch*(i+.5);pad(u-pitch*.3,u+pitch*.3,L/2,L/2+1.2);}
    for(const sgn of [-1,1]){pad(sgn*(W/2+.1)-.5,sgn*(W/2+.1)+.5,-L/2+.6,-L/2+2,false);pad(sgn*(W/2+.1)-.5,sgn*(W/2+.1)+.5,L/2-2.2,L/2-.8,false);}
    box('Shell',-W/2,W/2,-L/2,L/2,0,H,STEEL2);
    top(kind==='sim'?'SIM card outline':'Card outline',-cw/2,cw/2,-L/2,-L/2+cl,'#aab2bb');
    front(L/2,'Card opening',-(cw/2+.15),cw/2+.15,.22*H,H-.22*H,DARK);
    top('Push-push mark',-.8,.8,-L/2+cl*.55,-L/2+cl*.55+1.6,'#7c8691');
    return {kind,origin:'center',overhang:0,parts};
  }
  P.connectorModel=(c,t)=>{
    if(P.ioKind(c))return ioModel(c,t);
    const kind=P.rfConnectorKind(c);if(!kind)return null;
    if(kind==='sma'){
      const w=c.icWidth,L=c.icHeight,s=w/6.35,tc=t/2,leg=Math.min(1.35*s,w/3),flange=1.6*s,barrel=6.4*s,r=2.9*s;
      return {kind,origin:'edge',overhang:flange+barrel,parts:[
        {type:'pad',u0:-w/2-.15,u1:-w/2+leg+.15,v0:0,v1:L+.15,z:t,color:COPPER},{type:'pad',u0:w/2-leg-.15,u1:w/2+.15,v0:0,v1:L+.15,z:t,color:COPPER},
        {type:'pad',u0:-.55*s,u1:.55*s,v0:0,v1:Math.min(L,3.4*s)+.15,z:t,color:COPPER},
        {type:'pad',u0:-w/2-.15,u1:-w/2+leg+.15,v0:0,v1:L+.15,z:0,color:COPPER},{type:'pad',u0:w/2-leg-.15,u1:w/2+.15,v0:0,v1:L+.15,z:0,color:COPPER},
        {type:'box',name:'GND leg',u0:-w/2,u1:-w/2+leg,v0:0,v1:L,z0:t,z1:t+.5*s,color:GOLD},{type:'box',name:'GND leg',u0:w/2-leg,u1:w/2,v0:0,v1:L,z0:t,z1:t+.5*s,color:GOLD},
        {type:'box',name:'GND leg',u0:-w/2,u1:-w/2+leg,v0:0,v1:L,z0:-.5*s,z1:0,color:GOLD},{type:'box',name:'GND leg',u0:w/2-leg,u1:w/2,v0:0,v1:L,z0:-.5*s,z1:0,color:GOLD},
        {type:'box',name:'Center pin',u0:-.38*s,u1:.38*s,v0:-.2,v1:Math.min(L,3.4*s),z0:t,z1:t+.3*s,color:'#f0cf73'},
        {type:'box',name:'Flange',u0:-w/2,u1:w/2,v0:-flange,v1:0,z0:tc-w/2,z1:tc+w/2,color:GOLD_DARK},
        {type:'hcyl',name:'Threaded barrel 1/4"-36',r,v0:-flange,v1:-flange-barrel,zc:tc,color:GOLD,thread:.706*s,dielectric:2.05*s,pin:.64*s}
      ]};
    }
    const w=c.icWidth,h=c.icHeight,s=Math.min(w/3,h/2.6);
    return {kind,origin:'center',overhang:0,parts:[
      {type:'pad',u0:-1.55*s,u1:-.95*s,v0:-1.15*s,v1:1.15*s,z:t,color:COPPER},{type:'pad',u0:.95*s,u1:1.55*s,v0:-1.15*s,v1:1.15*s,z:t,color:COPPER},{type:'pad',u0:-.4*s,u1:.4*s,v0:.85*s,v1:1.35*s,z:t,color:COPPER},
      {type:'box',name:'GND tab',u0:-1.5*s,u1:-1*s,v0:-1.05*s,v1:1.05*s,z0:t,z1:t+.2*s,color:STEEL},{type:'box',name:'GND tab',u0:1*s,u1:1.5*s,v0:-1.05*s,v1:1.05*s,z0:t,z1:t+.2*s,color:STEEL},
      {type:'box',name:'Signal tab',u0:-.3*s,u1:.3*s,v0:.9*s,v1:1.3*s,z0:t,z1:t+.15*s,color:'#f0cf73'},
      {type:'box',name:'LCP base',u0:-1*s,u1:1*s,v0:-1.3*s,v1:1*s,z0:t,z1:t+.45*s,color:LCP},
      {type:'vcyl',name:'Socket shell',uc:0,vc:-.15*s,r:1*s,z0:t+.45*s,z1:t+Math.max(.5*s,c.icThickness),color:STEEL,inner:.62*s,pin:.2*s}
    ]};
  };
  // Transform from the connector's local frame to board XY for a placement p (size from footprint).
  P.connectorFrame=(p,model)=>{
    const rot=p.rotation||0,s=rot%180?{w:p.height,h:p.width}:{w:p.width,h:p.height};
    const origin=model.origin==='center'?{x:p.x+s.w/2,y:p.y+s.h/2}:rot===0?{x:p.x+s.w/2,y:p.y}:rot===90?{x:p.x+s.w,y:p.y+s.h/2}:rot===180?{x:p.x+s.w/2,y:p.y+s.h}:{x:p.x,y:p.y+s.h/2};
    const a=rot*Math.PI/180,cos=Math.round(Math.cos(a)),sin=Math.round(Math.sin(a));
    return {origin,rot,map:(u,v)=>({x:origin.x+u*cos-v*sin,y:origin.y+u*sin+v*cos})};
  };
})(window.Planner);
