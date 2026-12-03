const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(files=['component-library','rf-model','placement-rules','state','link-budget','thermal','prd']){const ctx={window:{},crypto:require('node:crypto').webcrypto,TextEncoder};vm.createContext(ctx);for(const file of files)vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',file+'.js'),'utf8'),ctx);return ctx.window.Planner;}
const near=(a,b,e)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b} ± ${e}`);
const place=(P,c,x,y,side='top',w=12,h=12)=>P.state.placements.push({id:P.uuid(),componentId:c.id,x,y,width:w,height:h,rotation:0,side});
test('Thermal solver conserves energy and matches the uniform-heating analytic result',()=>{
  const P=setup(),cpu=P.addComponent('CPU',0,0,{powerW:3}),pa=P.addComponent('PA',0,0,{powerW:4});
  place(P,cpu,20,20);place(P,pa,120,60,'bottom');
  const r=P.thermal.solve();assert.equal(r.converged,true);near(r.totalW,7,1e-12);
  near(r.convectionW+r.radiationW,7,.02); // all heat leaves by convection + radiation
  assert.equal(r.parts[0].name,'PA');assert.ok(r.parts[0].tMax>r.parts[1].tMax);assert.ok(r.peakC>r.ambientC);
  P.state.placements=[];place(P,cpu,0,0,'top',160,100);
  const radiating=P.thermal.solve();near(radiating.convectionW+radiating.radiationW,3,.01);assert.ok(radiating.radiationW>0);
  P.state.thermal={...P.state.thermal,emissivity:0};near(P.thermal.solve().peakDt,3/(10*.016*(2+2*(160+100)*1.5/(160*100))),5e-3); // ΔT = P / (h·A_total) without radiation (both faces + part sides)
  // Uniform heating with radiation: solve 2A[hΔT + εσ(T⁴−Tₐ⁴)] = P for the plate temperature.
  P.state.thermal={...P.state.thermal,emissivity:.9};P.update(cpu.id,{icThickness:.1});const Ta=298.15,f=d=>2*.016*(10*d+.9*5.670374419e-8*((Ta+d)**4-Ta**4))-3;let lo=0,hi=50;for(let k=0;k<80;k++){const m=(lo+hi)/2;if(f(m)>0)hi=m;else lo=m;}
  const sides=2*(160+100)*.1/(160*100);assert.ok(sides<.004);near(P.thermal.solve().peakDt,lo,.05);
  P.state.thermal={...P.state.thermal,hConvWm2K:20,ambientC:40,emissivity:0};P.update(cpu.id,{icThickness:1.5});const hot=P.thermal.solve();near(hot.peakDt,3/(2*20*.016)/(1+2*(160+100)*1.5/(160*100)/2),.02);near(hot.peakC,40+hot.peakDt,1e-9);
  // Radiation and component side area both lower the temperature.
  P.state.placements=[];place(P,pa,70,40);P.state.thermal={...P.thermalDefaults,emissivity:0};const noRad=P.thermal.solve().peakDt;P.state.thermal={...P.thermalDefaults};const withRad=P.thermal.solve();assert.ok(withRad.peakDt<noRad*.9);near(withRad.convectionW+withRad.radiationW,4,.01);
  assert.equal(P.validThermal({...P.thermalDefaults,hConvWm2K:0}),false);
});
test('Peak power option, unpowered parts and power validation',()=>{
  const P=setup(),a=P.addComponent('CPU',0,0,{powerW:2,powerMaxW:5}),ant=P.addComponent('Antenna'),phy=P.addComponent('Ethernet PHY');
  place(P,a,40,40);place(P,ant,90,40);place(P,phy,120,40);
  near(P.thermal.solve().totalW,2,1e-12);P.state.thermal={...P.state.thermal,usePeak:true};near(P.thermal.solve().totalW,5,1e-12);
  const parts=P.thermal.solve().parts;assert.equal(parts.find(p=>p.name==='Antenna').missing,false);assert.equal(parts.find(p=>p.name==='Ethernet PHY').missing,true);
  assert.equal(P.update(a.id,{powerMaxW:1}),false);assert.equal(P.update(a.id,{powerW:-1}),false);assert.equal(P.update(a.id,{powerW:null,powerMaxW:null}),true);
  near(P.parsePowerW('約 500 mW'),.5,1e-12);assert.equal(P.parsePowerW('3W'),3);assert.equal(P.parsePowerW('n/a'),null);
});
test('PRD power estimate totals, efficiency, density, categories and open items',()=>{
  const P=setup(),cpu=P.addComponent('CPU',0,0,{powerW:3,powerMaxW:5}),ddr=P.addComponent('DDR',0,0,{powerW:1}),pmic=P.addComponent('PMIC'),ant=P.addComponent('Antenna');
  place(P,cpu,10,10);place(P,ddr,40,10);
  const a=P.prd.analyze();near(a.power.typTotal,4,1e-12);near(a.power.peakTotal,6,1e-12);near(a.power.inputTyp,4/.85,1e-9);near(a.power.densityWcm2,4/160,1e-12);
  near(a.power.byCategory.Processor.typ,3,1e-12);assert.equal(a.power.rows[0].c.name,'CPU');near(a.power.rows[0].density,3/1.44,1e-9);
  assert.ok(a.missing.some(m=>m.startsWith('PMIC')&&m.includes('功耗')));assert.ok(!a.missing.some(m=>m.startsWith('Antenna')&&m.includes('功耗')));
  assert.equal(a.power.thermal.hottest,'CPU');assert.ok(a.power.thermal.peakC>25);
  P.state.prd={...P.state.prd,powerEfficiencyPct:50};near(P.prd.analyze().power.inputPeak,12,1e-9);
});
test('Heat-map colours use a fixed 0–110 °C scale and flag over-temperature without altering values',()=>{
  const P=setup();assert.deepEqual([...P.thermal.tempColor(0)],[...P.thermal.color(0)]);assert.deepEqual([...P.thermal.tempColor(110)],[...P.thermal.color(1)]);
  assert.deepEqual([...P.thermal.tempColor(55)],[...P.thermal.color(.5)]);assert.deepEqual([...P.thermal.tempColor(111)],[...P.thermalScale.over]);assert.deepEqual([...P.thermal.tempColor(-10)],[...P.thermal.color(0)]);
  const pa=P.addComponent('PA',0,0,{powerW:15});place(P,pa,70,40,'top',6,6);const r=P.thermal.solve();assert.ok(r.peakC>110);assert.equal(r.overheated,true);
  P.update(pa.id,{powerW:.5});assert.equal(P.thermal.solve().overheated,false);
});
test('PA model: DC power, PAE, drain efficiency and waste heat from Gain, Iq/Icc and Vcc',()=>{
  const P=setup(),end=c=>({componentId:c.id,portId:null,anchor:'right'});
  const trx=P.addComponent('RF Transceiver',0,0,{txPower:5}),pa=P.addComponent('PA',0,0,{rfGain:20,p1db:30,paVcc:5,paIqmA:400}),ant=P.addComponent('Antenna');
  P.addConnection(end(trx),end(pa),{interfaceType:'RF',rfMode:'tx'});P.addConnection(end(pa),end(ant),{interfaceType:'RF',rfMode:'tx'});
  const m=P.paModel(pa);near(m.pdcW,2,1e-12);near(m.poutDbm,25,1e-9);near(m.pinDbm,5,1e-9);
  const pout=10**(2.5)/1000,pin=10**(.5)/1000;near(m.heatW,2+pin-pout,1e-9);near(m.pae,(pout-pin)/2,1e-9);near(m.drainEff,pout/2,1e-9);assert.equal(m.warnings.length,0);
  // PRD uses DC supply power; the thermal map uses waste heat.
  const q=P.componentPower(pa);near(q.supplyW,2,1e-12);near(q.heatW,2+pin-pout,1e-9);
  P.state.placements.push({id:'p',componentId:pa.id,x:50,y:40,width:12,height:12,rotation:0,side:'top'});near(P.thermal.solve().totalW,2+pin-pout,1e-9);
  const prd=P.prd.analyze();near(prd.power.rows.find(r=>r.c.id===pa.id).typ,2,1e-12);near(prd.power.heatTotal,2+pin-pout,1e-9);
  // Class-AB: operating current Icc overrides Iq.
  P.update(pa.id,{paIccmA:700});near(P.paModel(pa).pdcW,3.5,1e-12);assert.equal(P.paModel(pa).usingIcc,true);
  // Output above the Class-A ceiling with only Iq → warning.
  P.update(pa.id,{paIccmA:null,paIqmA:100});assert.ok(P.paModel(pa).warnings.some(w=>w.includes('Class-A')));
  // No valid Tx path → worst case: all DC power becomes heat.
  P.update(trx.id,{txPower:null});const idle=P.paModel(pa);assert.equal(idle.poutDbm,null);near(idle.heatW,.5,1e-12);assert.ok(idle.warnings.length);
  // Without Vcc / current the manual power fields are used.
  P.update(pa.id,{paVcc:null,powerW:1.2});assert.equal(P.paModel(pa),null);assert.equal(P.componentPower(pa).source,'manual');near(P.componentPower(pa).heatW,1.2,1e-12);
});
test('Board cooling capacity bound and required convection coefficient',()=>{
  const P=setup(),c=P.addComponent('CPU',0,0,{powerW:5});P.state.placements.push({id:'p',componentId:c.id,x:20,y:20,width:12,height:12,rotation:0,side:'top'});
  const r=P.thermal.solve(),Ta=298.15,T=Ta+85,A=2*.016;near(r.capacityW,A*(10*85+.9*5.670374419e-8*(T**4-Ta**4)),1e-9);
  // If total heat equals the capacity, the required h equals the current h.
  P.update(c.id,{powerW:+r.capacityW.toFixed(6)});near(P.thermal.solve().requiredHConv,10,1e-3);
});
test('Heat sink: analytic uniform case, energy balance, capacity and validation',()=>{
  const P=setup(),c=P.addComponent('CPU',0,0,{powerW:3,icThickness:.1,heatsinkThetaSa:4.5,heatsinkThetaCs:.5});
  P.state.placements.push({id:'u',componentId:c.id,x:0,y:0,width:160,height:100,rotation:0,side:'top'});P.state.thermal={...P.thermalDefaults,emissivity:0};
  const r=P.thermal.solve(),A=.016*(2+2*260*.1/16000),dT=3/(10*A+1/5);near(r.peakDt,dT,5e-3);near(r.heatsinkW,dT/5,5e-3);near(r.convectionW+r.radiationW+r.heatsinkW,3,.01);
  near(r.heatsinkG,.2,1e-12);near(r.capacityW-.2*85,.016*2*10*85,1e-9);assert.ok(r.parts[0].heatsink);
  assert.equal(P.update(c.id,{heatsinkThetaSa:0}),false);assert.equal(P.update(c.id,{heatsinkThetaCs:-1}),false);assert.equal(P.update(c.id,{heatsinkThetaSa:null}),true);assert.equal(P.thermal.solve().heatsinkW,0);
  // A sinked hot part runs cooler than the same part without one.
  P.state.placements=[];const a=P.addComponent('CPU',0,0,{powerW:5});P.state.placements.push({id:'a',componentId:a.id,x:60,y:40,width:12,height:12,rotation:0,side:'top'});P.state.thermal={...P.thermalDefaults};
  const bare=P.thermal.solve().peakC;P.update(a.id,{heatsinkThetaSa:6});const cooled=P.thermal.solve();assert.ok(cooled.peakC<bare-15);near(cooled.convectionW+cooled.radiationW+cooled.heatsinkW,5,.02);
});
test('Two-board stack: heat crosses the air gap and B2B contacts; energy balance holds',()=>{
  const P=setup();P.state.board={...P.state.board,width:80,height:60};P.state.subBoard={...P.subBoardDefaults,width:40,height:30};
  const b2b=P.addComponent('B2B Connector'),plug=P.addComponent('B2B Plug');P.update(b2b.id,P.ioVariantDefaults('B2B Connector','08-40-60'));P.update(plug.id,P.ioVariantDefaults('B2B Plug','08-40-60'));const hot=P.addComponent('CPU',0,0,{powerW:3,icThickness:1});
  P.state.placements.push({id:'b',componentId:b2b.id,x:30,y:30,width:b2b.icWidth,height:b2b.icHeight,rotation:0,side:'top'},{id:'q',componentId:plug.id,x:10.3,y:10.15,width:plug.icWidth,height:plug.icHeight,rotation:0,side:'bottom',board:'sub'},{id:'h',componentId:hot.id,x:5,y:5,width:10,height:10,rotation:0,side:'top',board:'sub'});
  assert.equal(P.boardRules.all(P.state),'');
  const r=P.thermal.solve();assert.equal(r.boards.length,2);assert.equal(r.parts[0].board,'sub');near(r.convectionW+r.radiationW,3,.02);
  const main=r.boards[0],under=main.T[Math.floor(35/main.cy)*main.nx+Math.floor(30/main.cx)];assert.ok(under>0,'main board is heated through the gap');assert.ok(r.stack.overlapMm2>1100&&r.stack.overlapMm2<1300);
  // More B2B conduction → the sub board runs cooler and the main board warmer.
  P.state.thermal={...P.thermalDefaults,b2bWPerKPerPin:.05};const r2=P.thermal.solve();assert.ok(r2.parts[0].tMax<r.parts[0].tMax);assert.ok(r2.boards[0].T.reduce((a,b)=>Math.max(a,b),0)>main.T.reduce((a,b)=>Math.max(a,b),0));
  // Without a stack the solver result is unchanged in shape.
  P.state.subBoard=null;P.state.placements=P.state.placements.filter(p=>!p.board);const r3=P.thermal.solve();assert.equal(r3.boards.length,1);assert.equal(r3.stack,null);
});
