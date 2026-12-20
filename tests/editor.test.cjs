const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
function editor(){
  const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>errors.push(e));
  const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),{runScripts:'outside-only',virtualConsole,url:'http://localhost/'});
  const w=dom.window,d=w.document;w.addEventListener('error',e=>errors.push(e.error));
  w.TextEncoder=TextEncoder;w.ResizeObserver=class{observe(){} disconnect(){}};
  w.URL.createObjectURL=()=>`blob:test-${Math.random()}`;w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
  const svg=d.querySelector('#canvas');
  // jsdom has no layout engine. Use a 1:1 screen-to-canvas transform to test
  // application event handling, not browser hit-testing or CSS rendering.
  svg.createSVGPoint=()=>({x:0,y:0,matrixTransform(){return{x:this.x,y:this.y};}});
  svg.getScreenCTM=()=>({inverse(){return{};}});svg.setPointerCapture=()=>{};
  svg.getBoundingClientRect=()=>({x:0,y:0,left:0,top:0,width:1400,height:850,right:1400,bottom:850});
  let hit=null;d.elementFromPoint=()=>hit;
  for(const script of d.querySelectorAll('script[src]'))w.eval(fs.readFileSync(path.join(__dirname,'..',script.getAttribute('src')),'utf8'));
  const P=w.Planner;
  function pointer(node,type,x=0,y=0,options={}){node.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,...options}));}
  function input(node,value,event='input'){node.value=value;node.dispatchEvent(new w.Event(event,{bubbles:true}));}
  function field(label){return [...d.querySelectorAll('#properties-content label')].find(l=>l.firstChild?.textContent===label)?.querySelector('input,select,textarea');}
  function key(node,key,options={}){node.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));}
  return {P,w,d,svg,pointer,input,field,key,hit:node=>hit=node,clean(){assert.deepEqual(errors,[]);dom.window.close();}};
}
test('Page loads with demo, selection/property editing and tabs preserve the graph without console errors',()=>{
  const E=editor(),{P,d,svg,pointer,input,field,key}=E;
  assert.equal(d.querySelectorAll('.block').length,15);assert.equal(d.querySelectorAll('.connection').length,20);
  assert.equal(d.querySelectorAll('.component-item').length,68);
  const sdr=P.state.components.find(c=>c.type==='SDR'),trx=P.state.components.find(c=>c.type==='RF Transceiver');
  assert.equal(d.querySelectorAll(`[data-id="${sdr.id}"] .connected[data-side="right"]`).length,4);
  assert.equal(d.querySelectorAll(`[data-id="${trx.id}"] .connected[data-side="left"]`).length,4);
  const cpu=P.state.components.find(c=>c.name==='CPU'),block=d.querySelector(`[data-id="${cpu.id}"]`);
  pointer(block.querySelector('.body'),'pointerdown',cpu.x+20,cpu.y+20);pointer(svg,'pointerup',cpu.x+20,cpu.y+20);
  assert.equal(P.ui.selected,cpu.id);assert.ok(block.classList.contains('selected'));assert.equal(block.querySelectorAll('.resize-handle').length,8);
  input(field('Name'),'Renamed CPU');input(field('Vendor'),'Test vendor');input(field('Part Number'),'TEST-42');input(field('Category'),'Other');
  assert.equal(cpu.name,'Renamed CPU');assert.equal(block.querySelector('.name').textContent,'Renamed CPU');assert.equal(cpu.vendor,'Test vendor');assert.equal(cpu.category,'Other');
  key(field('Name'),'Delete');assert.ok(P.component(cpu.id));
  const before=JSON.stringify(P.state);
  d.querySelector('[data-tab="placement"]').click();assert.equal(d.querySelector('#placement-view').hidden,false);assert.match(d.querySelector('#inventory').textContent,/Renamed CPU/);
  d.querySelector('[data-tab="checks"]').click();assert.equal(d.querySelector('#checks-view').hidden,false);
  d.querySelector('[data-tab="architecture"]').click();assert.equal(d.querySelector('#architecture-view').hidden,false);assert.equal(JSON.stringify(P.state),before);
  E.clean();
});
test('Shape toolbar creates circle, triangle and diamond blocks and inspector can change shape',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  for(const [id,shape,tag] of [['add-circle','circle','ellipse'],['add-triangle','triangle','polygon'],['add-diamond','diamond','polygon']]){
    d.querySelector('#'+id).click();const c=P.component(P.ui.selected),body=d.querySelector(`[data-id="${c.id}"] .body`);
    assert.equal(c.shape,shape);assert.equal(body.tagName.toLowerCase(),tag);
    for(const side of P.sides){const point=P.geometry.anchorLocal({componentId:c.id,portId:null,anchor:side});assert.ok(point.x>=0&&point.x<=c.width);assert.ok(point.y>=0&&point.y<=c.height);}
  }
  input(field('形狀'),'rectangle');const selected=P.component(P.ui.selected);
  assert.equal(selected.shape,'rectangle');assert.equal(d.querySelector(`[data-id="${selected.id}"] .body`).tagName.toLowerCase(),'rect');
  E.clean();
});
test('Selected shapes rotate from the canvas handle and attached connections update immediately',()=>{
  const E=editor(),{P,d,svg,pointer,field}=E;
  const cpu=P.state.components.find(c=>c.name==='CPU'),block=d.querySelector(`[data-id="${cpu.id}"]`),edge=P.state.connections.find(e=>e.source.componentId===cpu.id||e.target.componentId===cpu.id),path=d.querySelector(`[data-edge-id="${edge.id}"] .edge-line`);
  P.select(cpu.id);const before=path.getAttribute('d'),center={x:cpu.x+cpu.width/2,y:cpu.y+cpu.height/2},handle=block.querySelector('.rotation-handle');
  pointer(handle,'pointerdown',center.x,center.y-52);pointer(svg,'pointermove',center.x+52,center.y);pointer(svg,'pointerup',center.x+52,center.y);
  assert.equal(cpu.rotation,90);assert.equal(field('旋轉角度').value,'90');assert.notEqual(path.getAttribute('d'),before);
  P.ui.snap=false;pointer(handle,'pointerdown',center.x+52,center.y);pointer(svg,'pointermove',center.x+48,center.y+20);pointer(svg,'pointerup',center.x+48,center.y+20);assert.notEqual(cpu.rotation%15,0);
  E.clean();
});
test('Actual pointer handlers move and resize existing SVG nodes and live size fields',()=>{
  const E=editor(),{P,d,svg,pointer,input,field}=E;
  const cpu=P.state.components.find(c=>c.name==='CPU'),block=d.querySelector(`[data-id="${cpu.id}"]`),edge=P.state.connections.find(e=>e.source.componentId===cpu.id),line=d.querySelector(`[data-edge-id="${edge.id}"] .edge-line`),before=line.getAttribute('d');
  pointer(block.querySelector('.body'),'pointerdown',cpu.x+20,cpu.y+20);pointer(svg,'pointermove',cpu.x+80,cpu.y+60);pointer(svg,'pointerup');
  assert.equal(cpu.x,120);assert.equal(cpu.y,200);assert.notEqual(line.getAttribute('d'),before);
  assert.equal(d.querySelector(`[data-id="${cpu.id}"]`),block);assert.equal(d.querySelector(`[data-edge-id="${edge.id}"] .edge-line`),line);
  for(const handle of ['nw','n','ne','e','se','s','sw','w']){
    P.update(cpu.id,{width:300,height:200,x:200,y:200});
    pointer(block.querySelector(`[data-handle="${handle}"]`),'pointerdown',200,200);pointer(svg,'pointermove',240,240);pointer(svg,'pointerup',240,240);
    assert.equal(Number(block.querySelector('.body').getAttribute('width')),cpu.width);assert.equal(Number(block.querySelector('.body').getAttribute('height')),cpu.height);
    assert.equal(Number(field('Width').value),cpu.width);assert.equal(Number(field('Height').value),cpu.height);
  }
  input(field('Width'),'600');assert.equal(cpu.width,600);assert.equal(block.querySelector('.body').getAttribute('width'),'600');
  input(field('Height'),'300');assert.equal(cpu.height,300);
  input(field('Width'),'1');assert.equal(cpu.width,600);assert.equal(field('Width').checkValidity(),false);
  field('Width').dispatchEvent(new E.w.FocusEvent('blur'));assert.equal(field('Width').value,'600');
  E.clean();
});
test('Click-to-connect, drag-to-block, edge selection/properties/deletion and Escape cancellation',()=>{
  const E=editor(),{P,d,svg,pointer,input,field,key}=E;
  const cpu=P.state.components.find(c=>c.name==='CPU'),ddr=P.state.components.find(c=>c.name==='DDR');
  const point=(id,side)=>d.querySelector(`[data-id="${id}"] .general[data-side="${side}"]`);
  d.querySelector('#connect-mode').click();assert.equal(P.ui.mode,'connect');
  const initial=P.state.connections.length;
  pointer(point(cpu.id,'right'),'pointerdown',260,216);pointer(svg,'pointerup',260,216);
  assert.ok(P.connectionUI.isPending());
  pointer(point(ddr.id,'right'),'pointerdown',260,416);pointer(svg,'pointerup',260,416);
  assert.equal(P.state.connections.length,initial+1);assert.equal(P.ui.selectedKind,'connection');
  const edge=P.connection(P.ui.selected);input(field('Label'),'CPU test edge');input(field('Interface Type'),'SPI');input(field('Description'),'Edited description');input(field('Line Style'),'straight');
  assert.equal(edge.label,'CPU test edge');assert.equal(edge.interfaceType,'SPI');assert.equal(edge.routingStyle,'straight');assert.equal(d.querySelector(`[data-edge-id="${edge.id}"] .edge-label`).textContent,'CPU test edge');
  assert.ok(field('Source').readOnly);assert.match(field('Source').value,/CPU/);
  key(field('Label'),'Delete');assert.ok(P.connection(edge.id));
  d.querySelector('#select-mode').click();pointer(d.querySelector(`[data-edge-id="${edge.id}"] .edge-hit`),'pointerdown');
  assert.equal(P.ui.selected,edge.id);key(svg,'Delete');assert.equal(P.connection(edge.id),undefined);assert.equal(P.state.connections.length,initial);
  // Drag from a general point and release over the target body.
  pointer(point(cpu.id,'bottom'),'pointerdown',160,272);pointer(svg,'pointermove',170,400);
  E.hit(d.querySelector(`[data-id="${ddr.id}"] .body`));pointer(svg,'pointerup',170,400);
  assert.equal(P.state.connections.length,initial+1);
  pointer(point(cpu.id,'top'),'pointerdown',160,160);pointer(svg,'pointerup',160,160);assert.ok(P.connectionUI.isPending());key(svg,'Escape');assert.equal(P.connectionUI.isPending(),false);assert.equal(d.querySelector('#connection-preview').getAttribute('d'),'');
  E.clean();
});
test('Port configuration, capacity warning, removal cleanup, and toolbar deletion update DOM',()=>{
  const E=editor(),{P,d,svg,pointer,input,field}=E;
  const cpu=P.state.components.find(c=>c.name==='CPU'),sdr=P.state.components.find(c=>c.name==='SDR');P.select(cpu.id);
  const add=[...d.querySelectorAll('button')].find(b=>b.textContent==='＋ Add engineering port');add.click();assert.equal(P.componentPorts(cpu.id).length,2);
  const card=d.querySelectorAll('.port-card')[1],newId=card.dataset.portId;
  const name=card.querySelector('input');name.focus();input(name,'Debug USB','change');assert.equal(P.port(newId).name,'Debug USB');assert.equal(d.querySelector(`[data-port-id="${newId}"].port-card`),card);
  const limit=card.querySelector('input[type="number"]');limit.focus();input(limit,'1','change');assert.equal(P.port(newId).maxConnections,1);
  const cpuPort=P.componentPorts(cpu.id).find(p=>p.type==='PCIe');
  const source=d.querySelector(`[data-id="${cpu.id}"] .connection-point[data-port-id="${cpuPort.id}"]`),target=d.querySelector(`[data-id="${sdr.id}"] .general[data-side="top"]`);
  const initial=P.state.connections.length;pointer(source,'pointerdown');pointer(svg,'pointerup');pointer(target,'pointerdown');pointer(svg,'pointerup');
  assert.equal(P.state.connections.length,initial);assert.equal(d.querySelector('#graph-warning').hidden,false);assert.match(d.querySelector('#graph-warning').textContent,/limit/);
  P.select(cpu.id);d.querySelector('#delete').click();assert.equal(d.querySelector(`[data-id="${cpu.id}"]`),null);assert.ok(P.state.connections.every(e=>e.source.componentId!==cpu.id&&e.target.componentId!==cpu.id));assert.equal(d.querySelectorAll('.connection').length,P.state.connections.length);
  E.clean();
});
test('Library HTML drop adds a block and pending connections cancel on tab changes',()=>{
  const E=editor(),{P,d,svg,pointer}=E;const initial=P.state.components.length;
  const drop=new E.w.MouseEvent('drop',{bubbles:true,cancelable:true,clientX:800,clientY:750});Object.defineProperty(drop,'dataTransfer',{value:{getData:()=> 'USB Hub'}});svg.dispatchEvent(drop);
  assert.equal(P.state.components.length,initial+1);assert.equal(P.component(P.ui.selected).name,'USB Hub');
  const source=d.querySelector(`[data-id="${P.ui.selected}"] .general`);pointer(source,'pointerdown');pointer(svg,'pointerup');assert.ok(P.connectionUI.isPending());
  d.querySelector('[data-tab="placement"]').click();assert.equal(P.connectionUI.isPending(),false);assert.equal(d.querySelectorAll('#inventory tbody tr').length,initial+1);
  E.clean();
});
test('Add parallel connection creates independent selectable edges and respects port limits',()=>{
  const E=editor(),{P,d,input,field,pointer}=E;
  const edge=P.state.connections.find(e=>P.component(e.source.componentId).name==='SDR'&&P.component(e.target.componentId).name==='RF Transceiver');
  const initial=P.state.connections.length;P.select(edge.id,'connection');
  function add(){[...d.querySelectorAll('button')].find(b=>b.textContent==='＋ Add parallel connection').click();}
  add();const second=P.connection(P.ui.selected);input(field('Label'),'SPI control');add();const third=P.connection(P.ui.selected);
  assert.equal(P.state.connections.length,initial+2);assert.notEqual(second.id,third.id);
  const paths=[edge,second,third].map(e=>d.querySelector(`[data-edge-id="${e.id}"] .edge-line`).getAttribute('d'));assert.equal(new Set(paths).size,3);
  pointer(d.querySelector(`[data-edge-id="${second.id}"] .edge-hit`),'pointerdown');assert.equal(field('Label').value,'SPI control');
  d.querySelector('#delete').click();assert.ok(P.connection(edge.id));assert.ok(P.connection(third.id));assert.equal(P.connection(second.id),undefined);
  const limited=P.state.connections.find(e=>e.interfaceType==='PCIe');P.select(limited.id,'connection');const count=P.state.connections.length;add();assert.equal(P.state.connections.length,count);assert.equal(d.querySelector('#graph-warning').hidden,false);
  E.clean();
});
test('Free lines draw, move, resize endpoints, change arrow direction and delete independently',()=>{
  const E=editor(),{P,d,svg,pointer,input,field,key}=E;
  const count=P.state.connections.length;
  d.querySelector('#line-mode').click();
  pointer(svg,'pointerdown',400,740);pointer(svg,'pointermove',700,740);pointer(svg,'pointerup',700,740);
  assert.equal(P.state.lines.length,1);assert.equal(P.ui.selectedKind,'line');assert.equal(P.ui.mode,'select');
  const line=P.line(P.ui.selected),node=d.querySelector(`[data-line-id="${line.id}"]`);
  for(const arrows of ['none','start','end','both']){
    input(field('Arrow Direction'),arrows);const stroke=node.querySelector('.free-line-stroke');
    assert.equal(stroke.getAttribute('marker-start'),['start','both'].includes(arrows)?'url(#arrow)':'none');
    assert.equal(stroke.getAttribute('marker-end'),['end','both'].includes(arrows)?'url(#arrow)':'none');
  }
  input(field('Label'),'Control signal');assert.equal(node.querySelector('text').textContent,'Control signal');
  pointer(node.querySelector('.free-line-hit'),'pointerdown',500,740);pointer(svg,'pointermove',540,700);pointer(svg,'pointerup',540,700);
  assert.equal(line.x1,440);assert.equal(line.x2,740);assert.equal(line.y1,700);assert.equal(line.y2,700);
  pointer(node.querySelector('[data-line-end="end"]'),'pointerdown',740,700);pointer(svg,'pointermove',800,760);pointer(svg,'pointerup',800,760);
  assert.equal(line.x1,440);assert.equal(line.x2,800);assert.equal(line.y2,760);assert.equal(field('End X').value,'800');
  assert.equal(d.querySelector(`[data-line-id="${line.id}"]`),node);
  const before=JSON.stringify(line);P.update(P.state.components[0].id,{x:300});assert.equal(JSON.stringify(line),before);
  d.querySelector('[data-tab="placement"]').click();d.querySelector('[data-tab="architecture"]').click();assert.equal(JSON.stringify(line),before);
  key(field('Label'),'Delete');assert.ok(P.line(line.id));key(svg,'Delete');assert.equal(P.state.lines.length,0);assert.equal(P.state.connections.length,count);assert.equal(d.querySelector('.free-line'),null);
  E.clean();
});
test('Free line click-click creation, tiny-line rejection and Escape cancellation',()=>{
  const E=editor(),{P,d,svg,pointer,key}=E;
  d.querySelector('#line-mode').click();pointer(svg,'pointerdown',400,740);pointer(svg,'pointerup',400,740);assert.equal(P.state.lines.length,0);
  pointer(svg,'pointerdown',700,780);pointer(svg,'pointerup',700,780);assert.equal(P.state.lines.length,1);
  d.querySelector('#line-mode').click();pointer(svg,'pointerdown',400,740);pointer(svg,'pointermove',700,740);key(svg,'Escape');pointer(svg,'pointerup',700,740);assert.equal(P.state.lines.length,1);
  assert.equal(d.querySelector('.free-line-preview').getAttribute('d'),'');
  assert.equal(P.addLine({x1:0,y1:0,x2:0,y2:0}),null);
  const line=P.state.lines[0];assert.equal(P.updateLine(line.id,{arrows:'invalid'}),false);assert.equal(P.updateLine(line.id,{x1:NaN}),false);
  assert.equal(JSON.parse(JSON.stringify(P.state)).lines.length,1);
  E.clean();
});
test('Clear canvas cancels safely or clears all objects and previews; editing works afterward',()=>{
  const E=editor(),{P,d,w,svg,pointer}=E;
  P.addLine({x1:100,y1:720,x2:300,y2:720});P.state.placements.push({componentId:P.state.components[0].id});P.state.zones.push({id:'test-zone'});
  const before=JSON.stringify(P.state);w.confirm=()=>false;
  d.querySelector('#clear-canvas').click();assert.equal(JSON.stringify(P.state),before);
  const settings=JSON.stringify({project:P.state.project,board:P.state.board,rules:P.state.rules});
  d.querySelector('#line-mode').click();pointer(svg,'pointerdown',400,740);pointer(svg,'pointermove',700,740);
  w.confirm=()=>true;d.querySelector('#clear-canvas').click();pointer(svg,'pointerup',700,740);
  for(const key of ['components','ports','connections','lines','placements','zones'])assert.equal(P.state[key].length,0,key);
  assert.equal(d.querySelectorAll('.block,.connection,.free-line').length,0);assert.equal(P.ui.selected,null);assert.equal(P.ui.mode,'select');
  assert.equal(d.querySelector('.free-line-preview').getAttribute('d'),'');assert.equal(d.querySelector('#connection-preview').getAttribute('d'),'');
  assert.equal(d.querySelector('#clear-canvas').disabled,true);assert.equal(d.querySelector('#delete').disabled,true);
  assert.equal(JSON.stringify({project:P.state.project,board:P.state.board,rules:P.state.rules}),settings);
  d.querySelector('[data-tab="placement"]').click();assert.equal(d.querySelectorAll('#inventory tbody tr').length,0);
  d.querySelector('[data-tab="architecture"]').click();d.querySelector('#add-block').click();assert.equal(P.state.components.length,1);assert.equal(d.querySelectorAll('.block').length,1);
  const a=P.state.components[0],b=P.addComponent('SDR',800,500);const edge=P.addConnection({componentId:a.id,portId:null,anchor:'right'},{componentId:b.id,portId:null,anchor:'left'});assert.ok(edge);assert.equal(d.querySelectorAll('.connection').length,1);
  const point=d.querySelector(`[data-id="${a.id}"] .general`);pointer(point,'pointerdown');pointer(svg,'pointerup');assert.equal(P.connectionUI.isPending(),true);
  d.querySelector('#clear-canvas').click();assert.equal(P.connectionUI.isPending(),false);assert.equal(P.state.connections.length,0);
  const line=P.addLine({x1:50,y1:50,x2:200,y2:100});assert.ok(d.querySelector(`[data-line-id="${line.id}"]`));
  E.clean();
});


