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
  P.ioKind=c=>({'Shield Can':'shield','Power Jack':'power','RJ45 Jack':'rj45','USB Receptacle':'usb','HDMI Receptacle':'hdmi','SIM Card Slot':'sim','SD Card Slot':'sd','Spring Contact':'spring','Pogo Pin':'pogo','FPC Connector':'fpc','Tact Switch':'switch','Battery Connector':'battery',Microphone:'mic',Receiver:'receiver',Speaker:'speaker','Camera Module':'camera','B2B Connector':'b2b','B2B Plug':'b2b'})[c?.type]||null;
  const STEEL2='#c3c9d0',DARK='#121417',GOLD2='#e0bd55';
  // I/O connector / card-slot models. Edge parts (RJ45, USB, HDMI): v=0 is the board edge, the mating face
  // sits slightly beyond it (v<0). Card slots: origin at the centre, card opening on the −v side.
  function ioModel(c,t,opts={}){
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
    // Flat marking at an explicit height above the board top (for faces lower than the part's full height).
    const flat=(name,u0,u1,v0,v1,z,color,opacity)=>parts.push({type:'decal',plane:'top',name,u0,u1,v0,v1,z:t+z,color,...(opacity!==undefined?{opacity}:{})});
    const post=(name,uc,vc,r,z0,z1,color)=>parts.push({type:'vcyl',name,uc,vc,r,inner:0,pin:0,z0:t+z0,z1:t+z1,color});
    // Bent spring arm: a flat base at the back, a stepped (stair-approximated) arm rising toward −v, a contact dome.
    const springArm=(u0,u1,v0,v1,h,color,dark)=>{const baseL=(v1-v0)*.42,steps=4,armL=(v1-v0)*.5,th=Math.min(.15,h*.2);
      box('Spring base',u0,u1,v1-baseL,v1,0,th,color);
      for(let i=0;i<steps;i++){const b1=v1-baseL-i*armL/steps,b0=b1-armL/steps,z1=th+(h-th)*(i+1)/steps;box('Spring arm',u0+.2,u1-.2,b0,b1,z1-th,z1,color);}
      const tipV=v1-baseL-armL;box('Spring tip',u0+.2,u1-.2,v0,tipV,h*.45,h*.45+th,color);
      const cv=v1-baseL-armL+armL/steps/2;flat('Contact dome',-Math.min(.35,(u1-u0)*.18)+(u0+u1)/2,Math.min(.35,(u1-u0)*.18)+(u0+u1)/2,cv-.3,cv+.3,h,dark);};
    // Two gold spring contacts on the +u end, left exposed beside a shortened body (receivers, micro speakers).
    const springEnd=()=>{for(const sgn of [-1,1]){const vc=sgn*Math.min(L*.2,1.6);pad(W/2-1.7,W/2-.2,vc-.55,vc+.55);box('Spring contact',W/2-1.6,W/2-.3,vc-.45,vc+.45,0,Math.min(.6,H*.3),GOLD2);flat('Contact dome',W/2-1.15,W/2-.75,vc-.2,vc+.2,Math.min(.6,H*.3),'#9c7a2c');}};
    if(kind==='b2b'){
      // Main board: receptacle (frame with cavity + centre island). Sub board: plug (low body, contact rows).
      const pin1Key=c.b2bPin1||'tl',pin1U=pin1Key.endsWith('l')?-1:1,pin1Row=side=>(pin1Key.startsWith('t')?-1:1)===side;
      const n=c.b2bPins||variant[6]||40,pitch=variant[7]||.4,per=Math.ceil(n/2),sub=opts.half==='sub'||c.type==='B2B Plug',span=Math.min((per-1)*pitch,W-2*Math.min(1.1,W*.12)-pitch),h=c.type==='B2B Plug'?H:sub?Math.max(.1,(c.b2bMatedHeight||H*2)-H):H,end=Math.min(1.1,W*.12);
      for(let i=0;i<per;i++){const u=-span/2+i*span/Math.max(1,per-1);pad(u-pitch*.18,u+pitch*.18,-L/2-.25,-L/2+.3);pad(u-pitch*.18,u+pitch*.18,L/2-.3,L/2+.25);}
      for(const sgn of [-1,1])pad(sgn>0?W/2-end*.8:-W/2-.1,sgn>0?W/2+.1:-W/2+end*.8,-L/2+.3,L/2-.3);
      const flatAt=(name,u0,u1,v0,v1,color)=>parts.push({type:'decal',plane:'top',name,u0,u1,v0,v1,z:t+h,color});
      if(!sub){box('Receptacle housing',-W/2,W/2,-L/2,L/2,0,h,'#e4dcc5');flatAt('Mating cavity',-W/2+end,W/2-end,-L/2+.35,L/2-.35,'#3a352c');flatAt('Centre island',-span/2-.1,span/2+.1,-.25,.25,'#d6cdb4');
        for(let i=0;i<per;i++){const u=-span/2+i*span/Math.max(1,per-1);flatAt('Contact',u-pitch*.14,u+pitch*.14,-L/2+.4,-.3,GOLD2);flatAt('Contact',u-pitch*.14,u+pitch*.14,.3,L/2-.4,GOLD2);}
        for(const sgn of [-1,1])flatAt('Hold-down',sgn>0?W/2-end*.9:-W/2+end*.1,sgn>0?W/2-end*.1:-W/2+end*.9,-L/2+.2,L/2-.2,'#c9cfd6');}
      else{const pl=c.type==='B2B Plug';box('Plug housing',pl?-W/2:-W/2+end*.35,pl?W/2:W/2-end*.35,pl?-L/2:-L/2+.15,pl?L/2:L/2-.15,0,h,'#d8cfb5');flatAt('Plug slot',-span/2-.05,span/2+.05,-.35,.35,'#3a352c');
        for(let i=0;i<per;i++){const u=-span/2+i*span/Math.max(1,per-1);flatAt('Contact',u-pitch*.14,u+pitch*.14,-L/2+.25,-.4,GOLD2);flatAt('Contact',u-pitch*.14,u+pitch*.14,.4,L/2-.25,GOLD2);}}
      // Contact tails on both long side walls (visible in 3D even when the other board covers the top), pin 1 in red.
      {const tz=Math.min(.55,h*.35);for(let i=0;i<per;i++){const u=-span/2+i*span/Math.max(1,per-1),w=Math.max(.06,pitch*.16);
        for(const [plane,v,first] of [['front',-L/2,pin1Row(-1)],['back',L/2,pin1Row(1)]]){const red=first&&i===(pin1U<0?0:per-1);parts.push({type:'decal',plane,name:red?'Pin 1 tail':'Contact tail',u0:u-w,u1:u+w,v,z0:t,z1:t+tz,color:red?'#e5484d':'#d8b24c'});}}}
      // Pin 1 corner (top view at 0°): a red dot on the housing corner plus the first contact pad in red.
      const pin1=c.b2bPin1||'tl',pu=pin1.endsWith('l')?-1:1,pv=pin1.startsWith('t')?-1:1,firstU=pu*span/2,mk=Math.min(.35,L*.12);
      parts.push({type:'decal',plane:'top',shape:'circle',name:'Pin-1 mark',cu:pu*(W/2-mk-.08),cv:pv*(L/2-mk-.08),r:mk,u0:pu*(W/2-mk-.08)-mk,u1:pu*(W/2-mk-.08)+mk,v0:pv*(L/2-mk-.08)-mk,v1:pv*(L/2-mk-.08)+mk,z:t+h+.001,color:'#e5484d'});
      pad(firstU-pitch*.2,firstU+pitch*.2,pv<0?-L/2-.35:L/2-.3,pv<0?-L/2+.3:L/2+.35,false,'#e5484d');
      return {kind:'b2b',origin:'center',overhang:0,parts,half:sub?'sub':'main',height:h};
    }
    if(kind==='camera'){
      // Rear modules hang in the board cutout: bottom flush with the board bottom face, total height H.
      const through=P.cameraThrough(c),z0=through?-t:0,zt=z0+H,R=Math.min(W,L)*(key==='m12'?.43:.3),ring=(name,r,z,color)=>parts.push({type:'decal',plane:'top',shape:'circle',name,cu:0,cv:0,r,u0:-r,u1:r,v0:-r,v1:r,z:t+z,color});
      if(key==='m12'){const holderTop=z0+Math.min(H*.42,7);
        for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]])pad(a*W*.38-.6,a*W*.38+.6,b*L*.38-.6,b*L*.38+.6);
        box('Sensor board',-W/2,W/2,-L/2,L/2,z0,z0+.8,'#2d5a3d');box('M12 lens holder',-W/2+.6,W/2-.6,-L/2+.6,L/2-.6,z0+.8,holderTop,'#17191c');
        post('M12 lens barrel',0,0,R,holderTop,zt-1,'#2a2e33');post('Focus ring',0,0,R*.86,zt-1,zt,'#3a3f45');
        ring('Lens glass',R*.62,zt,'#1b2a4a');ring('Lens reflection',R*.2,zt,'#4a6ea8');
        return {kind:'camera',origin:'center',overhang:0,parts};}
      if(!through)for(const sgn of [-1,1])pad(-W*.3,W*.3,sgn*L/2-(sgn>0?.9:-.1),sgn*L/2-(sgn>0?.1:-.9));
      const sub=.6,can=key.startsWith('rear');
      box('Sensor substrate',-W/2,W/2,-L/2,L/2,z0,z0+sub,'#2d5a3d');
      box(can?'VCM / OIS can':'Lens holder',-W/2+.05,W/2-.05,-L/2+.05,L/2-.05,z0+sub,zt-1,can?STEEL2:'#1b1d20');
      parts.push({type:'decal',plane:'top',name:'Holder top',u0:-W/2+.4,u1:W/2-.4,v0:-L/2+.4,v1:L/2-.4,z:t+zt-1,color:can?'#b8c0c8':'#26292d'});
      post('Lens barrel',0,0,R,zt-1,zt,'#141618');ring('Lens glass',R*.72,zt,'#1b2a4a');ring('Lens reflection',R*.22,zt,'#4a6ea8');
      // FPC tail toward the +v side on the board (rear modules exit over the cutout edge).
      box('FPC tail',-W*.22,W*.22,L/2-.05,L/2+(through?1.2:.6),through?0:0,.12,'#c8843a');
      return {kind:'camera',origin:'center',overhang:0,parts};
    }
    if(kind==='mic'){
      if(key.startsWith('ecm')){const r=W/2;pad(-r*.7,-r*.15,-r*.3,r*.3);pad(r*.15,r*.7,-r*.3,r*.3);
        post('ECM capsule',0,0,r,0,H,'#c9cfd6');topCircle('Felt cover',0,0,r*.84,'#24272b');topCircle('Sound port',0,0,r*.18,'#0b0c0e');
        return {kind:'mic',origin:'center',overhang:0,parts};}
      const sub=Math.min(.28,H*.3),bottom=c.keepOutOpposite;
      for(const [su2,sv2] of [[-1,-1],[1,-1],[-1,1],[1,1]])pad(su2*W/2-(su2>0?.55:-.55)-.25,su2*W/2-(su2>0?.55:-.55)+.25,sv2*L/2-(sv2>0?.5:-.5)-.2,sv2*L/2-(sv2>0?.5:-.5)+.2);
      if(bottom)pad(-.55,.55,-.55,.55,true,'#d9b25c');
      box('Substrate',-W/2,W/2,-L/2,L/2,0,sub,'#2d5a3d');box('Metal lid',-W/2+.08,W/2-.08,-L/2+.08,L/2-.08,sub,H,'#cfd5db');
      if(bottom){topCircle('Bottom-port position (PCB 收音孔)',0,0,.42,'#aab3bd');topCircle('Bottom-port position (PCB 收音孔)',0,0,.26,'#cfd5db');}
      else topCircle('Sound port',-W*.22,0,.38,'#0b0c0e');
      top('Pin-1 mark',W/2-.7,W/2-.35,-L/2+.3,-L/2+.6,'#5b636c');
      return {kind:'mic',origin:'center',overhang:0,parts};
    }
    if(kind==='receiver'){
      springEnd();
      box('Frame',-W/2,W/2-1.8,-L/2,L/2,0,H*.82,'#1d2024');box('Cover',-W/2+.15,W/2-1.95,-L/2+.15,L/2-.15,H*.82,H,STEEL2);
      flat('Sound outlet',-W*.32,W*.12,-.3,.3,H,'#0b0c0e');
      return {kind:'receiver',origin:'center',overhang:0,parts};
    }
    if(kind==='speaker'){
      if(key.startsWith('r')){const r=W/2;
        for(const sgn of [-1,1]){pad(sgn*r*.64-.8,sgn*r*.64+.8,r*.74,r*.92);box('Terminal',sgn*r*.64-.6,sgn*r*.64+.6,r*.76,r*.92,0,Math.min(1,H*.25),GOLD2);}
        post('Frame',0,0,r,0,H,'#1d2024');topCircle('Surround',0,0,r*.9,'#2e3238');topCircle('Cone',0,0,r*.72,'#3a3f45');topCircle('Cone ring',0,0,r*.5,'#33373d');topCircle('Dust cap',0,0,r*.26,'#17191c');
        return {kind:'speaker',origin:'center',overhang:0,parts};}
      springEnd();
      if(key.startsWith('box')){box('Enclosure',-W/2,W/2-1.8,-L/2,L/2,0,H,'#2a2e33');
        const gw=Math.min(4,W*.25);flat('Sound outlet',-W/2+.4,-W/2+.4+gw,-L/2+.6,L/2-.6,H,'#17191c');for(let i=0;i<3;i++)for(let j=0;j<4;j++)topCircle('Grille hole',-W/2+.4+gw*(i+.5)/3,-L/2+.6+(L-1.2)*(j+.5)/4,.25,'#3a3f45');
        top('Back volume label',-W/2+gw+1.2,W/2-2.6,-L/2+1,L/2-1,'#34383e');
        return {kind:'speaker',origin:'center',overhang:0,parts};}
      box('Frame',-W/2,W/2-1.8,-L/2,L/2,0,H,'#1d2024');
      top('Membrane',-W/2+.6,W/2-2.4,-L/2+.6,L/2-.6,'#3a3f45');top('Diaphragm',-W/2+(W-1.8)*.3,W/2-1.8-(W-1.8)*.3,-L*.22,L*.22,'#2a2e33');
      return {kind:'speaker',origin:'center',overhang:0,parts};
    }
    if(kind==='spring'){
      const gold=key==='ant',metal=gold?GOLD2:'#c9d0d8',dark=gold?'#9c7a2c':'#7d868f';
      pad(-W/2,W/2,L/2-L*.45,L/2);
      springArm(-W/2,W/2,-L/2,L/2,H,metal,dark);
      return {kind:'spring',origin:'center',overhang:0,parts};
    }
    if(kind==='pogo'){
      const n=variant[6]||2,pitch=variant[7]||2.54,us=i=>(i-(n-1)/2)*pitch*su;
      if(key.startsWith('t')){const r=Math.min(pitch*.38,L*.35);for(let i=0;i<n;i++){pad(us(i)-r,us(i)+r,-r,r);post('Target pad',us(i),0,r,0,H,GOLD2);}
        flat('Silkscreen',-W/2,W/2,L/2-.15,L/2,.01,'#e8edf2');flat('Silkscreen',-W/2,W/2,-L/2,-L/2+.15,.01,'#e8edf2');
        return {kind:'pogo',origin:'center',overhang:0,parts};}
      const bodyH=H*.45,rb=Math.min(.75,pitch*.32),rp=Math.min(.45,pitch*.19);
      for(let i=0;i<n;i++)pad(us(i)-rb,us(i)+rb,-rb,rb);
      box('Insulator',-W/2,W/2,-L/2,L/2,0,bodyH,'#1e2227');
      for(let i=0;i<n;i++){post('Barrel',us(i),0,rb,bodyH,H-.6,GOLD2);post('Plunger',us(i),0,rp,H-.6,H,'#f3d985');}
      flat('Pin-1 mark',us(0)-rb-.5,us(0)-rb-.15,-L/2+.3,-L/2+.65,bodyH,'#e8edf2');
      return {kind:'pogo',origin:'center',overhang:0,parts};
    }
    if(kind==='fpc'){
      const n=variant[6]||10,pitch=variant[7]||.5,flip=key.startsWith('zif0'),slide=key.startsWith('slide'),lif=key.startsWith('lif'),span=(n-1)*pitch*su;
      for(let i=0;i<n;i++){const u=-span/2+i*pitch*su;pad(u-pitch*su*.16,u+pitch*su*.16,L/2-.3,L/2+.45);}
      for(const sgn of [-1,1])pad(sgn*(W/2-.55)-.45,sgn*(W/2-.55)+.45,-L/2+.3,-L/2+1.5);
      const bodyTop=lif?H:H*.72,bodyBack=flip?L/2-L*.38:L/2;
      box('Housing',-W/2,W/2,slide?-L/2+1:-L/2,bodyBack,0,bodyTop,LCP);
      if(slide){box('Slider (actuator)',-W/2+.15,W/2-.15,-L/2,-L/2+1,0,H,'#3b2a1e');front(L/2,'FPC slot',-(span/2+pitch),span/2+pitch,.25*H,.5*H,DARK);}
      else front(L/2,'FPC slot',-(span/2+pitch),span/2+pitch,.22*bodyTop,.58*bodyTop,DARK);
      if(flip){box('Actuator (flip-lock)',-W/2+.25,W/2-.25,bodyBack,L/2,0,H,'#3b2a1e');flat('Actuator grip',-W/2+.6,W/2-.6,L/2-.45,L/2-.2,H,'#5a4433');}
      flat('Contacts',-span/2,span/2,-L/2+(slide?1.2:.35),Math.min(bodyBack,L/2)-.35,bodyTop,'#d9c48a',.55);
      return {kind:'fpc',origin:'center',overhang:0,parts};
    }
    if(kind==='switch'){
      if(key==='side-phone'){const f=.45;
        // Thin phone side key: low steel-cased body, flat rectangular plunger poking out of the board edge.
        for(const sgn of [-1,1]){pad(sgn*(W/2+.15)-.35,sgn*(W/2+.15)+.35,L*.15,L*.45);pad(sgn*(W/2+.15)-.35,sgn*(W/2+.15)+.35,L*.6,L*.9);}
        box('Body',-W/2,W/2,0,L,0,H*.45,'#202326');box('Cover',-W/2,W/2,0,L,H*.45,H,STEEL2);
        box('Plunger',-W*.3,W*.3,-f,0,H*.25,H*.75,'#2a2e33');
        flat('Cover stamp',-W/2+.35,W/2-.35,L*.3,L-.35,H,'#aeb6bf');
        return {kind:'switch',origin:'edge',overhang:f,parts};}
      if(key.startsWith('side-')){
        // Right-angle (DIP side-entry) tact switch: body on the board, square actuator sticking out past the edge,
        // through-hole legs (pads on both faces).
        const big=key==='side-12',f=big?3.5:1.8,cap=big?3.8:3.4,cz=H*.52;
        for(const sgn of [-1,1]){pad(sgn*(W/2-.9)-.7,sgn*(W/2-.9)+.7,L*.45-.7,L*.45+.7,true);pad(sgn*2.25-.6,sgn*2.25+.6,L-1.3,L-.1,true);}
        box('Body',-W/2,W/2,0,L,0,H,'#202326');box('Cover',-W/2+.25,W/2-.25,.1,L*.55,H-.05,H,STEEL2);
        box('Actuator stem',-cap*.35,cap*.35,-f*.4,0,cz-cap*.3,cz+cap*.3,'#3a3f45');
        box('Actuator',-cap/2,cap/2,-f,-f*.4,cz-cap/2,cz+cap/2,'#141618');
        front(f,'Actuator face',-cap/2+.35,cap/2-.35,cz-cap/2+.35,cz+cap/2-.35,'#24272b');
        flat('Body mould',-W/2+.8,W/2-.8,L*.6,L-.8,H,'#2c3036');
        return {kind:'switch',origin:'edge',overhang:f,parts};}
      if(key==='side'){const f=.9;
        for(const [u,v] of [[-W/2-.3,L*.25],[W/2+.3,L*.25],[-W/2-.3,L*.8],[W/2+.3,L*.8]])pad(u-.45,u+.45,v-.45,v+.45);
        box('Body',-W/2,W/2,0,L,0,H*.55,'#202326');box('Cover',-W/2,W/2,0,L,H*.55,H,STEEL2);
        box('Actuator',-W*.22,W*.22,-f,0,H*.3,H*.78,'#1d2024');
        flat('Cover stamp',-W/2+.5,W/2-.5,L*.35,L-.5,H,'#aeb6bf');
        return {kind:'switch',origin:'edge',overhang:f,parts};}
      const bodyH=H*(key==='6x6'?.7:.6);
      for(const [su2,sv2] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const u=su2*(W/2+.35),v=sv2*(L/2-L*.22);pad(u-.5,u+.5,v-.4,v+.4);}
      box('Base',-W/2,W/2,-L/2,L/2,0,bodyH*.55,'#202326');box('Cover',-W/2,W/2,-L/2,L/2,bodyH*.55,bodyH,STEEL2);
      for(const [su2,sv2] of [[-1,-1],[1,-1],[-1,1],[1,1]])flat('Cover rivet',su2*W*.36-.3,su2*W*.36+.3,sv2*L*.36-.3,sv2*L*.36+.3,bodyH,'#8f98a3');
      post('Plunger',0,0,Math.min(W,L)*.28,bodyH,H,'#1d2024');
      return {kind:'switch',origin:'center',overhang:0,parts};
    }
    if(kind==='battery'){
      if(['ph2','zh15','sh10'].includes(key)){const n=variant[6]||2,pitch=variant[7]||2,us=i=>(i-(n-1)/2)*pitch*su;
        for(let i=0;i<n;i++)pad(us(i)-.4,us(i)+.4,L/2-1.2,L/2+.4);
        for(const sgn of [-1,1])pad(sgn*(W/2+.1)-.5,sgn*(W/2+.1)+.5,-L/2+.6,-L/2+2);
        box('Housing',-W/2,W/2,-L/2,L/2,0,H,'#efece4');
        front(L/2,'Wire entry',-W/2+.45,W/2-.45,.18*H,.82*H,'#2a2622');
        for(let i=0;i<n;i++)front(L/2,'Contact',us(i)-.28,us(i)+.28,.38*H,.62*H,GOLD2);
        top('Latch',-W*.22,W*.22,-L/2+.3,-L/2+1.4,'#d9d5cb');
        top('+ polarity',us(0)-.35,us(0)+.35,L/2-1.9,L/2-1.2,'#d6403a');top('− polarity',us(n-1)-.35,us(n-1)+.35,L/2-1.9,L/2-1.2,'#20242a');
        return {kind:'battery',origin:'center',overhang:0,parts};}
      if(key.startsWith('btb')){
        // Phone battery board-to-board receptacle: two signal rows, wide power terminals at both ends; the battery
        // pack's FPC plug mates from above into the cavity around the centre island.
        const n=variant[6]||6,pitch=variant[7]||.4,per=Math.ceil(n/2),span=(per-1)*pitch*su,end=Math.min(1,W*.18);
        for(let i=0;i<per;i++){const u=-span/2+i*pitch*su;pad(u-pitch*su*.18,u+pitch*su*.18,-L/2-.25,-L/2+.35);pad(u-pitch*su*.18,u+pitch*su*.18,L/2-.35,L/2+.25);}
        for(const sgn of [-1,1])pad(sgn>0?W/2-end:-W/2-.15,sgn>0?W/2+.15:-W/2+end,-L/2+.25,L/2-.25);
        box('Housing',-W/2,W/2,-L/2,L/2,0,H,'#2b2f35');
        top('Mating cavity',-W/2+end*.55,W/2-end*.55,-L/2+.35,L/2-.35,'#0e1013');top('Centre island',-span/2-.15,span/2+.15,-.28,.28,'#3a4048');
        for(let i=0;i<per;i++){const u=-span/2+i*pitch*su;top('Contact',u-pitch*su*.15,u+pitch*su*.15,-L/2+.4,-.36,GOLD2);top('Contact',u-pitch*su*.15,u+pitch*su*.15,.36,L/2-.4,GOLD2);}
        for(const sgn of [-1,1])top('Power terminal',sgn>0?W/2-end:-W/2+end*.25,sgn>0?W/2-end*.25:-W/2+end,-L/2+.3,L/2-.3,'#c9cfd6');
        top('+ polarity',-W/2+end*.35,-W/2+end*.85,-L/2+.05,-L/2+.25,'#d6403a');
        return {kind:'battery',origin:'center',overhang:0,parts};}
      if(key.startsWith('blade')){
        // Blade-type phone battery connector: the pack's flat contacts press against spring blades on the −v face.
        const n=variant[6]||3,pitch=variant[7]||2.5,us=i=>(i-(n-1)/2)*pitch*su,bw=Math.min(1.1,pitch*su*.42);
        for(let i=0;i<n;i++)pad(us(i)-.55,us(i)+.55,L/2-1.6,L/2+.3);
        for(const sgn of [-1,1])pad(sgn*(W/2+.2)-.6,sgn*(W/2+.2)+.6,-L/2+.8,-L/2+2.4);
        box('Housing',-W/2,W/2,-L/2+.8,L/2,0,H,'#1d2024');
        for(let i=0;i<n;i++){box('Blade guide',us(i)-bw/2-.3,us(i)+bw/2+.3,-L/2+.55,-L/2+.8,.35,H-.35,'#0b0c0e');box('Spring blade',us(i)-bw/2,us(i)+bw/2,-L/2,-L/2+.55,H*.3,H*.72,GOLD2);}
        top('+ polarity',us(0)-.4,us(0)+.4,L/2-1.2,L/2-.5,'#d6403a');top('− polarity',us(n-1)-.4,us(n-1)+.4,L/2-1.2,L/2-.5,'#e8edf2');
        return {kind:'battery',origin:'center',overhang:0,parts};}
      if(key==='clip'){const gap=W*.12;
        for(const [u0,u1,color] of [[-W/2,-gap/2,GOLD2],[gap/2,W/2,'#c9d0d8']]){pad(u0,u1,L/2-L*.45,L/2);springArm(u0,u1,-L/2,L/2,H,color,'#7d868f');}
        flat('+ mark',-W/4-.4,-W/4+.4,L/2-.35,L/2-.1,.16,'#d6403a');flat('− mark',W/4-.4,W/4+.4,L/2-.35,L/2-.1,.16,'#20242a');
        return {kind:'battery',origin:'center',overhang:0,parts};}
      const coinH=key==='cr2032'?3.2:2,base=.6,r=Math.max(1,Math.min(W/2-.6,L/2-.6,key==='cr2032'?10:6.25));
      pad(-2,2,-2,2);for(const sgn of [-1,1])pad(sgn*(W/2+.3)-1,sgn*(W/2+.3)+1,-1.6,1.6);
      box('Holder base',-W/2,W/2,-L/2,L/2,0,base,'#1d2024');
      post('Coin cell',0,0,r,base,base+coinH,'#c9cfd6');
      box('Retaining clip',-W*.16,W*.16,-L/2,-L/2+L*.55,base+coinH,Math.max(base+coinH+.25,H),STEEL2);
      for(const sgn of [-1,1])box('Side contact',sgn>0?W/2-1.2:-W/2,sgn>0?W/2:-W/2+1.2,-1.5,1.5,0,base+coinH*.8,STEEL2);
      flat('+ (cell top)',-1.1,1.1,L*.3-.18,L*.3+.18,base+coinH,'#3b4249');flat('+ (cell top)',-.18,.18,L*.3-1.1,L*.3+1.1,base+coinH,'#3b4249');
      return {kind:'battery',origin:'center',overhang:0,parts};
    }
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
  P.connectorModel=(c,t,opts={})=>{
    if(P.ioKind(c))return ioModel(c,t,opts);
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