test('Marquee selects blocks, internal edges and lines; group move and paste remap all UUID references',()=>{
  const E=editor(),{P,d,svg,pointer,key}=E;P.clearCanvas();
  const a=P.addComponent('SDR',100,100),b=P.addComponent('RF Transceiver',400,100);
  const pa=P.addPort(a.id,{side:'right',type:'SPI',maxConnections:1}),pb=P.addPort(b.id,{side:'left',type:'SPI',maxConnections:1});
  const edge=P.addConnection({componentId:a.id,portId:pa.id,anchor:'right'},{componentId:b.id,portId:pb.id,anchor:'left'},{label:'Control'});
  P.addLine({x1:120,y1:230,x2:550,y2:230},{arrows:'both',label:'Annotation'});
  pointer(svg,'pointerdown',80,80);pointer(svg,'pointermove',650,260);pointer(svg,'pointerup',650,260);
  assert.equal(P.ui.selection.length,4);assert.equal(d.querySelectorAll('.block.selected').length,2);assert.equal(d.querySelectorAll('.connection.selected').length,1);assert.equal(d.querySelectorAll('.free-line.selected').length,1);
  assert.equal(d.querySelector('#selection-badge').textContent,'MULTI SELECT');
  const body=d.querySelector(`[data-id="${a.id}"] .body`);
  pointer(body,'pointerdown',120,120);pointer(svg,'pointermove',160,140);pointer(svg,'pointerup',160,140);
  assert.equal(a.x,140);assert.equal(b.x,440);assert.equal(P.state.lines[0].x1,160);assert.equal(P.state.lines[0].y1,250);
  key(svg,'c',{ctrlKey:true});P.update(a.id,{name:'Changed original'});
  key(svg,'v',{ctrlKey:true});
  assert.equal(P.state.components.length,4);assert.equal(P.state.ports.length,8);assert.equal(P.state.connections.length,2);assert.equal(P.state.lines.length,2);
  const copied=P.ui.selection.filter(s=>s.kind==='component').map(s=>P.component(s.id)),copiedIds=new Set(copied.map(c=>c.id));
  const copiedEdge=P.state.connections.find(e=>e.id!==edge.id);assert.ok(copiedIds.has(copiedEdge.source.componentId));assert.ok(copiedIds.has(copiedEdge.target.componentId));
  assert.notEqual(copiedEdge.source.portId,pa.id);assert.equal(P.port(copiedEdge.source.portId).componentId,copiedEdge.source.componentId);
  assert.equal(copied.find(c=>c.type==='SDR').name,'SDR');assert.equal(copied.find(c=>c.type==='SDR').x,180);
  assert.equal(P.state.lines[1].arrows,'both');assert.equal(P.state.lines[1].label,'Annotation');
  key(svg,'v',{ctrlKey:true});assert.equal(P.state.components.length,6);assert.equal(P.state.components.at(-2).x,220);
  const ids=[...P.state.components,...P.state.ports,...P.state.connections,...P.state.lines].map(o=>o.id);assert.equal(new Set(ids).size,ids.length);
  key(svg,'Delete');assert.equal(P.state.components.length,4);assert.equal(P.state.connections.length,2);assert.equal(P.state.lines.length,2);
  assert.equal(P.ui.selection.length,0);E.clean();
});
test('Shift selection toggles, Ctrl+A selects all, inputs retain native shortcuts, and copy survives clear',()=>{
  const E=editor(),{P,d,svg,pointer,key,field}=E;P.clearCanvas();
  const a=P.addComponent('CPU',100,100),b=P.addComponent('DDR',400,100);
  P.select(a.id);const body=d.querySelector(`[data-id="${b.id}"] .body`);
  pointer(body,'pointerdown',420,120,{shiftKey:true});assert.equal(P.ui.selection.length,2);
  pointer(body,'pointerdown',420,120,{shiftKey:true});assert.equal(P.ui.selection.length,1);assert.equal(P.ui.selected,a.id);
  key(field('Name'),'c',{ctrlKey:true});assert.equal(P.hasClipboard(),false);
  key(svg,'a',{ctrlKey:true});assert.equal(P.ui.selection.length,2);
  d.querySelector('#copy-selection').click();P.clearCanvas();d.querySelector('#paste-selection').click();assert.equal(P.state.components.length,2);assert.equal(P.ui.selection.length,2);
  const copyIds=P.state.components.map(c=>c.id);assert.ok(!copyIds.includes(a.id));assert.ok(!copyIds.includes(b.id));
  E.clean();
});
test('Marquee uses rotated bounds and group drag cancellation restores positions',()=>{
  const E=editor(),{P,d,svg,pointer,key}=E;P.clearCanvas();
  const a=P.addComponent('CPU',100,100,{rotation:90}),line=P.addLine({x1:150,y1:70,x2:240,y2:230});
  pointer(svg,'pointerdown',260,260);pointer(svg,'pointermove',140,50);pointer(svg,'pointerup',140,50);assert.equal(P.ui.selection.length,2);
  pointer(d.querySelector(`[data-id="${a.id}"] .body`),'pointerdown',180,120);pointer(svg,'pointermove',220,160);assert.equal(a.x,140);
  key(svg,'Escape');assert.equal(a.x,100);assert.equal(line.x1,150);assert.equal(P.ui.selection.length,0);
  E.clean();
});
test('Copying nodes includes internal edges; isolated edges respect capacity and missing endpoints',()=>{
  const E=editor(),{P}=E;P.clearCanvas();
  const a=P.addComponent('CPU'),b=P.addComponent('SDR'),pa=P.addPort(a.id,{maxConnections:1}),pb=P.addPort(b.id,{side:'left',maxConnections:1});
  const edge=P.addConnection({componentId:a.id,portId:pa.id,anchor:'right'},{componentId:b.id,portId:pb.id,anchor:'left'});
  P.selectMany([{id:a.id,kind:'component'},{id:b.id,kind:'component'}]);P.copySelection();P.pasteSelection();assert.equal(P.state.connections.length,2);
  P.select(edge.id,'connection');P.copySelection();P.pasteSelection();assert.equal(P.state.connections.length,2);assert.match(P.ui.warning,/略過/);
  P.select(a.id);P.removeSelected();P.pasteSelection();assert.equal(P.state.connections.length,1);
  assert.ok(P.state.connections.every(e=>P.component(e.source.componentId)&&P.component(e.target.componentId)));
  E.clean();
});
test('Workspace dimensions, zoom, fit and pan change the visible range without moving objects',()=>{
  const E=editor(),{P,d,svg,pointer,input}=E;
  const component=P.state.components[0],original={x:component.x,y:component.y};
  input(d.querySelector('#workspace-width'),'2400');input(d.querySelector('#workspace-height'),'1600');d.querySelector('#apply-workspace').click();
  assert.equal(P.state.workspace.width,2400);assert.equal(P.state.workspace.height,1600);assert.equal(svg.getAttribute('viewBox'),'0 0 2400 1600');
  assert.equal(d.querySelector('#canvas-background').getAttribute('width'),'2400');assert.equal(d.querySelector('#canvas-background').getAttribute('height'),'1600');
  d.querySelector('#zoom-in').click();const zoomed=svg.getAttribute('viewBox').split(' ').map(Number);assert.ok(zoomed[2]<2400);assert.match(d.querySelector('#zoom-status').textContent,/125%/);
  d.querySelector('#fit-view').click();assert.equal(svg.getAttribute('viewBox'),'0 0 2400 1600');
  d.querySelector('#pan-mode').click();pointer(svg,'pointerdown',700,425);pointer(svg,'pointermove',560,340);pointer(svg,'pointerup',560,340);
  const panned=svg.getAttribute('viewBox').split(' ').map(Number);assert.equal(panned[0],240);assert.equal(panned[1],160);assert.equal(component.x,original.x);assert.equal(component.y,original.y);
  d.querySelector('#fit-view').click();assert.equal(svg.getAttribute('viewBox'),'0 0 2400 1600');
  input(d.querySelector('#workspace-width'),'399');d.querySelector('#apply-workspace').click();assert.equal(P.state.workspace.width,2400);assert.equal(d.querySelector('#graph-warning').hidden,false);
  input(d.querySelector('#workspace-width'),'10000');input(d.querySelector('#workspace-height'),'10000');d.querySelector('#apply-workspace').click();assert.equal(svg.getAttribute('viewBox'),'0 0 10000 10000');
  E.clean();
});
test('Block colors render immediately, copy with components and restore from local save',()=>{
  const E=editor(),{P,d,pointer,input,field,svg}=E;
  const cpu=P.state.components.find(c=>c.type==='CPU'),body=d.querySelector(`[data-id="${cpu.id}"] .body`);
  pointer(body,'pointerdown',cpu.x+10,cpu.y+10);pointer(svg,'pointerup');
  input(field('Block Color'),'#a13f6b');assert.equal(cpu.renderColor,'#a13f6b');assert.equal(body.getAttribute('fill'),'#a13f6b');assert.match(body.style.fill,/161, 63, 107/);
  P.copySelection();P.pasteSelection();const copy=P.component(P.ui.selection.find(s=>s.kind==='component').id);assert.equal(copy.renderColor,'#a13f6b');
  assert.equal(P.saveProject(),true);const savedCount=P.state.components.length;
  P.update(cpu.id,{name:'Mutated',renderColor:'#ffffff'});P.clearCanvas();assert.equal(P.state.components.length,0);
  assert.equal(P.loadSavedProject(),true);assert.equal(P.state.components.length,savedCount);
  const restored=P.component(cpu.id);assert.equal(restored.name,'CPU');assert.equal(restored.renderColor,'#a13f6b');
  assert.equal(d.querySelector(`[data-id="${cpu.id}"] .body`).getAttribute('fill'),'#a13f6b');assert.match(d.querySelector(`[data-id="${cpu.id}"] .body`).style.fill,/161, 63, 107/);
  assert.equal(d.querySelectorAll('.block').length,savedCount);assert.equal(d.querySelectorAll('.connection').length,P.state.connections.length);
  E.clean();
});
test('JSON import validates graph references and export SVG is a clean full-workspace image',()=>{
  const E=editor(),{P,d}=E,original=JSON.stringify(P.state),data=JSON.parse(original);
  data.project.name='Imported Project';data.workspace={width:2200,height:1200};data.components[0].renderColor='#336699';
  assert.equal(P.importProjectText(JSON.stringify(data)),true);assert.equal(P.state.project.name,'Imported Project');assert.equal(P.state.workspace.width,2200);
  const svg=P.buildExportSvg();assert.match(svg,/viewBox="0 0 2200 1200"/);assert.match(svg,/fill="#336699"/);assert.doesNotMatch(svg,/selection-box|connection-preview|resize-handle|connection-point|edge-hit|line-handle/);
  const snapshot=JSON.stringify(P.state),broken=JSON.parse(snapshot);broken.connections[0].source.componentId='missing';
  assert.equal(P.importProjectText(JSON.stringify(broken)),false);assert.equal(JSON.stringify(P.state),snapshot);assert.match(P.ui.warning,/匯入失敗/);
  const duplicate=JSON.parse(snapshot);duplicate.lines.push({...duplicate.lines[0],id:duplicate.components[0].id});
  if(!duplicate.lines[0])duplicate.lines.push({id:duplicate.components[0].id,x1:0,y1:0,x2:10,y2:10,label:'',arrows:'end'});
  assert.equal(P.importProjectText(JSON.stringify(duplicate)),false);assert.equal(JSON.stringify(P.state),snapshot);
  assert.equal(P.importProjectText('{bad json'),false);assert.equal(JSON.stringify(P.state),snapshot);
  E.clean();
});
test('JSON and PNG exports produce downloads; PNG scales very large workspaces safely',async()=>{
  const E=editor(),{P,w,d}=E,downloads=[];
  w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
  P.exportProject();assert.ok(downloads[0].endsWith('.json'));
  let drawn=false,canvasSize;
  w.Image=class{set src(value){this._src=value;queueMicrotask(()=>this.onload());}};
  w.HTMLCanvasElement.prototype.getContext=()=>({fillStyle:'',fillRect(){},drawImage(){drawn=true;}});
  w.HTMLCanvasElement.prototype.toBlob=function(callback){canvasSize=[this.width,this.height];callback(new w.Blob(['png'],{type:'image/png'}));};
  P.resizeWorkspace(10000,6000);assert.equal(await P.exportPNG(),true);assert.equal(drawn,true);assert.ok(downloads[1].endsWith('.png'));
  assert.deepEqual(canvasSize,[8192,4915]);
  const canvas=d.querySelector('canvas');assert.equal(canvas,null);
  E.clean();
});

test('Theme toggle persists in project state and block typography renders immediately',()=>{
  const E=editor(),{P,d,svg,pointer,input,field}=E;
  assert.equal(d.documentElement.dataset.theme,'dark');d.querySelector('#theme-toggle').click();assert.equal(P.state.appearance.theme,'light');assert.equal(d.documentElement.dataset.theme,'light');assert.match(d.querySelector('#theme-toggle').textContent,/深色/);
  const cpu=P.state.components.find(c=>c.type==='CPU'),node=d.querySelector(`[data-id="${cpu.id}"]`);pointer(node.querySelector('.body'),'pointerdown',cpu.x+10,cpu.y+10);pointer(svg,'pointerup');
  input(field('Font'),'Consolas');input(field('Font Size'),'22');input(field('Text Color'),'#cc3366');
  assert.equal(cpu.fontFamily,'Consolas');assert.equal(cpu.fontSize,22);assert.equal(cpu.textColor,'#cc3366');assert.equal(node.querySelector('.name').style.fontFamily,'Consolas');assert.equal(node.querySelector('.name').style.fontSize,'22px');assert.match(node.querySelector('.name').style.fill,/204, 51, 102/);
  const exported=P.buildExportSvg();assert.match(exported,/fill="#f4f7fa"/);P.saveProject();d.querySelector('#theme-toggle').click();P.loadSavedProject();assert.equal(d.documentElement.dataset.theme,'light');E.clean();
});

test('Text boxes create, edit, move, resize, copy, save and clear as first-class objects',()=>{
  const E=editor(),{P,d,svg,pointer,input,field,key}=E;P.clearCanvas();d.querySelector('#text-mode').click();assert.equal(P.ui.mode,'text');
  pointer(svg,'pointerdown',100,120);pointer(svg,'pointermove',380,260);pointer(svg,'pointerup',380,260);assert.equal(P.state.textBoxes.length,1);assert.equal(P.ui.selectedKind,'text');assert.equal(P.ui.mode,'select');
  const box=P.state.textBoxes[0],node=d.querySelector(`[data-text-id="${box.id}"]`);assert.ok(node);assert.equal(node.querySelectorAll('.text-resize-handle').length,8);
  input(field('Text'),'RF signal chain\nPrototype annotation');input(field('Font'),'Georgia');input(field('Font Size'),'24');input(field('Text Color'),'#112233');input(field('Background Color'),'#ddeeff');input(field('Border Color'),'#445566');
  assert.equal(box.text,'RF signal chain\nPrototype annotation');assert.equal(box.fontFamily,'Georgia');assert.equal(box.fontSize,24);assert.match(node.querySelector('.text-box-content').textContent,/Prototypeannotation/);assert.match(node.querySelector('.text-box-body').style.fill,/221, 238, 255/);
  pointer(node.querySelector('.text-box-body'),'pointerdown',120,140);pointer(svg,'pointermove',180,200);pointer(svg,'pointerup',180,200);assert.equal(box.x,160);assert.equal(box.y,180);
  pointer(node.querySelector('[data-text-handle="se"]'),'pointerdown',440,320);pointer(svg,'pointermove',520,380);pointer(svg,'pointerup',520,380);assert.equal(box.width,360);assert.equal(box.height,200);
  key(svg,'c',{ctrlKey:true});key(svg,'v',{ctrlKey:true});assert.equal(P.state.textBoxes.length,2);assert.equal(P.ui.selectedKind,'text');assert.notEqual(P.ui.selected,box.id);
  P.saveProject();P.clearCanvas();assert.equal(d.querySelectorAll('.text-box').length,0);P.loadSavedProject();assert.equal(P.state.textBoxes.length,2);assert.equal(d.querySelectorAll('.text-box').length,2);
  P.addComponent('CPU');const saved=JSON.parse(JSON.stringify(P.state));delete saved.appearance;delete saved.textBoxes;saved.components.forEach(c=>{delete c.fontFamily;delete c.fontSize;delete c.textColor;});assert.equal(P.importProjectText(JSON.stringify(saved)),true);assert.equal(P.state.appearance.theme,'dark');assert.equal(P.state.textBoxes.length,0);assert.equal(P.state.components[0].fontFamily,'Segoe UI');E.clean();
});



test('Virtual IC placement preserves architecture, clamps geometry and round trips project data',()=>{
  const E=editor(),{P,d,input}=E;
  const original=JSON.stringify(P.state.components);
  d.querySelector('[data-tab="placement"]').click();
  d.querySelector('#place-all').click();
  assert.equal(P.state.placements.length,P.state.components.length);
  d.querySelector('#place-all').click();
  assert.equal(P.state.placements.length,P.state.components.length);
  assert.equal(d.querySelectorAll('.pcb-chip').length,P.state.components.length);
  assert.ok(d.querySelectorAll('#pcb-nets line').length>0);
  const p=P.state.placements.at(-1);
  input(d.querySelector('#placement-editor input'),'999','change');
  assert.equal(p.x,P.state.board.width-p.width);
  const rotate=[...d.querySelectorAll('#placement-editor button')].find(b=>b.textContent==='旋轉 90°');rotate.click();
  assert.equal(p.rotation,90);
  const pcb=d.querySelector('#pcb-canvas');
  pcb.getBoundingClientRect=()=>({left:0,top:0,width:170,height:110});
  pcb.setPointerCapture=()=>{};
  E.pointer(d.querySelector(`#pcb-canvas [data-component="${p.componentId}"]`),'pointerdown',p.x+7,p.y+7);
  E.pointer(pcb,'pointermove',25,35);E.pointer(pcb,'pointerup',25,35);
  assert.equal(p.x,18);assert.equal(p.y,28);
  input(d.querySelector('#board-width'),'20','input');
  input(d.querySelector('#board-height'),'20','input');d.querySelector('#apply-board').click();
  assert.equal(P.state.board.width,20);
  assert.ok(P.state.placements.every(p=>p.x+P.placement.size(p).w<=20&&p.y+P.placement.size(p).h<=20));
  assert.match(d.querySelector('#placement-message').textContent,/重疊/);
  assert.equal(JSON.stringify(P.state.components),original);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);
  assert.equal(JSON.stringify(P.state),saved);
  const invalid=JSON.parse(saved);invalid.placements[0].width=-1;
  assert.equal(P.importProjectText(JSON.stringify(invalid)),false);
  assert.equal(JSON.stringify(P.state),saved);
  P.select(P.state.placements[0].componentId);P.removeSelected();
  assert.equal(P.state.placements.length,P.state.components.length);
  P.clearCanvas();assert.equal(d.querySelectorAll('.pcb-chip').length,0);
  E.clean();
});
test('Architecture IC dimensions drive placement, area, copy and legacy migration',()=>{
  const E=editor(),{P,d,input,field}=E;
  const c=P.state.components[0];P.select(c.id);
  input(field('IC 長 (mm)'),'18.5','change');input(field('IC 寬 (mm)'),'9.2','change');
  assert.equal(c.icWidth,18.5);assert.equal(c.icHeight,9.2);
  assert.equal(field('IC 面積 (mm²)').value,'170.2');
  P.placement.place(c.id);const p=P.state.placements[0];
  assert.equal(p.width,18.5);assert.equal(p.height,9.2);
  p.rotation=90;p.x=150;
  input(field('IC 寬 (mm)'),'20','change');
  assert.equal(p.height,20);assert.equal(p.x,140);
  assert.equal(P.update(c.id,{icWidth:101},'ic-size'),false);
  assert.equal(c.icWidth,18.5);assert.equal(p.width,18.5);
  assert.equal(P.update(c.id,{icWidth:NaN},'ic-size'),false);
  P.copySelection();P.pasteSelection();assert.equal(P.component(P.ui.selected).icHeight,20);
  d.querySelector('[data-tab="placement"]').click();
  d.querySelector('#inventory button').click();
  const fields=[...d.querySelectorAll('#placement-editor input')];
  assert.equal(fields[2].readOnly,true);assert.equal(fields[2].value,'18.5');
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);
  assert.equal(JSON.stringify(P.state),saved);
  const legacy=JSON.parse(saved);for(const c of legacy.components){delete c.icWidth;delete c.icHeight;}
  assert.equal(P.importProjectText(JSON.stringify(legacy)),true);
  assert.equal(P.component(c.id).icWidth,18.5);assert.equal(P.component(c.id).icHeight,20);
  E.clean();
});
test('3D IC height, board thickness, camera controls and old project defaults',()=>{
  const E=editor(),{P,d,input,field,pointer,key}=E;const c=P.state.components[0];P.select(c.id);
  input(field('IC 長 (mm)'),'20','change');input(field('IC 寬 (mm)'),'10','change');input(field('IC 高 (mm)'),'7.5','change');
  assert.equal(c.icThickness,7.5);assert.equal(field('IC 面積 (mm²)').value,'200');
  assert.equal(P.update(c.id,{icThickness:-1}),false);
  d.querySelector('[data-tab="placement"]').click();P.placement.place(c.id);
  const svg=d.querySelector('#pcb-3d');assert.equal(svg.hasAttribute('hidden'),false);
  assert.equal(svg.querySelectorAll('polygon').length,16); // IC box 12 + two visible board walls 4 (board face is a path)
  assert.match(d.querySelector('#height-summary').textContent,/9.1 mm/);
  input(d.querySelector('#board-thickness'),'2.4');d.querySelector('#apply-board').click();
  assert.equal(P.state.board.thickness,2.4);assert.match(d.querySelector('#height-summary').textContent,/9.9 mm/);
  const before=svg.querySelector('polygon').getAttribute('points'),state=JSON.stringify(P.state);
  svg.setPointerCapture=()=>{};pointer(svg,'pointerdown',10,10);pointer(svg,'pointermove',60,40);pointer(svg,'pointerup',60,40);
  assert.notEqual(svg.querySelector('polygon').getAttribute('points'),before);assert.equal(JSON.stringify(P.state),state);
  const bounds=svg.getAttribute('viewBox');key(svg,'+');assert.notEqual(svg.getAttribute('viewBox'),bounds);
  d.querySelector('#view-top').click();assert.equal(svg.hasAttribute('hidden'),true);assert.equal(d.querySelector('#pcb-canvas').hasAttribute('hidden'),false);
  d.querySelector('#view-3d').click();assert.equal(svg.hasAttribute('hidden'),false);
  const saved=JSON.stringify(P.state);P.clearCanvas();assert.equal(P.importProjectText(saved),true);
  assert.equal(P.component(c.id).icThickness,7.5);assert.equal(P.state.board.thickness,2.4);
  const legacy=JSON.parse(saved);delete legacy.board.thickness;for(const c of legacy.components)delete c.icThickness;
  assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.state.board.thickness,1.6);assert.equal(P.component(c.id).icThickness,1.5);
  const invalid=JSON.parse(saved);invalid.board.thickness=-2;assert.equal(P.importProjectText(JSON.stringify(invalid)),false);
  E.clean();
});
test('3D board never paints over IC top surfaces at different board positions and camera angles',()=>{
  const E=editor(),{P,d,pointer}=E;P.clearCanvas();
  const c=P.addComponent('CPU');P.placement.place(c.id);
  d.querySelector('[data-tab="placement"]').click();
  d.querySelector('#show-ratsnest').checked=false;
  const svg=d.querySelector('#pcb-3d');svg.setPointerCapture=()=>{};
  const placement=P.state.placements[0];
  function contains(poly,point){
    const ps=poly.getAttribute('points').split(' ').map(p=>p.split(',').map(Number));let inside=false;
    for(let i=0,j=ps.length-1;i<ps.length;j=i++){
      const [x,y]=ps[i],[X,Y]=ps[j];
      if((y>point.y)!==(Y>point.y)&&point.x<(X-x)*(point.y-y)/(Y-y)+x)inside=!inside;
    }
    return inside;
  }
  for(const [x,y] of [[4,4],[140,4],[4,80],[140,80]]){
    placement.x=x;placement.y=y;
    for(const yaw of [-2.5,-1,0,1,2.5])for(const tilt of [-1.3,-.4,.4,1.3]){
      d.querySelector('#reset-3d').click();
      pointer(svg,'pointerdown',0,0);pointer(svg,'pointermove',(yaw+.55)*100,(tilt-1.05)*100);pointer(svg,'pointerup',(yaw+.55)*100,(tilt-1.05)*100);
      const center=P.pcb3d.project(x+6,y+6,P.state.board.thickness+c.icThickness);
      const covering=[...svg.querySelectorAll('polygon')].filter(poly=>contains(poly,center));
      assert.ok(covering.length>0);
      assert.equal(covering.at(-1).closest('[data-component]')?.dataset.component,c.id,`IC at ${x},${y}, yaw ${yaw}, tilt ${tilt} must remain visible`);
      assert.equal(svg.firstElementChild.dataset.layer,'board');
    }
  }
  E.clean();
});
test('IC packages persist and SOT pins are even, symmetric and rotate with the body',()=>{
  const E=editor(),{P,d,input,field}=E;const c=P.state.components[0];P.select(c.id);
  assert.equal(c.icPackage,'QFN');
  input(field('IC 封裝'),'SOT','change');assert.equal(c.icPackage,'SOT');
  input(field('SOT 總 PIN 腳數'),'10','change');assert.equal(c.icPinCount,10);
  assert.match(d.querySelector('#properties-content').textContent,/左側 5 腳 · 右側 5 腳/);
  input(field('SOT 總 PIN 腳數'),'7','change');assert.equal(c.icPinCount,10);
  assert.equal(field('SOT 總 PIN 腳數').checkValidity(),false);
  for(const n of [0,3,65,4.5,NaN])assert.equal(P.update(c.id,{icPinCount:n}),false);
  assert.equal(P.update(c.id,{icPackage:'UNKNOWN'}),false);
  const {pads}=P.icGeometry(c);assert.equal(pads.length,10);
  for(let i=0;i<pads.length;i+=2){assert.equal(pads[i].y,pads[i+1].y);assert.ok(Math.abs(pads[i].x+pads[i+1].x+pads[i].w-c.icWidth)<1e-9);}
  for(const rotation of [0,90,180,270])for(const pad of pads){const r=P.icRect(pad,c,rotation),w=rotation%180?c.icHeight:c.icWidth,h=rotation%180?c.icWidth:c.icHeight;assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=w+1e-9&&r.y+r.h<=h+1e-9);}
  d.querySelector('[data-tab="placement"]').click();P.placement.place(c.id);
  assert.equal(d.querySelectorAll('#pcb-canvas .pcb-lead').length,10);
  assert.equal(d.querySelectorAll('#pcb-3d .pcb-lead').length,60);
  P.copySelection();P.pasteSelection();assert.equal(P.component(P.ui.selected).icPackage,'SOT');assert.equal(P.component(P.ui.selected).icPinCount,10);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const invalid=JSON.parse(saved);invalid.components[0].icPinCount=9;assert.equal(P.importProjectText(JSON.stringify(invalid)),false);
  const legacy=JSON.parse(saved);for(const c of legacy.components){delete c.icPackage;delete c.icPinCount;}
  assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.component(c.id).icPackage,'QFN');
  P.select(c.id);input(field('IC 封裝'),'BGA','change');assert.equal(c.icPackage,'SOT');assert.equal(P.component(c.id).icPackage,'BGA');assert.equal(field('SOT 總 PIN 腳數'),undefined);
  E.clean();
});
test('PCB resize preserves input drafts and applies board area with bounded placements',()=>{
  const E=editor(),{P,d,input}=E;P.clearCanvas();const c=P.addComponent('CPU');
  d.querySelector('[data-tab="placement"]').click();P.placement.place(c.id);
  const p=P.state.placements[0];p.x=140;p.y=80;
  input(d.querySelector('#board-width'),'50');input(d.querySelector('#board-height'),'50');
  P.notify('selection');assert.equal(d.querySelector('#board-width').value,'50');assert.equal(d.querySelector('#board-height').value,'50');
  d.querySelector('#apply-board').click();
  assert.equal(P.state.board.width,50);assert.equal(P.state.board.height,50);
  assert.equal(d.querySelector('#pcb-board').getAttribute('width'),'50');
  assert.equal(p.x,38);assert.equal(p.y,38);assert.match(d.querySelector('#board-message').textContent,/2500 mm²/);
  input(d.querySelector('#board-width'),'10');d.querySelector('#apply-board').click();
  assert.equal(P.state.board.width,50);assert.match(d.querySelector('#board-message').textContent,/容納/);
  assert.equal(d.querySelector('#board-width').value,'10');
  E.clean();
});
test('Bottom placements filter by face, avoid cross-face collisions and render below the PCB',()=>{
  const E=editor(),{P,d,input}=E;P.clearCanvas();
  const top=P.addComponent('CPU',0,0,{icThickness:4}),bottom=P.addComponent('DDR',0,0,{icThickness:3});
  d.querySelector('[data-tab="placement"]').click();P.placement.place(top.id);
  input(d.querySelector('#placement-side'),'bottom','change');P.placement.place(bottom.id);
  const a=P.state.placements[0],b=P.state.placements[1];Object.assign(a,{x:10,y:10});Object.assign(b,{x:10,y:10});P.notify('placement-update');
  assert.equal(b.side,'bottom');assert.equal(d.querySelectorAll('#pcb-canvas .pcb-chip').length,1);
  assert.equal(d.querySelector('#pcb-canvas .pcb-chip').dataset.component,bottom.id);
  assert.match(d.querySelector('#placement-message').textContent,/無元件重疊/);
  assert.match(d.querySelector('#height-summary').textContent,/8.6 mm/);
  const svg=d.querySelector('#pcb-3d');
  assert.equal(svg.firstElementChild.querySelector('[data-component]').dataset.component,bottom.id);
  d.querySelector('#look-bottom').click();
  assert.equal(svg.lastElementChild.querySelector('[data-component]').dataset.component,bottom.id);
  assert.equal(svg.firstElementChild.querySelector('[data-component]').dataset.component,top.id);
  assert.ok([...svg.lastElementChild.querySelectorAll('text')].some(n=>n.textContent==='DDR'));
  d.querySelector('#reset-3d').click();assert.equal(svg.lastElementChild.querySelector('[data-component]').dataset.component,top.id);
  input(d.querySelector('#selected-placement-side'),'top','change');assert.equal(b.side,'top');
  assert.match(d.querySelector('#placement-message').textContent,/2 顆元件重疊/);
  input(d.querySelector('#selected-placement-side'),'bottom','change');
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const invalid=JSON.parse(saved);invalid.placements[0].side='invalid';assert.equal(P.importProjectText(JSON.stringify(invalid)),false);
  const legacy=JSON.parse(saved);legacy.placements.forEach(p=>delete p.side);assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.ok(P.state.placements.every(p=>p.side==='top'));
  E.clean();
});
test('Per-component TOP/Bottom actions place or move exactly one IC and reveal its face',()=>{
  const E=editor(),{P,d}=E;P.clearCanvas();const a=P.addComponent('CPU'),b=P.addComponent('DDR');
  d.querySelector('[data-tab="placement"]').click();
  const row=id=>[...d.querySelectorAll('#inventory tbody tr')].find(r=>r.dataset.componentId===id);
  assert.equal(d.querySelectorAll('#inventory tbody tr').length,2);assert.equal(P.state.placements.length,0);
  assert.equal(row(a.id).querySelector('.placement-side-status').textContent,'未擺放');
  row(a.id).querySelector('[data-place-side="bottom"]').click();
  const p=P.state.placements[0];assert.equal(p.componentId,a.id);assert.equal(p.side,'bottom');assert.equal(d.querySelector('#placement-side').value,'bottom');
  assert.equal(d.querySelector('#pcb-canvas').hasAttribute('hidden'),false);assert.equal(d.querySelectorAll('#pcb-canvas .pcb-chip').length,1);
  row(b.id).querySelector('[data-place-side="top"]').click();assert.equal(P.state.placements.length,2);assert.equal(P.state.placements[1].side,'top');
  Object.assign(p,{x:20,y:25,rotation:90});const id=p.id;
  row(a.id).querySelector('[data-place-side="top"]').click();
  assert.equal(P.state.placements.length,2);assert.equal(p.id,id);assert.equal(p.x,20);assert.equal(p.y,25);assert.equal(p.rotation,90);assert.equal(p.side,'top');
  assert.equal(row(a.id).querySelector('[data-place-side="top"]').getAttribute('aria-pressed'),'true');
  assert.equal(d.querySelectorAll('#pcb-canvas .pcb-chip').length,2);
  row(a.id).querySelector('[data-place-side="top"]').click();assert.equal(P.state.placements.length,2);
  const huge=P.addComponent('FPGA',0,0,{icWidth:200});row(huge.id).querySelector('[data-place-side="bottom"]').click();assert.equal(P.state.placements.length,2);assert.match(d.querySelector('#placement-message').textContent,/超出/);
  assert.ok(d.querySelector('#inventory').compareDocumentPosition(d.querySelector('.pcb-wrap'))&E.w.Node.DOCUMENT_POSITION_FOLLOWING);
  E.clean();
});
test('Link Budget properties, fourth page, settings persistence and Excel export integrate with the editor',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  const trx=P.addComponent('RF Transceiver'),pa=P.addComponent('PA'),ant=P.addComponent('Antenna');
  P.select(trx.id);input(field('Tx 路數'),'2','change');input(field('Tx DA Power (dBm)'),'1.5','change');input(field('Rx LNA Gain (dB)'),'10','change');input(field('Rx LNA NF (dB)'),'4','change');
  assert.equal(trx.txChannels,2);assert.equal(trx.txPower,1.5);
  P.select(pa.id);input(field('Gain (dB)'),'20','change');input(field('Output P1dB (dBm)'),'18','change');
  const end=c=>({componentId:c.id,portId:null,anchor:'right'}),edge=P.addConnection(end(trx),end(pa),{interfaceType:'RF'});P.addConnection(end(pa),end(ant),{interfaceType:'RF'});
  P.select(edge.id,'connection');input(field('Loss (dB)'),'1','change');input(field('Tx 通道'),'2','change');
  d.querySelector('[data-tab="budget"]').click();assert.equal(d.querySelector('#budget-view').hidden,false);assert.equal(d.querySelector('#architecture-view').hidden,true);assert.match(d.querySelector('#budget-results').textContent,/18.00/);assert.match(d.querySelector('#budget-results').textContent,/尚未連接/);
  input(d.querySelector('#budget-bandwidth'),'40','change');input(d.querySelector('#budget-snr'),'8.5','change');assert.equal(P.state.linkBudget.bandwidthMHz,40);assert.equal(P.state.linkBudget.snrDb,8.5);
  input(d.querySelector('#budget-frequency'),'3500','change');assert.equal(P.state.linkBudget.frequencyMHz,3500);assert.equal(P.state.linkBudget.bandwidthMHz,40);assert.match(d.querySelector('#budget-summary').textContent,/3500 MHz/);
  d.querySelector('[data-tab="checks"]').click();assert.equal(d.querySelector('#prd-frequencyMHz').value,'3500');input(d.querySelector('#prd-frequencyMHz'),'5800','change');assert.equal(P.state.linkBudget.frequencyMHz,5800);d.querySelector('[data-tab="budget"]').click();assert.equal(d.querySelector('#budget-frequency').value,'5800');
  input(d.querySelector('#budget-frequency'),'-1','change');assert.equal(P.state.linkBudget.frequencyMHz,5800);input(d.querySelector('#budget-frequency'),'','change');assert.equal(P.state.linkBudget.frequencyMHz,null);
  {const legacy=JSON.parse(JSON.stringify(P.state));delete legacy.linkBudget.frequencyMHz;legacy.prd.frequencyMHz=2400;assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.state.linkBudget.frequencyMHz,2400);assert.equal('frequencyMHz' in P.state.prd,false);P.state.linkBudget.frequencyMHz=null;}
  assert.equal(P.budgetUI.exportExcel(),true);assert.match(d.querySelector('#budget-status').textContent,/Excel 匯出完成/);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const bad=JSON.parse(saved);bad.components[0].txChannels=6;assert.equal(P.importProjectText(JSON.stringify(bad)),false);
  const old=JSON.parse(saved);delete old.linkBudget;for(const c of old.components)for(const [key] of P.rfFields(c))delete c[key];for(const e of old.connections){delete e.loss;delete e.rfMode;delete e.txChannel;delete e.rxChannel;}
  assert.equal(P.importProjectText(JSON.stringify(old)),true);assert.equal(P.state.linkBudget.bandwidthMHz,20);assert.equal(P.component(trx.id).txChannels,1);assert.equal(P.component(trx.id).txPower,null);assert.equal(P.connection(edge.id).loss,0);
  E.clean();
});
test('RF inspector fields appear first and selection resets scroll; SDR explains where to edit RF',()=>{
  const E=editor(),{P,d}=E,panel=d.querySelector('#properties-content');
  const sdr=P.state.components.find(c=>c.type==='SDR'),pa=P.state.components.find(c=>c.type==='PA'),trx=P.state.components.find(c=>c.type==='RF Transceiver');
  P.select(sdr.id);assert.match(panel.textContent,/SDR 為基頻/);
  panel.scrollTop=500;P.select(pa.id);assert.equal(panel.scrollTop,0);
  assert.equal(panel.querySelector('input').name,'rfGain');assert.ok(panel.querySelector('[name="p1db"]'));
  panel.scrollTop=400;P.select(trx.id);assert.equal(panel.scrollTop,0);assert.equal(panel.querySelector('input').name,'txChannels');
  assert.ok(panel.querySelector('[name="txPower"]'));assert.ok(panel.querySelector('[name="rxNf"]'));
  const count=P.state.components.length;P.select(sdr.id);[...panel.querySelectorAll('button')].find(b=>b.textContent.includes('新增 RF Transceiver')).click();
  assert.equal(P.state.components.length,count+1);assert.equal(P.component(P.ui.selected).type,'RF Transceiver');assert.ok(P.component(sdr.id));assert.equal(panel.scrollTop,0);
  assert.match(d.querySelector('[data-name="RF Transceiver"]').textContent,/TRX/);
  E.clean();
});
test('RF general Connect infers RF, preserves explicit interfaces, and repairs legacy Digital paths on request',()=>{
  const E=editor(),{P,d}=E;P.clearCanvas();
  const trx=P.addComponent('RF Transceiver',0,0,{txPower:0}),pa=P.addComponent('PA',0,0,{rfGain:20,p1db:25}),sw=P.addComponent('RF Switch',0,0,{rfLoss:1,maxInput:30}),filter=P.addComponent('Filter',0,0,{rfLoss:2,maxInput:30}),ant=P.addComponent('Antenna');
  const end=c=>({componentId:c.id,portId:null,anchor:'right'});
  const auto=P.addConnection(end(trx),end(pa));assert.equal(auto.interfaceType,'RF');P.removeConnection(auto.id);
  const edges=[];for(const [a,b] of [[trx,pa],[pa,sw],[sw,filter],[filter,ant]])edges.push(P.addConnection(end(a),end(b),{interfaceType:'Digital'}));
  const cpu=P.addComponent('CPU');const control=P.addConnection(end(cpu),end(trx));assert.equal(control.interfaceType,'Digital');
  const clock=P.addPort(trx.id,{name:'CLK',type:'Clock',side:'top'});const clk=P.addConnection({...end(trx),portId:clock.id},end(pa));assert.equal(clk.interfaceType,'Clock');
  d.querySelector('[data-tab="budget"]').click();
  assert.match(d.querySelector('#budget-rf-diagnostic').textContent,/4 條/);assert.match(d.querySelector('#budget-results').textContent,/連線類型為 Digital/);
  assert.equal(P.linkBudget.evaluate()[0].valid,false);
  d.querySelector('#budget-convert-rf').click();
  assert.ok(edges.every(e=>e.interfaceType==='RF'));assert.equal(control.interfaceType,'Digital');assert.equal(clk.interfaceType,'Clock');
  assert.equal(d.querySelector('#budget-rf-diagnostic'),null);
  const tx=P.linkBudget.evaluate().find(r=>r.kind==='tx');assert.equal(tx.valid,true);assert.equal(tx.value,17);assert.match(tx.path,/PA → RF Switch → Filter → Antenna/);
  assert.equal(P.linkBudget.evaluate().find(r=>r.kind==='rx').valid,false);
  E.clean();
});
test('RF port editors rebuild with counts and preserve UUIDs, per-port values and copied lane connections',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  const trx=P.addComponent('RF Transceiver'),sw=P.addComponent('RF Switch');P.select(trx.id);
  input(field('Tx 路數'),'4','change');input(field('Rx 路數'),'2','change');
  assert.equal(d.querySelectorAll('#properties-content .port-card').length,6);assert.equal(d.querySelectorAll(`[data-id="${trx.id}"] .rf-port-label`).length,6);
  const tx=P.componentPorts(trx.id).find(p=>p.rfKey==='tx:3');
  P.select(sw.id);input(field('RF 分支 Port 數量'),'3','change');assert.equal(d.querySelectorAll('#properties-content .port-card').length,4);
  const p=P.componentPorts(sw.id)[0],card=d.querySelector(`.port-card[data-port-id="${p.id}"]`);
  input(card.querySelector('[name="loss"]'),'0.7','change');input(card.querySelector('[name="maxLevel"]'),'24','change');assert.equal(p.loss,.7);assert.equal(p.maxLevel,24);
  const edge=P.addConnection({componentId:trx.id,portId:tx.id,anchor:'right'},{componentId:sw.id,portId:p.id,anchor:'left'});assert.equal(edge.txChannel,3);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  P.selectMany([{id:trx.id,kind:'component'},{id:sw.id,kind:'component'}]);P.copySelection();P.pasteSelection();
  const copied=P.ui.selection.filter(s=>s.kind==='component').map(s=>P.component(s.id)),copyTrx=copied.find(c=>P.isTrx(c)),copySw=copied.find(c=>c.type==='RF Switch');
  assert.equal(P.componentPorts(copyTrx.id).filter(p=>p.type==='RF').length,6);assert.equal(P.componentPorts(copySw.id).filter(p=>p.type==='RF').length,4);assert.equal(P.componentPorts(copySw.id)[0].loss,.7);
  const old=JSON.parse(saved);const oldTx=old.ports.find(p=>p.id===tx.id);delete oldTx.rfKey;oldTx.name='RF_OUT';
  assert.equal(P.importProjectText(JSON.stringify(old)),true);assert.ok(P.port(tx.id));assert.equal(P.connection(edge.id).source.portId,tx.id);
  E.clean();
});
test('Fixed RF layout uses right TRX ports, left switch branches and one persistent RFC including legacy migration',()=>{
  const E=editor(),{P}=E;P.clearCanvas();
  const trx=P.addComponent('RF Transceiver',0,0,{txChannels:2,rxChannels:2}),sw=P.addComponent('RF Switch');
  const rf=P.componentPorts(trx.id);assert.ok(rf.every(p=>p.side==='right'));assert.equal(rf.length,4);
  const common=P.componentPorts(sw.id).find(p=>p.rfKey==='rfc');assert.equal(common.name,'RFC');assert.equal(common.side,'right');
  assert.ok(P.componentPorts(sw.id).filter(p=>p.rfKey.startsWith('rf:')).every(p=>p.side==='left'));
  P.updatePort(common.id,{loss:.8,maxLevel:25});const rx=rf.find(p=>p.rfKey==='rx:2');
  const e=P.addConnection({componentId:sw.id,portId:common.id,anchor:'right'},{componentId:trx.id,portId:rx.id,anchor:'right'});assert.ok(e);
  assert.equal(P.updatePort(rx.id,{side:'left'}),false);
  P.update(sw.id,{rfPortCount:4});assert.equal(P.componentPorts(sw.id).filter(p=>p.rfKey==='rfc').length,1);assert.equal(P.port(common.id).loss,.8);
  P.update(sw.id,{rfPortCount:2});assert.equal(P.port(common.id).maxLevel,25);assert.equal(P.connection(e.id).source.portId,common.id);
  const old=JSON.parse(JSON.stringify(P.state));const oldSw=old.components.find(c=>c.id===sw.id);delete oldSw.rfPortLayout;
  old.ports=old.ports.filter(p=>!(p.componentId===sw.id&&p.rfKey==='rf:2'));
  const oldCommon=old.ports.find(p=>p.id===common.id);oldCommon.rfKey='rf:2';oldCommon.name='RF2';
  const oldRx=old.ports.find(p=>p.id===rx.id);oldRx.side='left';old.connections[0].target.anchor='left';
  assert.equal(P.importProjectText(JSON.stringify(old)),true);assert.equal(P.port(common.id).name,'RFC');assert.equal(P.port(common.id).loss,.8);assert.equal(P.port(rx.id).side,'right');assert.equal(P.connection(e.id).target.anchor,'right');
  assert.equal(P.componentPorts(sw.id).filter(p=>p.side==='right').length,1);assert.equal(P.componentPorts(sw.id).filter(p=>p.side==='left').length,2);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('TRX signal-mode controls update differential wiring and persist through copy/load with Balun',()=>{
  const E=editor(),{P,d,input}=E;P.clearCanvas();const trx=P.addComponent('RF Transceiver'),balun=P.addComponent('Balun');P.select(trx.id);
  const tx=P.componentPorts(trx.id).find(p=>p.rfKey==='tx:1'),balanced=P.componentPorts(balun.id).find(p=>p.rfKey==='balanced');
  const selector=d.querySelector(`.port-card[data-port-id="${tx.id}"] [name="signalMode"]`);input(selector,'differential','change');assert.equal(tx.signalMode,'differential');
  const edge=P.addConnection({componentId:trx.id,portId:tx.id,anchor:'right'},{componentId:balun.id,portId:balanced.id,anchor:'left'});
  assert.equal(d.querySelector(`[data-edge-id="${edge.id}"]`).classList.contains('rf-differential'),false);
  assert.match(d.querySelector(`[data-id="${trx.id}"] [data-port-id="${tx.id}"] .rf-port-label`).textContent,/\+/);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  P.selectMany([{id:trx.id,kind:'component'},{id:balun.id,kind:'component'}]);P.copySelection();P.pasteSelection();
  const copies=P.ui.selection.filter(s=>s.kind==='component').map(s=>P.component(s.id)),copy=copies.find(P.isTrx);
  assert.equal(P.componentPorts(copy.id).find(p=>p.rfKey==='tx:1').signalMode,'differential');
  assert.equal(P.componentPorts(copies.find(c=>c.type==='Balun').id).length,2);
  assert.ok(d.querySelector('[data-name="Balun"]'));
  E.clean();
});
test('Separate differential endpoints accept independent pointer connections and preserve polarity after save/copy',()=>{
  const E=editor(),{P,d,svg,pointer}=E;P.clearCanvas();const trx=P.addComponent('RF Transceiver',100,100),balun=P.addComponent('Balun',500,100);
  const tx=P.componentPorts(trx.id).find(p=>p.rfKey==='tx:1'),bal=P.componentPorts(balun.id).find(p=>p.rfKey==='balanced');P.updatePort(tx.id,{signalMode:'differential'});
  const point=(id,pol)=>d.querySelector(`.connection-point[data-port-id="${id}"][data-polarity="${pol}"]`);
  assert.ok(point(tx.id,'+'));assert.ok(point(tx.id,'-'));
  assert.equal(point(tx.id,'+').querySelector('.rf-port-label').textContent,'TX1+');assert.equal(point(tx.id,'-').querySelector('.rf-port-label').textContent,'TX1-');
  assert.notEqual(point(tx.id,'+').getAttribute('transform'),point(tx.id,'-').getAttribute('transform'));
  for(const pol of ['+','-']){pointer(point(tx.id,pol),'pointerdown',300,160);pointer(svg,'pointermove',500,160);E.hit(point(bal.id,pol));pointer(svg,'pointerup',500,160);}
  assert.equal(P.state.connections.length,2);assert.equal(P.state.connections[0].source.polarity,'+');assert.equal(P.state.connections[1].source.polarity,'-');
  assert.equal(P.portUsage(tx.id,'+'),1);assert.equal(P.portUsage(tx.id,'-'),1);
  assert.ok(P.state.connections.every(e=>!P.rfPair(e)?.error));
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  P.selectMany([{id:trx.id,kind:'component'},{id:balun.id,kind:'component'}]);P.copySelection();P.pasteSelection();
  assert.equal(P.state.connections.length,4);assert.equal(P.state.connections.filter(e=>e.source.polarity==='-').length,2);
  E.clean();
});
test('Keep Out blocks moves across both faces, updates rotated zones and rejects conflicting configuration',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  const a=P.addComponent('CPU',0,0,{icWidth:20,icHeight:10,keepOutSame:true,keepOutOpposite:true,keepOutMargin:3}),b=P.addComponent('DDR',0,0,{icWidth:8,icHeight:8});
  d.querySelector('[data-tab="placement"]').click();P.placement.place(a.id);P.placement.place(b.id);
  const p=P.state.placements.find(p=>p.componentId===a.id),q=P.state.placements.find(p=>p.componentId===b.id);
  assert.equal(P.boardRules.conflict(q),'');assert.ok(d.querySelector('#pcb-keepouts .same'));
  const original={...q};assert.equal(P.placement.commit(q,{x:p.x+20,y:p.y}),false);assert.equal(q.x,original.x);
  assert.equal(P.placement.commit(q,{x:p.x+23,y:p.y}),true);
  assert.equal(P.placement.commit(q,{side:'bottom',x:p.x,y:p.y}),false);
  assert.equal(P.placement.commit(q,{side:'bottom',x:p.x+20,y:p.y}),true);
  assert.equal(P.placement.commit(p,{rotation:90}),true);
  const areas=P.boardRules.zones(p,a);assert.equal(areas.find(a=>a.kind==='opposite').w,10);assert.equal(areas.find(a=>a.kind==='opposite').h,20);
  P.select(a.id);assert.equal(field('同面額外邊距 (mm／每側)').value,'3');
  assert.equal(P.update(a.id,{keepOutMargin:-1}),false);assert.equal(P.update(a.id,{keepOutSame:'yes'}),false);
  P.placement.commit(q,{side:'top',x:p.x+14,y:p.y});assert.equal(P.update(a.id,{keepOutMargin:20}),false);assert.equal(a.keepOutMargin,3);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const invalid=JSON.parse(saved);invalid.components.find(c=>c.id===a.id).keepOutMargin=100;assert.equal(P.importProjectText(JSON.stringify(invalid)),false);
  E.clean();
});
test('CPU specifications, DDR/eMMC capacity and Keep Out persist in copied components and migrate old projects',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  const cpu=P.addComponent('CPU');P.select(cpu.id);input(field('CPU 核心數'),'8','change');input(field('CPU 時脈 (MHz)'),'2400.5','change');assert.equal(cpu.cpuCores,8);assert.equal(cpu.cpuClockMHz,2400.5);
  const ddr=P.addComponent('DDR');P.select(ddr.id);input(field('容量'),'16','change');input(field('容量單位'),'Gb','change');assert.equal(ddr.memoryCapacity,16);assert.equal(ddr.memoryUnit,'Gb');
  d.querySelector('[data-name="eMMC"]').click();const emmc=P.component(P.ui.selected);input(field('容量'),'128','change');assert.equal(emmc.memoryCapacity,128);assert.equal(emmc.memoryUnit,'GB');
  P.update(emmc.id,{keepOutSame:true,keepOutMargin:2,keepOutOpposite:true});P.copySelection();P.pasteSelection();const copy=P.component(P.ui.selected);assert.equal(copy.memoryCapacity,128);assert.equal(copy.keepOutMargin,2);assert.equal(copy.keepOutOpposite,true);
  assert.equal(P.update(cpu.id,{cpuCores:1.5}),false);assert.equal(P.update(ddr.id,{memoryCapacity:-1}),false);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const old=JSON.parse(saved);for(const c of old.components)for(const k of Object.keys(P.componentExtraDefaults))delete c[k];assert.equal(P.importProjectText(JSON.stringify(old)),true);assert.equal(P.component(cpu.id).keepOutSame,false);assert.equal(P.component(cpu.id).cpuCores,null);
  E.clean();
});
test('Keep Out rejection is atomic for board resize, IC resize and per-IC face actions',()=>{
  const E=editor(),{P,d,input}=E;P.clearCanvas();const a=P.addComponent('CPU',0,0,{keepOutSame:true,keepOutMargin:2}),b=P.addComponent('DDR');
  d.querySelector('[data-tab="placement"]').click();P.placement.place(a.id);P.placement.place(b.id);
  const p=P.state.placements.find(p=>p.componentId===a.id),q=P.state.placements.find(p=>p.componentId===b.id);assert.equal(P.placement.commit(q,{x:30,y:4}),true);
  const before=JSON.stringify(P.state.placements);input(d.querySelector('#board-width'),'24');d.querySelector('#apply-board').click();assert.equal(P.state.board.width,160);assert.equal(JSON.stringify(P.state.placements),before);assert.match(d.querySelector('#board-message').textContent,/Keep Out/);
  assert.equal(P.update(a.id,{icWidth:40}),false);assert.equal(a.icWidth,12);assert.equal(JSON.stringify(P.state.placements),before);
  assert.equal(P.update(a.id,{keepOutOpposite:true}),true);assert.equal(P.placement.commit(q,{side:'bottom',x:p.x+20,y:p.y}),true);
  assert.equal(P.placement.commit(q,{x:p.x,y:p.y}),false);assert.equal(q.x,p.x+20);
  E.clean();
});

test('Passive packages and Connector support custom specifications and small placement round trips',()=>{
  const E=editor(),{P,d,input,field}=E;P.clearCanvas();
  for(const type of ['R','L','C']){
    d.querySelector('.component-item[data-name="'+type+'"]').click();
    const c=P.component(P.ui.selected);assert.equal(c.type,type);
    assert.equal(c.icPackage,'0402');
    assert.deepEqual([...field('英制封裝').options].map(o=>o.value),['0201','0402','0603','0804','1005','TQFP','Custom']);
    for(const code of ['0201','0402','0603','0804','1005']){
      input(field('英制封裝'),code,'change');assert.equal(c.icPackage,code);
      assert.equal(c.icWidth,Number((Number(code.slice(0,2))*.254).toFixed(3)));
    }
    input(field('英制封裝'),'0201','change');
    input(field('元件值 / 規格'),'10 kΩ');
    P.state.placements.push({id:P.uuid(),componentId:c.id,x:1,y:1,width:c.icWidth,height:c.icHeight,rotation:0,side:'top'});
    assert.equal(P.importProjectText(JSON.stringify(P.state)),true);
    P.select(c.id);input(field('IC 長 (mm)'),0.7,'change');
    assert.equal(P.component(c.id).icPackage,'Custom');
    input(field('自訂封裝規格'),'特殊封裝');
    assert.equal(P.state.placements.find(p=>p.componentId===c.id).width,0.7);
  }
  const connector=P.addComponent('Connector');P.select(connector.id);
  assert.equal(connector.category,'Connector');assert.equal(connector.icPackage,'Custom');
  input(field('自訂封裝規格'),'2.54 mm header');
  assert.equal(P.importProjectText(JSON.stringify(P.state)),true);
  assert.equal(P.component(connector.id).packageSpec,'2.54 mm header');
  assert.equal(P.state.components[0].componentValue,'10 kΩ');
  assert.equal(P.state.components[0].packageSpec,'特殊封裝');
  E.clean();
});
test('Mechanical screw hole: library entry, size presets, PTH/NPTH, through-hole keep out and persistence',()=>{
  const E=editor(),{P,d,input,field}=E;
  input(d.querySelector('#search'),'螺絲');const items=[...d.querySelectorAll('.component-item')];assert.equal(items.length,1);assert.match(items[0].textContent,/螺絲鎖孔/);
  items[0].click();const hole=P.component(P.ui.selected);
  assert.equal(hole.category,'Mechanical');assert.equal(hole.name,'螺絲鎖孔');assert.equal(hole.shape,'circle');assert.equal(hole.icPackage,'Hole');assert.equal(hole.screwSize,'M3');
  assert.equal(hole.holeDiameter,3.2);assert.equal(hole.padDiameter,6);assert.equal(hole.icWidth,6);assert.equal(hole.keepOutOpposite,true);
  assert.equal(d.querySelector('#properties-content input[name="keepOutOpposite"]').disabled,true);
  input(field('螺絲規格'),'M2','change');assert.equal(hole.holeDiameter,2.2);assert.equal(hole.padDiameter,4.5);assert.equal(hole.icHeight,4.5);assert.equal(hole.icThickness,2);
  input(field('孔型'),'NPTH','change');assert.equal(hole.plated,false);
  input(field('焊墊／禁佈直徑 (mm)'),'5','change');assert.equal(hole.padDiameter,5);assert.equal(hole.icWidth,5);assert.equal(hole.screwSize,'Custom');
  assert.equal(P.update(hole.id,{holeDiameter:6}),false);assert.equal(P.update(hole.id,{keepOutOpposite:false}),false);
  // Through-hole: placed on Top, it blocks the same XY on Bottom.
  P.state.placements=[];P.state.placements.push({id:P.uuid(),componentId:hole.id,x:20,y:20,width:5,height:5,rotation:0,side:'top'});
  const cpu=P.state.components.find(c=>c.type==='CPU');
  assert.match(P.boardRules.valid({id:'x',componentId:cpu.id,x:18,y:18,width:12,height:12,rotation:0,side:'bottom'}),/Keep Out/);
  d.querySelector('[data-tab="placement"]').click();assert.equal(d.querySelectorAll('#pcb-parts .pcb-hole-drill').length,1);
  d.querySelector('#placement-side').value='bottom';d.querySelector('#placement-side').dispatchEvent(new E.w.Event('change'));assert.equal(d.querySelectorAll('#pcb-parts .pcb-hole-through').length,1);
  assert.match(d.querySelector('#inventory').textContent,/自訂 NPTH Ø2.2/);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  const bad=JSON.parse(saved);bad.components.find(c=>c.type==='Screw Hole').padDiameter=1;assert.equal(P.importProjectText(JSON.stringify(bad)),false);
  E.clean();
});
test('Side-launch SMA and IPEX connectors: library, RF link budget loss and board-edge placement check',()=>{
  const E=editor(),{P,d,input}=E;
  input(d.querySelector('#search'),'U.FL');assert.match(d.querySelector('.component-item').textContent,/IPEX/);
  input(d.querySelector('#search'),'側插');const sma=[...d.querySelectorAll('.component-item')].filter(x=>x.textContent.includes('SMA'));assert.equal(sma.length,1);sma[0].click();
  const j1=P.component(P.ui.selected);assert.equal(j1.category,'Connector');assert.equal(j1.name,'SMA 側插接頭');assert.equal(j1.icWidth,6.35);assert.equal(j1.rfLoss,null);
  assert.ok(d.querySelector('#properties-content input[name="rfLoss"]'));
  const ipex=P.addComponent('IPEX');assert.equal(ipex.icWidth,3);assert.equal(ipex.icThickness,1.25);
  // TRX → PA → IPEX → SMA → Antenna : connector losses subtract from Tx output
  P.state.connections=[];P.state.placements=[];
  const end=c=>({componentId:c.id,portId:null,anchor:'right'}),rf=(a,b)=>P.addConnection(end(a),end(b),{interfaceType:'RF',rfMode:'tx'});
  const trx=P.addComponent('RF Transceiver',0,0,{txPower:0}),pa=P.addComponent('PA',0,0,{rfGain:20,p1db:30}),ant=P.addComponent('Antenna');
  rf(trx,pa);rf(pa,ipex);rf(ipex,j1);rf(j1,ant);
  let tx=P.linkBudget.evaluate().find(r=>r.trxId===trx.id&&r.kind==='tx');assert.equal(tx.valid,false);assert.ok(tx.warnings.some(w=>w.includes('rfLoss')));
  P.update(ipex.id,{rfLoss:.3,maxInput:30});P.update(j1.id,{rfLoss:.2,maxInput:33});
  tx=P.linkBudget.evaluate().find(r=>r.trxId===trx.id&&r.kind==='tx');assert.equal(tx.valid,true);assert.ok(Math.abs(tx.value-19.5)<1e-9);assert.match(tx.path,/IPEX 接頭 → SMA 側插接頭 → Antenna/);
  // Edge-mount must touch a board edge
  const p={id:P.uuid(),componentId:j1.id,x:40,y:30,width:j1.icWidth,height:j1.icHeight,rotation:0,side:'top'};P.state.placements.push(p);
  assert.deepEqual([...P.edgeMountIssues()],['SMA 側插接頭']);
  d.querySelector('[data-tab="placement"]').click();P.placement.select(j1.id);assert.match(d.querySelector('#placement-message').textContent,/未貼齊板邊/);
  d.querySelector('#snap-edge').click();assert.equal(P.edgeMountIssues().length,0);assert.equal(p.y,0);
  assert.equal(d.querySelectorAll('#pcb-parts .pcb-connector-barrel').length,1);assert.ok(d.querySelectorAll('#pcb-parts .pcb-connector-box').length>=3);
  assert.match(d.querySelector('#pcb-canvas').getAttribute('viewBox'),/^-1[0-9.]+ /);
  // Rotating to 90° points the barrel at the right edge: no longer flush, snap moves it there.
  P.placement.commit(p,{rotation:90});assert.deepEqual([...P.edgeMountIssues()],['SMA 側插接頭']);d.querySelector('#snap-edge').click();assert.equal(P.edgeMountIssues().length,0);
  // Bottom view shows the bottom ground legs / barrel of the top-mounted SMA as a through-board ghost.
  d.querySelector('#placement-side').value='bottom';d.querySelector('#placement-side').dispatchEvent(new E.w.Event('change'));assert.equal(d.querySelectorAll('#pcb-parts .pcb-connector-through').length,1);
  const q={id:P.uuid(),componentId:ipex.id,x:80,y:50,width:ipex.icWidth,height:ipex.icHeight,rotation:0,side:'bottom'};P.state.placements.push(q);P.placement.render();assert.equal(d.querySelectorAll('#pcb-parts .pcb-connector-shell').length,1);
  P.pcb3d.render();assert.ok(d.querySelectorAll('#pcb-3d [data-component="'+j1.id+'"] polygon').length>20);
  d.querySelector('[data-tab="checks"]').click();
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('Power fields, legacy text migration, PRD power section and 3D heat-up assessment panel',()=>{
  const E=editor(),{P,d,input,field}=E;
  const cpu=P.state.components.find(c=>c.type==='CPU');assert.equal(cpu.powerW,3);assert.equal(cpu.powerMaxW,5); // demo values
  P.select(cpu.id);input(field('典型功耗 (W)'),'2.5','change');assert.equal(cpu.powerW,2.5);
  input(field('峰值功耗 (W)'),'1','change');assert.equal(cpu.powerMaxW,5);
  // Legacy projects stored power as free text: migrated to watts on load.
  const legacy=JSON.parse(JSON.stringify(P.state));const l=legacy.components.find(c=>c.type==='DDR');delete l.powerW;delete l.powerMaxW;l.power='750 mW';delete legacy.thermal;
  assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.state.components.find(c=>c.type==='DDR').powerW,.75);assert.deepEqual({...P.state.thermal},{ambientC:25,hConvWm2K:10,kInplaneWmK:30,emissivity:.9,usePeak:false,b2bWPerKPerPin:.002});
  d.querySelector('[data-tab="checks"]').click();assert.ok(d.querySelector('#prd-power'));assert.match(d.querySelector('#prd-power').textContent,/電源輸入功率/);assert.match(d.querySelector('#prd-summary').textContent,/總功耗/);
  input(d.querySelector('#prd-powerEfficiencyPct'),'80','change');assert.equal(P.state.prd.powerEfficiencyPct,80);
  // 3D heat-up assessment
  d.querySelector('[data-tab="placement"]').click();for(const c of P.state.components)P.placement.place(c.id);
  d.querySelector('#thermal-toggle').click();assert.equal(d.querySelector('#thermal-toggle').getAttribute('aria-pressed'),'true');assert.equal(d.querySelector('#thermal-panel').hidden,false);
  const rows=[...d.querySelectorAll('#thermal-panel tbody tr')];assert.ok(rows.length>=10);assert.equal(rows[0].className,'thermal-hottest');
  const r=P.pcb3d.thermal();assert.equal(rows[0].children[1].textContent.replace('顯示',''),r.parts.find(p=>p.power>0).name);
  const before=r.peakC;input(d.querySelector('#thermal-panel input[name="hConvWm2K"]'),'50','change');assert.equal(P.state.thermal.hConvWm2K,50);assert.ok(P.pcb3d.thermal().peakC<before);
  input(d.querySelector('#thermal-panel input[name="hConvWm2K"]'),'0','change');assert.equal(P.state.thermal.hConvWm2K,50);
  d.querySelector('#thermal-toggle').click();assert.equal(d.querySelector('#thermal-panel').hidden,true);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('PA Properties: Vcc / Iq inputs show the efficiency readout and replace manual power fields',()=>{
  const E=editor(),{P,d,input,field}=E;const pa=P.state.components.find(c=>c.type==='PA');P.select(pa.id);
  assert.ok(field('典型功耗 (W)'));assert.equal(d.querySelector('#pa-readout .pa-row'),null);
  input(field('Vcc (V)'),'5','change');input(field('靜態電流 Iq (mA)'),'400','change');assert.equal(pa.paVcc,5);assert.equal(pa.paIqmA,400);
  const box=d.querySelector('#pa-readout');assert.match(box.textContent,/DC 功耗 P_DC.*2\.000 W/);assert.match(box.textContent,/廢熱/);
  assert.equal([...d.querySelectorAll('#properties-content input[name="powerW"]')].length,0);assert.match(d.querySelector('#properties-content').textContent,/由 PA 模型自動計算/);
  d.querySelector('[data-tab="checks"]').click();assert.match(d.querySelector('#prd-power').textContent,/PA 效率與廢熱/);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('Heat sink Properties presets, 3D fins, panel column and stack height',()=>{
  const E=editor(),{P,d,input,field}=E;const cpu=P.state.components.find(c=>c.type==='CPU');P.select(cpu.id);
  assert.equal(cpu.heatsinkThetaSa,null);input(field('散熱方案'),'large','change');assert.equal(cpu.heatsinkThetaSa,6);assert.equal(cpu.heatsinkHeightMm,15);
  input(field('散熱片熱阻 θsa (°C/W)'),'4','change');assert.equal(cpu.heatsinkThetaSa,4);assert.equal(field('散熱方案').value,'custom');
  d.querySelector('[data-tab="placement"]').click();P.placement.place(cpu.id);P.placement.render();
  assert.match(d.querySelector('#height-summary').textContent,/16\.5 mm|最高 IC：16\.5/);assert.ok(d.querySelectorAll('#pcb-parts .pcb-heatsink').length>=3);
  d.querySelector('#thermal-toggle').click();assert.match(d.querySelector('#thermal-panel').textContent,/散熱片帶走/);assert.match(d.querySelector('#thermal-panel tbody').textContent,/θ 4\.5 °C\/W/);
  P.pcb3d.render();assert.ok([...d.querySelectorAll('#pcb-3d title')].some(t=>t.textContent.includes('散熱片')));
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('I/O mechanical parts: library, variants, edge snapping, realistic 2D/3D models and persistence',()=>{
  const E=editor(),{P,d,input,field}=E;
  for(const [q,label] of [['RJ45','RJ45 網路接口'],['Type-C','USB 接口'],['HDMI','HDMI 接口'],['SIM','SIM 卡槽'],['microSD','SD 卡槽']]){input(d.querySelector('#search'),q);assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes(label)),q);}
  input(d.querySelector('#search'),'RJ45');d.querySelector('.component-item').click();const rj=P.component(P.ui.selected);
  assert.equal(rj.category,'Mechanical');assert.equal(rj.connectorVariant,'magjack');assert.equal(rj.icWidth,15.9);assert.equal(rj.icHeight,21.3);assert.equal(rj.keepOutOpposite,true);assert.equal(P.isEdgeMount(rj),true);
  assert.equal(d.querySelector('#properties-content [name="heatsinkPreset"]'),null);
  input(field('接口規格'),'plain','change');assert.equal(rj.icHeight,16);assert.match(rj.packageSpec,/不含變壓器/);
  const usb=P.addComponent('USB Receptacle');assert.equal(usb.connectorVariant,'c');assert.equal(usb.icWidth,8.94);
  P.update(usb.id,P.ioVariantDefaults('USB Receptacle','a'));assert.equal(usb.icHeight,14);
  const sd=P.addComponent('SD Card Slot');assert.equal(P.isEdgeMount(sd),false);assert.equal(P.update(sd.id,{connectorVariant:'cf'}),false);
  // Placement: edge parts auto-snap with the mouth facing out; models carry decals for the mating face.
  d.querySelector('[data-tab="placement"]').click();P.placement.place(rj.id);P.placement.place(sd.id);assert.equal(P.edgeMountIssues().length,0);
  const m=P.connectorModel(rj,1.6);assert.equal(m.origin,'edge');assert.ok(m.parts.some(x=>x.type==='decal'&&x.plane==='front'&&x.name==='Plug opening'));assert.ok(m.parts.some(x=>x.name?.startsWith('LED')));
  P.placement.render();assert.ok(d.querySelectorAll('#pcb-parts .pcb-connector-decal').length>=3);
  P.pcb3d.render();assert.ok(d.querySelectorAll('#pcb-3d [data-component="'+rj.id+'"] polygon').length>10);
  assert.equal(P.connectorModel(sd,1.6).origin,'center');assert.ok(P.connectorModel(sd,1.6).parts.some(x=>x.name==='Card opening'));
  // Legacy projects without a variant get the first one on load; JSON round trip is stable.
  const legacy=JSON.parse(JSON.stringify(P.state));delete legacy.components.find(c=>c.id===sd.id).connectorVariant;assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.component(sd.id).connectorVariant,'micro');
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('Power input connector: DC barrel jacks and terminal block variants with circular decals',()=>{
  const E=editor(),{P,d,input,field}=E;
  input(d.querySelector('#search'),'電源');const item=[...d.querySelectorAll('.component-item')].find(x=>x.textContent.includes('電源接口'));assert.ok(item);item.click();
  const j=P.component(P.ui.selected);assert.equal(j.category,'Mechanical');assert.equal(j.name,'電源接口');assert.equal(j.connectorVariant,'dc21');assert.equal(P.isEdgeMount(j),true);assert.equal(j.keepOutOpposite,true);
  let m=P.connectorModel(j,1.6);const pin=m.parts.find(x=>x.name==='Center pin');assert.equal(pin.shape,'circle');assert.ok(Math.abs(pin.r-1.05)<1e-9);
  input(field('接口規格'),'dc25','change');assert.ok(Math.abs(P.connectorModel(j,1.6).parts.find(x=>x.name==='Center pin').r-1.25)<1e-9);
  input(field('接口規格'),'tb2','change');assert.equal(j.icWidth,10.16);m=P.connectorModel(j,1.6);assert.equal(m.parts.filter(x=>x.name==='Screw head').length,2);assert.equal(m.parts.filter(x=>x.name==='Wire entry').length,2);
  input(field('接口規格'),'dc135','change');assert.equal(j.keepOutOpposite,false);
  d.querySelector('[data-tab="placement"]').click();P.placement.place(j.id);assert.equal(P.edgeMountIssues().length,0);
  P.pcb3d.render();assert.ok(d.querySelectorAll('#pcb-3d [data-component="'+j.id+'"] polygon').length>5);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
});
test('Shield can: library, styles and sizes, enclosure rules, collisions, PRD open items and X-ray lid',()=>{
  const E=editor(),{P,d,input,field}=E;P.state.placements=[];
  input(d.querySelector('#search'),'shield');const item=[...d.querySelectorAll('.component-item')].find(x=>x.textContent.includes('屏蔽罩'));assert.ok(item);item.click();
  const s=P.component(P.ui.selected);assert.equal(s.category,'Mechanical');assert.equal(s.shieldStyle,'one');assert.equal(s.icWidth,20);assert.equal(s.icThickness,2.5);
  input(field('尺寸'),'l','change');assert.equal(s.icWidth,30);assert.equal(s.icThickness,3);input(field('尺寸'),'m','change');
  input(field('型式'),'two','change');assert.equal(s.shieldStyle,'two');assert.match(s.packageSpec,/兩件式/);assert.equal(P.update(s.id,{shieldStyle:'x'}),false);
  const m=P.connectorModel(s,1.6);assert.ok(m.parts.some(x=>x.name==='Shield lid (removable)'));assert.ok(m.parts.filter(x=>x.name==='Vent hole').length>20);assert.ok(m.parts.some(x=>x.name==='Pick-up area'));
  const lna=P.state.components.find(c=>c.type==='LNA'),cpu=P.state.components.find(c=>c.type==='CPU'),pa=P.state.components.find(c=>c.type==='PA');P.update(lna.id,{icWidth:3,icHeight:3,icThickness:1});P.update(pa.id,{icWidth:4,icHeight:4,icThickness:3});
  const put=(c,x,y)=>P.state.placements.push({id:P.uuid(),componentId:c.id,x,y,width:c.icWidth,height:c.icHeight,rotation:0,side:'top'});
  put(s,10,10);put(lna,14,14);put(pa,20,20);put(cpu,26,12);
  const chk=P.shieldCheck(),e=chk.shields[0];near2(e.innerHeight,2.5-.15-.2);
  assert.deepEqual([...e.enclosed],['LNA','PA']);assert.deepEqual([...e.straddle],['CPU']);assert.equal(e.tooTall.length,1);assert.match(e.tooTall[0],/^PA/);
  d.querySelector('[data-tab="placement"]').click();P.placement.render();
  assert.ok(!d.querySelector(`#pcb-parts [data-component="${lna.id}"]`).classList.contains('collision'));assert.ok(d.querySelector(`#pcb-parts [data-component="${cpu.id}"]`).classList.contains('collision'));
  assert.match(d.querySelector('#placement-message').textContent,/跨越屏蔽罩/);
  d.querySelector('[data-tab="checks"]').click();assert.match(d.querySelector('#prd-gaps').textContent,/高於屏蔽罩/);
  P.update(s.id,{shieldSeeThrough:true});assert.equal(P.connectorModel(s,1.6).parts.find(x=>x.name==='Shield lid (removable)').opacity,.3);
  const saved=JSON.stringify(P.state);assert.equal(P.importProjectText(saved),true);assert.equal(JSON.stringify(P.state),saved);
  E.clean();
  function near2(a,b){assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);}
});
test('Board outline: rounded corners and circular boards constrain placement, edge snapping and persistence',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];const G=P.boardGeom;
  d.querySelector('[data-tab="placement"]').click();
  // Rounded rectangle: a part in the very corner is outside the arc.
  input(d.querySelector('#board-shape'),'round','change');assert.equal(d.querySelector('#board-radius-field').hidden,false);
  input(d.querySelector('#board-width'),'80');input(d.querySelector('#board-height'),'60');input(d.querySelector('#board-radius'),'10');d.querySelector('#apply-board').click();
  assert.equal(P.state.board.shape,'round');assert.equal(P.state.board.cornerRadius,10);assert.match(d.querySelector('#placement-message').textContent,/圓角 R10/);
  const cpu=P.state.components.find(c=>c.type==='CPU');P.update(cpu.id,{icWidth:8,icHeight:8});
  const p={id:P.uuid(),componentId:cpu.id,x:0,y:0,width:8,height:8,rotation:0,side:'top'};assert.match(P.boardRules.valid(p),/外型/);
  assert.equal(P.boardRules.valid({...p,x:3,y:3}),'');assert.ok(Math.abs(G.area(P.state.board)-(4800-(4-Math.PI)*100))<1e-9);
  assert.match(d.querySelector('#pcb-board').getAttribute('d'),/A10 10/);
  // Too-large radius is rejected.
  input(d.querySelector('#board-radius'),'40');d.querySelector('#apply-board').click();assert.match(d.querySelector('#board-message').textContent,/圓角 R/);assert.equal(P.state.board.cornerRadius,10);
  // Circle: one diameter, edge-mount parts snap to the tangent point.
  input(d.querySelector('#board-shape'),'circle','change');assert.equal(d.querySelector('#board-height-field').hidden,true);input(d.querySelector('#board-width'),'70');d.querySelector('#apply-board').click();
  assert.equal(P.state.board.shape,'circle');assert.equal(P.state.board.height,70);assert.match(d.querySelector('#placement-message').textContent,/圓形 Ø70/);
  const sma=P.addComponent('SMA Edge Mount');P.placement.place(sma.id);const sp=P.state.placements.find(q=>q.componentId===sma.id);
  assert.equal(P.edgeMountIssues().length,0);const s=P.placement.size(sp),mid=[[sp.x+s.w/2,sp.y],[sp.x+s.w,sp.y+s.h/2],[sp.x+s.w/2,sp.y+s.h],[sp.x,sp.y+s.h/2]][sp.rotation/90];
  assert.ok(Math.abs(Math.hypot(mid[0]-35,mid[1]-35)-35)<.06,'mouth on circle');assert.ok(G.edgeAngle(P.state.board,{x:sp.x,y:sp.y,w:s.w,h:s.h},sp.rotation/90)<1);
  P.placement.place(cpu.id);const cp=P.state.placements.find(q=>q.componentId===cpu.id);assert.ok(G.rectInside(P.state.board,{x:cp.x,y:cp.y,w:8,h:8}));
  P.pcb3d.render();assert.ok(d.querySelector('#pcb-3d [data-layer="board-face"] path'));
  // Sliding the connector along the circle leaves the mouth off-normal → reported.
  sp.rotation=0;sp.x=8;sp.y=G.boundary(P.state.board,0,sp.x+s.w/2);assert.match(P.edgeMountIssues().join(),/未垂直/);
  // Thermal grid removes cells outside the circle; PRD uses the circle area.
  P.update(cpu.id,{powerW:2});const t=P.thermal.solve();assert.equal(t.solid[0],0);assert.ok(t.peakC>25);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  const bad=JSON.parse(json);bad.board.height=50;assert.equal(P.importProjectText(JSON.stringify(bad)),false);
  const legacy=JSON.parse(json);legacy.board={width:160,height:100,thickness:1.6,unit:'mm'};legacy.placements=[];assert.equal(P.importProjectText(JSON.stringify(legacy)),true);assert.equal(P.state.board.shape,'rect');assert.equal(P.state.board.cornerRadius,0);
  E.clean();
});
test('Cutout: library item, through-board clearance on both faces, hole in 2D/3D, thermal mask and net area',()=>{
  const E=editor(),{P,d,input,field}=E;P.state.placements=[];const G=P.boardGeom;
  input(d.querySelector('#search'),'撈空');const item=[...d.querySelectorAll('.component-item')].find(x=>x.textContent.includes('撈空區'));assert.ok(item);item.click();
  const k=P.component(P.ui.selected);assert.equal(k.category,'Mechanical');assert.equal(k.cutoutShape,'round');assert.equal(k.cutoutClearance,.5);assert.equal(P.powerOptional(k),true);
  assert.equal(d.querySelector('#properties-content [name="heatsinkPreset"]'),null);
  input(field('長 (mm)'),'20','change');input(field('寬 (mm)'),'10','change');assert.equal(k.icWidth,20);
  input(field('形狀'),'circle','change');assert.equal(k.cutoutShape,'circle');assert.equal(k.icWidth,10);assert.equal(k.icHeight,10);
  input(field('直徑 Ø (mm)'),'12','change');assert.equal(k.icHeight,12);assert.equal(P.update(k.id,{icHeight:5}),false);
  d.querySelector('[data-tab="placement"]').click();P.state.placements.push({id:P.uuid(),componentId:k.id,x:40,y:40,width:12,height:12,rotation:0,side:'top'});
  const cpu=P.state.components.find(c=>c.type==='CPU');P.update(cpu.id,{icWidth:6,icHeight:6,powerW:3});
  const q=(x,y,side='top')=>({id:P.uuid(),componentId:cpu.id,x,y,width:6,height:6,rotation:0,side});
  assert.match(P.boardRules.valid(q(43,43)),/撈空區/);assert.match(P.boardRules.valid(q(43,43,'bottom')),/撈空區/);
  assert.match(P.boardRules.valid(q(46,52.2)),/撈空區/,'inside clearance ring');
  // The square corner next to a round cutout is free (exact circle test, not the bounding box).
  assert.equal(P.boardRules.valid(q(34.5,34.5)),'');
  P.placement.render();assert.ok((d.querySelector('#pcb-board').getAttribute('d').match(/M/g)||[]).length===2);assert.ok(d.querySelector(`#pcb-parts [data-component="${k.id}"]`));
  assert.ok(d.querySelector('#pcb-keepouts .pcb-keepout.cutout'));assert.match(d.querySelector('#placement-message').textContent,/扣除 1 個撈空區/);
  P.pcb3d.render();assert.ok(d.querySelector(`#pcb-3d [data-component="${k.id}"]`));assert.equal((d.querySelector('#pcb-3d [data-layer="board-face"] path').getAttribute('d').match(/M/g)||[]).length,2);
  assert.ok(Math.abs(G.netArea()-(160*100-Math.PI*36))<1e-6);
  P.state.placements.push(q(20,47));const t=P.thermal.solve();const cell=Math.floor(46/t.cy)*t.nx+Math.floor(46/t.cx);assert.equal(t.solid[cell],0);assert.equal(t.T[cell],0);
  d.querySelector('[data-tab="checks"]').click();assert.doesNotMatch(d.querySelector('#prd-gaps').textContent,/撈空區.*功耗/);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('New mechanical parts: spring contact, pogo pin, FPC, tact switch and battery connector',()=>{
  const E=editor(),{P,d,input,field}=E;P.state.placements=[];
  for(const [q,label] of [['彈片','彈片'],['pogo','Pogo Pin'],['FPC','FPC 連接器'],['按鈕','按鈕'],['CR2032','電池接頭']]){input(d.querySelector('#search'),q);assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes(label)),q);}
  const sp=P.addComponent('Spring Contact'),pg=P.addComponent('Pogo Pin'),fpc=P.addComponent('FPC Connector'),sw=P.addComponent('Tact Switch'),bat=P.addComponent('Battery Connector');
  for(const c of [sp,pg,fpc,sw,bat])assert.equal(c.category,'Mechanical');
  assert.ok(P.connectorModel(sp,1.6).parts.some(x=>x.name==='Contact dome'));
  assert.equal(P.connectorModel(pg,1.6).parts.filter(x=>x.name==='Plunger').length,2);P.update(pg.id,P.ioVariantDefaults('Pogo Pin','5p254'));assert.equal(P.connectorModel(pg,1.6).parts.filter(x=>x.name==='Plunger').length,5);
  P.update(pg.id,P.ioVariantDefaults('Pogo Pin','t4p254'));assert.equal(P.connectorModel(pg,1.6).parts.filter(x=>x.name==='Target pad').length,4);
  assert.equal(fpc.cableClearance,5);assert.equal(P.cableEntry(fpc),true);assert.ok(P.connectorModel(fpc,1.6).parts.some(x=>x.name==='Actuator (flip-lock)'));
  assert.equal(P.connectorModel(fpc,1.6).parts.filter(x=>x.type==='pad'&&x.u1-x.u0<.2).length,10);
  assert.equal(P.isEdgeMount(sw),false);P.update(sw.id,P.ioVariantDefaults('Tact Switch','side'));assert.equal(P.isEdgeMount(sw),true);assert.equal(P.connectorModel(sw,1.6).origin,'edge');
  assert.equal(bat.connectorVariant,'ph2');assert.ok(P.connectorModel(bat,1.6).parts.some(x=>x.name==='+ polarity'));
  // FPC cable-entry zone blocks the insertion side.
  d.querySelector('[data-tab="placement"]').click();P.state.placements.push({id:P.uuid(),componentId:fpc.id,x:50,y:50,width:fpc.icWidth,height:fpc.icHeight,rotation:0,side:'top'});
  const cpu=P.state.components.find(c=>c.type==='CPU');P.update(cpu.id,{icWidth:4,icHeight:4});
  assert.match(P.boardRules.valid({id:'x',componentId:cpu.id,x:52,y:46.5,width:4,height:4,rotation:0,side:'top'}),/排線/);
  assert.equal(P.boardRules.valid({id:'x',componentId:cpu.id,x:52,y:56,width:4,height:4,rotation:0,side:'top'}),'');
  P.placement.render();assert.ok(d.querySelector('#pcb-keepouts .pcb-keepout.cable'));
  P.select(fpc.id);assert.ok(field('排線／線材插入空間 (mm)'));
  for(const c of [sp,pg,sw,bat])P.placement.place(c.id);assert.equal(P.edgeMountIssues().length,0);
  P.update(bat.id,P.ioVariantDefaults('Battery Connector','cr2032'));assert.equal(P.cableEntry(bat),false);
  P.pcb3d.render();for(const c of [sp,pg,fpc,sw,bat])assert.ok(d.querySelector(`#pcb-3d [data-component="${c.id}"]`),c.type);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('Phone battery connectors: BTB receptacle and blade-type variants',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];
  input(d.querySelector('#search'),'手機電池');assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes('電池接頭')));
  const b=P.addComponent('Battery Connector');P.update(b.id,P.ioVariantDefaults('Battery Connector','btb10'));
  assert.equal(b.icWidth,5.4);assert.equal(P.cableEntry(b),false);let m=P.connectorModel(b,1.6);
  assert.equal(m.parts.filter(x=>x.name==='Contact').length,10);assert.equal(m.parts.filter(x=>x.name==='Power terminal').length,2);
  P.update(b.id,P.ioVariantDefaults('Battery Connector','blade4'));m=P.connectorModel(b,1.6);assert.equal(m.parts.filter(x=>x.name==='Spring blade').length,4);
  d.querySelector('[data-tab="placement"]').click();P.placement.place(b.id);P.pcb3d.render();assert.ok(d.querySelector(`#pcb-3d [data-component="${b.id}"]`));
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('Side-entry buttons: phone side key and right-angle DIP tact switches snap to the board edge',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];
  input(d.querySelector('#search'),'側插');assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes('按鈕')));
  const keys=['side-phone','side-6x6','side-12'].map(k=>{const c=P.addComponent('Tact Switch');P.update(c.id,P.ioVariantDefaults('Tact Switch',k));return c;});
  for(const c of keys){assert.equal(P.isEdgeMount(c),true);const m=P.connectorModel(c,1.6);assert.equal(m.origin,'edge');assert.ok(m.overhang>0);}
  assert.equal(keys[1].keepOutOpposite,true);assert.ok(P.connectorModel(keys[1],1.6).parts.some(x=>x.name==='Actuator face'));
  d.querySelector('[data-tab="placement"]').click();for(const c of keys)P.placement.place(c.id);assert.equal(P.state.placements.length,3);assert.equal(P.edgeMountIssues().length,0);
  P.pcb3d.render();for(const c of keys)assert.ok(d.querySelector(`#pcb-3d [data-component="${c.id}"]`));
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('Acoustic parts: microphone, receiver and speaker in the Audio group',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];
  for(const [q,label] of [['mic','麥克風'],['receiver','聽筒'],['喇叭','喇叭']]){input(d.querySelector('#search'),q);assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes(label)),q);}
  const mic=P.addComponent('Microphone'),rcv=P.addComponent('Receiver'),spk=P.addComponent('Speaker');
  for(const c of [mic,rcv,spk]){assert.equal(c.category,'Audio');assert.equal(P.powerOptional(c),true);assert.equal(P.hasHeatsink(c),false);}
  assert.equal(mic.keepOutOpposite,true);assert.ok(P.connectorModel(mic,1.6).parts.some(x=>/Bottom-port/.test(x.name||'')));
  P.update(mic.id,P.ioVariantDefaults('Microphone','mems-t'));assert.equal(mic.keepOutOpposite,false);assert.ok(P.connectorModel(mic,1.6).parts.some(x=>x.name==='Sound port'));
  P.update(mic.id,P.ioVariantDefaults('Microphone','ecm6'));assert.ok(P.connectorModel(mic,1.6).parts.some(x=>x.name==='ECM capsule'));
  assert.equal(P.connectorModel(rcv,1.6).parts.filter(x=>x.name==='Spring contact').length,2);
  P.update(spk.id,P.ioVariantDefaults('Speaker','r28'));assert.ok(P.connectorModel(spk,1.6).parts.some(x=>x.name==='Dust cap'));
  P.select(rcv.id);assert.match(d.querySelector('#properties-content').textContent,/聲學元件規格/);
  d.querySelector('[data-tab="placement"]').click();for(const c of [mic,rcv,spk])P.placement.place(c.id);assert.equal(P.state.placements.length,3);
  P.pcb3d.render();for(const c of [mic,rcv,spk])assert.ok(d.querySelector(`#pcb-3d [data-component="${c.id}"]`));
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('IPEX cable: length and dB/m loss feed the RF link budget; never placed on the PCB',()=>{
  const E=editor(),{P,d,input,field}=E;
  input(d.querySelector('#search'),'ipex cable');const item=[...d.querySelectorAll('.component-item')].find(x=>x.textContent.includes('IPEX Cable'));assert.ok(item);item.click();
  const cab=P.component(P.ui.selected);assert.equal(cab.category,'RF');assert.equal(cab.cableLengthMm,100);assert.equal(cab.cableLossDbPerM,null);assert.equal(P.cableLoss(cab),null);
  input(field('線長 (mm)'),'150','change');input(field('線材 Loss (dB/m，工作頻率)'),'4','change');assert.ok(Math.abs(P.cableLoss(cab)-.6)<1e-9);
  input(field('兩端接頭 Loss (dB／端，選填)'),'0.1','change');assert.ok(Math.abs(P.cableLoss(cab)-.8)<1e-9);assert.match(d.querySelector('#cable-readout').textContent,/0\.80 dB/);
  P.state.connections=[];
  const end=c=>({componentId:c.id,portId:null,anchor:'right'}),rf=(a,b)=>P.addConnection(end(a),end(b),{interfaceType:'RF',rfMode:'tx'});
  const trx=P.addComponent('RF Transceiver',0,0,{txPower:0}),pa=P.addComponent('PA',0,0,{rfGain:20,p1db:30}),ant=P.addComponent('Antenna');
  rf(trx,pa);rf(pa,cab);rf(cab,ant);
  const tx=P.linkBudget.evaluate().find(r=>r.trxId===trx.id&&r.kind==='tx');assert.equal(tx.valid,true,tx.warnings.join());assert.ok(tx.stages.some(s=>/IPEX Cable（150 mm）/.test(s.name)&&Math.abs(s.gain+.8)<1e-9));
  P.update(cab.id,{cableLossDbPerM:null});assert.equal(P.linkBudget.evaluate().find(r=>r.trxId===trx.id&&r.kind==='tx').valid,false);
  d.querySelector('[data-tab="placement"]').click();d.querySelector('#place-all').click();assert.equal(P.state.placements.some(p=>p.componentId===cab.id),false);
  assert.equal(d.querySelector(`#inventory [data-component-id="${cab.id}"]`),null);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('Camera module: rear modules auto-generate a board cutout that follows the module',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];const G=P.boardGeom;
  input(d.querySelector('#search'),'相機');assert.ok([...d.querySelectorAll('.component-item')].some(x=>x.textContent.includes('相機鏡頭模組')));
  const cam=P.addComponent('Camera Module');assert.equal(cam.connectorVariant,'rear-8');assert.equal(P.cameraThrough(cam),true);assert.equal(cam.cameraCutoutGap,.3);
  d.querySelector('[data-tab="placement"]').click();P.placement.place(cam.id);const cp=P.state.placements.find(p=>p.componentId===cam.id);P.placement.commit(cp,{x:50,y:40});
  assert.equal(G.cutouts().length,1);const z=G.cutouts()[0];assert.ok(z.camera);assert.ok(Math.abs(z.x-49.7)<1e-9&&Math.abs(z.w-9.1)<1e-9);
  const cpu=P.state.components.find(c=>c.type==='CPU');P.update(cpu.id,{icWidth:4,icHeight:4});
  assert.match(P.boardRules.valid({id:'x',componentId:cpu.id,x:59,y:42,width:4,height:4,rotation:0,side:'bottom'}),/撈空區/);
  assert.equal(P.boardRules.valid({id:'x',componentId:cpu.id,x:60,y:42,width:4,height:4,rotation:0,side:'bottom'}),'');
  P.placement.render();assert.equal((d.querySelector('#pcb-board').getAttribute('d').match(/M/g)||[]).length,2);
  // The hole moves with the module.
  P.placement.commit(cp,{x:20,y:20});assert.ok(Math.abs(G.cutouts()[0].x-19.7)<1e-9);
  assert.ok(P.connectorModel(cam,1.6).parts.some(x=>x.name==='Lens glass'));assert.equal(Math.min(...P.connectorModel(cam,1.6).parts.filter(x=>x.type==='box').map(x=>x.z0)),0);
  P.update(cam.id,{powerW:.4});const t=P.thermal.solve();assert.ok(t.peakC>25);
  P.select(cam.id);const cb=d.querySelector('#properties-content [name="cameraCutout"]');assert.equal(cb.checked,true);cb.click();assert.equal(G.cutouts().length,0);
  input(d.querySelector('#properties-content [name="cameraCutout"]')&&d.querySelector('#properties-content [name="connectorVariant"]'),'front-8','change');assert.equal(cam.cameraCutout,false);P.update(cam.id,P.ioVariantDefaults('Camera Module','rear-11'));assert.equal(cam.cameraCutout,true);assert.equal(G.cutouts().length,1);
  P.pcb3d.render();assert.ok(d.querySelector(`#pcb-3d [data-component="${cam.id}"]`));
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  E.clean();
});
test('Two-board stack: receptacle on the main board, plug on the sub board, P1 check, Z interference and persistence',()=>{
  const E=editor(),{P,d,input,field}=E;P.state.placements=[];P.state.subBoard=null;
  d.querySelector('[data-tab="placement"]').click();assert.equal(d.querySelector('#board-target-field').hidden,true);
  d.querySelector('#sub-board-toggle').click();assert.ok(P.state.subBoard);assert.equal(P.placement.board(),'sub');
  input(d.querySelector('#board-width'),'50');input(d.querySelector('#board-height'),'40');input(d.querySelector('#board-thickness'),'1');d.querySelector('#apply-board').click();
  assert.equal(P.state.subBoard.width,50);assert.equal(P.state.board.width,160);
  const rec=P.addComponent('B2B Connector'),plug=P.addComponent('B2B Plug');for(const c of [rec,plug])P.update(c.id,P.ioVariantDefaults(c.type,'05-40-15'));
  assert.equal(rec.name,'B2B 母座');assert.equal(plug.name,'B2B 公座');assert.ok(Math.abs(plug.icThickness-.6)<1e-9);assert.ok(plug.icWidth<rec.icWidth);
  // Receptacle → main board face toward the sub board; plug → sub board face toward the main board, under its receptacle.
  P.placement.place(rec.id);const rp=P.state.placements.find(p=>p.componentId===rec.id);assert.equal(rp.board,undefined);assert.equal(rp.side,'top');
  const off0={x:P.state.subBoard.offsetX,y:P.state.subBoard.offsetY};
  P.placement.place(plug.id);const pp=P.state.placements.find(p=>p.componentId===plug.id);assert.equal(pp.board,'sub');assert.equal(pp.side,'bottom');
  assert.match(P.boardRules.valid({...rp,side:'bottom'}),/母座/);assert.match(P.boardRules.valid({...pp,side:'top'}),/公座/);assert.match(P.boardRules.valid({...pp,board:undefined,side:'top'}),/公座須放在副板/);
  const off1=P.stackOffset();assert.ok(off1.pair);assert.ok(Math.abs(off1.x-off0.x)<1e-6&&Math.abs(off1.y-off0.y)<1e-6,'sub board keeps its place');
  let st=P.stackCheck();assert.equal(st.gap,1.5);assert.equal(st.pairs[0].check.ok,true,st.issues.join());
  // Moving the receptacle moves the sub board; moving the plug on the sub board moves the sub board the other way.
  P.placement.setBoard('main');P.placement.commit(rp,{x:rp.x+5});assert.ok(Math.abs(P.stackOffset().x-off1.x-5)<1e-9);
  P.placement.setBoard('sub');P.placement.commit(pp,{x:pp.x+2});assert.ok(Math.abs(P.stackOffset().x-(off1.x+3))<1e-9);
  // P1 must coincide: change the plug's P1 corner → mismatch; turn the plug 180° with the opposite corner → matches again.
  P.select(plug.id);input(field('P1 位置（俯視 0° 時）'),'br','change');st=P.stackCheck();assert.equal(st.pairs[0].check.p1,false);assert.ok(st.issues.some(x=>/P1 沒有對上/.test(x)));assert.ok(st.mismatchIds.includes(plug.id));
  assert.match(d.querySelector('#b2b-check').textContent,/P1 沒有對上/);
  P.placement.select(plug.id);P.placement.commit(pp,{rotation:180});st=P.stackCheck();assert.equal(st.pairs[0].check.p1,true,st.issues.join());
  // Pin count mismatch is reported.
  P.update(plug.id,P.b2bChanges(plug,{pins:30}));assert.ok(P.stackCheck().issues.some(x=>/Pin 數不同/.test(x)));P.update(plug.id,P.b2bChanges(plug,{pins:40}));
  // The other board's B2B half (with its P1) shows as a ghost.
  P.placement.render();assert.ok([...d.querySelectorAll('.pcb-ghost-p1 text')].some(t=>/B2B 母座 P1/.test(t.textContent)));
  // Sub-board parts and Z interference.
  const la=P.addComponent('SoC',0,0,{name:'LA1234'});P.update(la.id,{icWidth:8,icHeight:8,icThickness:1.0,powerW:3});
  d.querySelector('#placement-side').value='top';P.placement.place(la.id);const lp=P.state.placements.find(p=>p.componentId===la.id);assert.equal(lp.board,'sub');assert.equal(d.querySelector('#inventory [data-component-id="'+la.id+'"] .placement-side-status').textContent,'副板 TOP');
  const cpu=P.state.components.find(c=>c.type==='CPU');P.update(cpu.id,{icWidth:6,icHeight:6,icThickness:2});
  const off=P.stackOffset(),cp={id:P.uuid(),componentId:cpu.id,x:off.x+2,y:off.y+2,width:6,height:6,rotation:0,side:'top'};P.state.placements.push(cp);
  st=P.stackCheck();assert.ok(Math.abs(st.allowance-1.3)<1e-9);assert.equal(st.clashes.length,1);assert.match(st.clashes[0],/頂到副板/);
  P.update(cpu.id,{icThickness:1});P.update(la.id,{icThickness:.5});P.placement.commit(lp,{side:'bottom',x:cp.x-off.x,y:cp.y-off.y});st=P.stackCheck();assert.ok(st.clashes.some(c=>/上下重疊/.test(c)),st.clashes.join());
  assert.ok(Math.abs(st.total-(1.6+1.5+1))<1e-9,String(st.total));
  P.placement.render();assert.match(d.querySelector('#stack-summary').textContent,/板距（B2B 合高）1\.5 mm/);
  P.pcb3d.render();assert.equal(d.querySelectorAll('#pcb-3d [data-layer="board"]').length,2);
  // Switching the stack side flips both halves.
  P.state.placements=P.state.placements.filter(p=>p!==cp&&p.componentId!==la.id);input(d.querySelector('#sub-stack-side'),'bottom','change');assert.equal(P.state.subBoard.stackSide,'bottom');assert.equal(rp.side,'bottom');assert.equal(pp.side,'top');
  d.querySelector('[data-tab="checks"]').click();assert.match(d.querySelector('#prd-system').textContent,/雙板堆疊/);assert.match(d.querySelector('#prd-system').textContent,/P1/);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  const bad=JSON.parse(json);bad.subBoard=null;assert.equal(P.importProjectText(JSON.stringify(bad)),false);
  d.querySelector('[data-tab="placement"]').click();d.querySelector('#sub-board-toggle').click();assert.equal(P.state.subBoard,null);assert.equal(P.state.placements.some(p=>p.componentId===plug.id),false);
  E.clean();
});
test('B2B parameters: pin count drives the length, pin-1 corner marking, mated height field and persistence',()=>{
  const E=editor(),{P,d,input,field}=E;P.state.placements=[];
  const b=P.addComponent('B2B Connector');assert.equal(b.b2bPins,40);assert.equal(b.b2bPin1,'tl');assert.equal(b.icWidth,9.8);
  P.select(b.id);assert.match(d.querySelector('#properties-content').textContent,/B2B 母座 \/ RECEPTACLE/);
  input(field('Pin 數（雙排，偶數）'),'60','change');assert.equal(b.b2bPins,60);assert.equal(b.icWidth,13.8);assert.match(b.packageSpec,/60P/);
  input(field('Pin 數（雙排，偶數）'),'61','change');assert.equal(b.b2bPins,60);
  let m=P.connectorModel(b,1.6);assert.equal(m.parts.filter(x=>x.name==='Contact').length,60);
  const red=()=>P.connectorModel(b,1.6).parts.find(x=>x.type==='pad'&&x.color==='#e5484d'),mark=()=>P.connectorModel(b,1.6).parts.find(x=>x.name==='Pin-1 mark');
  assert.ok(mark().cu<0&&mark().cv<0);assert.ok(red().u0<0&&red().v0<0);
  input(field('P1 位置（俯視 0° 時）'),'br','change');assert.equal(b.b2bPin1,'br');assert.ok(mark().cu>0&&mark().cv>0);assert.ok(red().u1>0&&red().v1>0);
  input(field('合高 (mm)'),'1.2','change');assert.equal(b.b2bMatedHeight,1.2);input(field('合高 (mm)'),'0.2','change');assert.equal(b.b2bMatedHeight,1.2);
  assert.equal(P.update(b.id,{b2bPin1:'xx'}),false);
  // Changing the series keeps the user's P1 corner and takes the series' pins and mated height.
  input(field('B2B 系列'),'05-40-15','change');assert.equal(b.b2bPins,40);assert.equal(b.b2bMatedHeight,1.5);assert.equal(b.b2bPin1,'br');
  const sub=P.connectorModel(b,1,{half:'sub'}).parts.find(x=>x.name==='Pin-1 mark');assert.ok(sub.cu>0&&sub.cv>0);
  const json=JSON.stringify(P.state);assert.equal(P.importProjectText(json),true);assert.equal(JSON.stringify(P.state),json);
  const legacy=JSON.parse(json),lb=legacy.components.find(c=>c.type==='B2B Connector');delete lb.b2bPins;delete lb.b2bPin1;assert.equal(P.importProjectText(JSON.stringify(legacy)),true);
  const nb=P.state.components.find(c=>c.type==='B2B Connector');assert.equal(nb.b2bPins,40);assert.equal(nb.b2bPin1,'tl');
  E.clean();
});
test('Receptacle Properties button adds the matching plug and places it under the receptacle on the sub board',()=>{
  const E=editor(),{P,d,input}=E;P.state.placements=[];P.state.subBoard=null;
  d.querySelector('[data-tab="placement"]').click();d.querySelector('#sub-board-toggle').click();
  const rec=P.addComponent('B2B Connector',0,0,{name:'WJ13 母座'});P.update(rec.id,{...P.ioVariantDefaults('B2B Connector','08-40-60'),b2bPin1:'br'});P.update(rec.id,P.b2bChanges(rec,{pins:60}));
  P.placement.place(rec.id);P.select(rec.id);assert.match(d.querySelector('#b2b-check').textContent,/沒有對插的 B2B 公座/);
  d.querySelector('#add-b2b-plug').click();const plug=P.state.components.find(c=>c.type==='B2B Plug');assert.ok(plug);
  assert.equal(plug.name,'WJ13 公座');assert.equal(plug.b2bMateId,rec.id);assert.equal(plug.b2bPins,60);assert.equal(plug.b2bMatedHeight,6);assert.equal(plug.b2bPin1,'br');
  const pp=P.state.placements.find(p=>p.componentId===plug.id);assert.equal(pp.board,'sub');const st=P.stackCheck();assert.equal(st.gap,6);assert.equal(st.pairs[0].check.ok,true,st.issues.join());
  assert.match(d.querySelector('#b2b-check').textContent,/✓/);
  E.clean();
});
test('B2B pins in 3D: contact tails on both side walls, red pin-1 tail, P1 tags and sub-board X-ray',()=>{
  const E=editor(),{P,d}=E;P.state.placements=[];P.state.subBoard=null;
  const rec=P.addComponent('B2B Connector');P.update(rec.id,{...P.ioVariantDefaults('B2B Connector','05-40-15'),b2bPin1:'br'});
  const parts=P.connectorModel(rec,1.6).parts,tails=parts.filter(x=>/tail/.test(x.name||''));assert.equal(tails.length,40);
  const red=tails.filter(x=>x.name==='Pin 1 tail');assert.equal(red.length,1);assert.equal(red[0].plane,'back');assert.ok(red[0].u0>0);
  d.querySelector('[data-tab="placement"]').click();d.querySelector('#sub-board-toggle').click();assert.equal(d.querySelector('#sub-xray-field').hidden,false);
  P.placement.place(rec.id);P.addB2BPlugFor(rec);P.pcb3d.render();
  const tags=[...d.querySelectorAll('#pcb-3d [data-layer="b2b-p1"] text')].map(t=>t.textContent);assert.ok(tags.includes('B2B 母座 P1')&&tags.includes('B2B 公座 P1'),tags.join());
  d.querySelector('#sub-xray').click();assert.ok(d.querySelector('#pcb-3d [data-xray="1"]'));
  E.clean();
});
test('ODB++ layout: import applies the outline, parts are selectable in 2D / table / 3D, power entry drives thermal and persists',()=>{
  const E=editor(),{P,d,w,input,pointer}=E;P.state.subBoard=null;
  d.querySelector('[data-tab="placement"]').click();
  const outline=[[0,0],[60,0],[60,30],[30,30],[30,40],[0,40]],poly=(x,y,a,b)=>[[x,y],[x+a,y],[x+a,y+b],[x,y+b]];
  const part=(id,side,x,y,a,b,extra={})=>({id,refdes:id,part:'P-'+id,pkg:'PKG',side,x,y,w:a,h:b,cx:x+a/2,cy:y+b/2,rotation:0,bodyW:a,bodyL:b,poly:poly(x,y,a,b),height:null,pins:4,powerW:null,...extra});
  const result={job:'demo',step:'pcb',steps:['pcb'],board:{width:60,height:40,outline,holes:[[[5,5],[8,5],[8,8],[5,8]]],thickness:1.2},layers:[{name:'TOP',type:'SIGNAL'}],copperLayers:['TOP','GND','BOTTOM'],
    parts:[part('U1','top',10,10,8,8),part('R1','top',40,10,1,.5),part('C9','bottom',10,20,1,.5,{height:.5})],warnings:['2 顆元件沒有高度']};
  P.layoutUI.apply(result,'demo.tgz');
  assert.equal(P.state.board.shape,'poly');assert.equal(P.state.board.thickness,1.2);assert.equal(P.boardGeom.inRound(P.boardGeom.region(P.state.board),45,35),false);
  assert.match(d.querySelector('#board-message').textContent,/已匯入 ODB\+\+「demo」/);assert.equal(d.querySelector('#layout-panel').hidden,false);
  assert.equal(d.querySelectorAll('#layout-table tr[data-layout-part]').length,3);
  const g=[...d.querySelectorAll('#pcb-parts [data-layout-part]')];assert.deepEqual(g.map(x=>x.dataset.layoutPart).sort(),['R1','U1']);
  pointer(g.find(x=>x.dataset.layoutPart==='U1'),'pointerdown');assert.equal(P.layoutUI.selected(),'U1');
  const pw=d.querySelector('#layout-power');assert.ok(pw);input(pw,'2.5','change');
  assert.equal(P.state.layout.parts[0].powerW,2.5);assert.match(d.querySelector('#layout-summary').textContent,/已填功耗 1 顆，合計 2.5 W/);
  // table row input and filter
  input(d.querySelector('#layout-filter'),'power','change');assert.equal(d.querySelectorAll('#layout-table tr[data-layout-part]').length,1);
  input(d.querySelector('#layout-filter'),'all','change');input(d.querySelector('#layout-search'),'c9');
  const row=d.querySelector('#layout-table tr[data-layout-part="C9"] .layout-power-input');input(row,'0.3','change');assert.equal(P.state.layout.parts[2].powerW,.3);
  input(row,'-1','change');assert.equal(P.state.layout.parts[2].powerW,.3);
  const t=P.thermal.solve();const u=t.parts.find(p=>p.id==='L:U1');assert.ok(u&&u.layout&&u.power===2.5&&u.tMax>t.parts.find(p=>p.id==='L:R1').tMax);
  assert.ok(Math.abs(t.parts.filter(p=>p.layout).reduce((s,p)=>s+p.power,0)-2.8)<1e-9);
  // 3D picking id selects the layout part
  d.querySelector('#layout-table tr[data-layout-part="C9"] .link-button').click();assert.equal(P.layoutUI.selected(),'C9');assert.equal(d.querySelector('#placement-side').value,'bottom');
  // persistence round-trip
  assert.equal(P.saveProject(),true);P.state.layout=null;P.loadSavedProject();assert.equal(P.state.layout.parts.length,3);assert.equal(P.state.layout.parts[0].powerW,2.5);assert.equal(P.state.board.shape,'poly');
  // remove → rectangle of the same size
  d.querySelector('#layout-remove').click();assert.equal(P.state.layout,null);assert.equal(P.state.board.shape,'rect');assert.equal(P.state.board.width,60);assert.equal(d.querySelector('#layout-panel').hidden,true);
  E.clean();
});
test('3D rotation with an imported layout draws a light scene (no passives, no labels) and restores the full scene on release',()=>{
  const E=editor(),{P,d,pointer}=E;P.state.subBoard=null;d.querySelector('[data-tab="placement"]').click();
  const poly=(x,y,a,b)=>[[x,y],[x+a,y],[x+a,y+b],[x,y+b]],part=(id,x,y,a,b,extra={})=>({id,refdes:id,part:'',pkg:'',side:'top',x,y,w:a,h:b,cx:x+a/2,cy:y+b/2,rotation:0,bodyW:a,bodyL:b,poly:poly(x,y,a,b),height:null,pins:2,powerW:null,...extra});
  const parts=[part('U1',10,10,8,8),part('C1',30,10,1,.5,{powerW:.2})];for(let k=0;k<40;k++)parts.push(part('R'+(k+1),40+(k%10)*1.5,20+Math.floor(k/10)*1.5,1,.5));
  P.layoutUI.apply({job:'j',step:'s',board:{width:80,height:40,outline:[[0,0],[80,0],[80,40],[0,40]],holes:[],thickness:1},layers:[],copperLayers:[],parts,warnings:[]},'j.tgz');
  const svg=d.querySelector('#pcb-3d');svg.setPointerCapture=()=>{};
  const ids=()=>new Set([...svg.querySelectorAll('[data-component^="L:"]')].map(g=>g.dataset.component));
  assert.equal(ids().size,42);assert.ok(svg.querySelectorAll('text').length>=42);
  pointer(svg,'pointerdown',0,0);pointer(svg,'pointermove',30,10);assert.equal(P.pcb3d.interactive(),true);P.pcb3d.render();
  assert.deepEqual([...ids()].sort(),['L:C1','L:U1'],'powered and large parts stay while rotating');assert.equal(svg.querySelectorAll('[data-component] title').length,0);
  pointer(svg,'pointerup',30,10);assert.equal(P.pcb3d.interactive(),false);assert.equal(ids().size,42);
  E.clean();
});
test('ODB++ layout part heat sink: preset / custom values, lowers the part temperature, drawn in 2D and 3D, persists',()=>{
  const E=editor(),{P,d,input}=E;P.state.subBoard=null;d.querySelector('[data-tab="placement"]').click();
  const poly=(x,y,a,b)=>[[x,y],[x+a,y],[x+a,y+b],[x,y+b]],part=(id,x,y,a,b,extra={})=>({id,refdes:id,part:'',pkg:'',side:'top',x,y,w:a,h:b,cx:x+a/2,cy:y+b/2,rotation:0,bodyW:a,bodyL:b,poly:poly(x,y,a,b),height:1.2,pins:2,powerW:null,...extra});
  P.layoutUI.apply({job:'j',step:'s',board:{width:100,height:60,outline:[[0,0],[100,0],[100,60],[0,60]],holes:[],thickness:1.6},layers:[],copperLayers:[],parts:[part('U1',40,20,20,20,{powerW:8})],warnings:[]},'j.tgz');
  const t0=P.thermal.solve().parts.find(p=>p.id==='L:U1').tMax;
  P.layoutUI.select('U1');assert.equal(d.querySelector('#selection-badge').textContent,'LAYOUT PART');const sel=d.querySelector('#properties-content #layout-heatsink');assert.ok(sel,'heat sink in Properties');assert.equal(d.querySelectorAll('#layout-heatsink').length,1);assert.equal(sel.value,'none');
  input(sel,'medium','change');const u=P.state.layout.parts[0];assert.equal(u.heatsinkThetaSa,12);assert.equal(u.heatsinkHeightMm,10);assert.equal(u.heatsinkThetaCs,.5);
  const r=P.thermal.solve(),t1=r.parts.find(p=>p.id==='L:U1');assert.ok(t1.heatsink&&t1.tMax<t0-5,`${t0} → ${t1.tMax}`);assert.ok(r.heatsinkW>1);
  const th=d.querySelector('#layout-heatsinkThetaSa');assert.ok(th);input(th,'4','change');assert.equal(u.heatsinkThetaSa,4);assert.equal(d.querySelector('#layout-heatsink').value,'custom');
  input(d.querySelector('#layout-heatsinkThetaSa'),'0','change');assert.equal(u.heatsinkThetaSa,4,'invalid θsa rejected');
  assert.ok(P.thermal.solve().parts.find(p=>p.id==='L:U1').tMax<t1.tMax);
  assert.ok(d.querySelector('#pcb-parts [data-layout-part="U1"].heatsink .layout-heatsink'));
  assert.match(d.querySelector('#layout-summary').textContent,/散熱片 1 顆/);
  assert.ok(d.querySelectorAll('#pcb-3d [data-component="L:U1"].pcb-lead').length>=4,'heat sink base + fins in 3D');
  assert.equal(P.saveProject(),true);P.loadSavedProject();assert.equal(P.state.layout.parts[0].heatsinkThetaSa,4);
  P.layoutUI.select('U1');input(d.querySelector('#layout-heatsink'),'none','change');
  const comp=P.addComponent('CPU');P.select(comp.id);assert.equal(P.layoutUI.selected(),null);assert.equal(d.querySelector('#selection-badge').textContent,'COMPONENT');
  P.layoutUI.select('U1');assert.equal(P.ui.selection.length,0);assert.equal(d.querySelector('#selection-badge').textContent,'LAYOUT PART');assert.equal('heatsinkThetaSa' in P.state.layout.parts[0],false);
  E.clean();
});
