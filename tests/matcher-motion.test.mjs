import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {stepMechanism,matcherAssemblyPose} from '../src/scripts/mechanism-motion.js';

const exhibitCode = readFileSync(new URL('../src/scripts/matcher-exhibit.js', import.meta.url), 'utf8');
const modelCode = readFileSync(new URL('../src/scripts/matcher-model.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
class Node extends EventTarget {
  dataset = {}; hidden = false; attrs = {}; textContent = ''; animations = [];
  style = { willChange: '', setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } };
  tokens = new Set();
  classList = { toggle: (name, value) => { if (value) this.tokens.add(name); else this.tokens.delete(name); }, remove: (...names) => names.forEach(name => this.tokens.delete(name)), contains: name => this.tokens.has(name) };
  children = [];
  get firstChild() { return this.children[0] ?? null; }
  get nextSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] ?? null; }
  insertBefore(node, next) {
    if (node.parentNode) node.parentNode.children = node.parentNode.children.filter(child => child !== node);
    const index = next ? this.children.indexOf(next) : -1;
    if (index < 0) this.children.push(node); else this.children.splice(index, 0, node);
    node.parentNode = this;
  }
  getBoundingClientRect() { return {top:100,bottom:400,height:300,width:390}; }
  setAttribute(key, value) { this.attrs[key] = value; }
  getAttribute(key) { return this.attrs[key] ?? null; }
  click() { this.dispatchEvent(new Event('click')); }
  animate(frames, options) {
    const animation = { frames, options, cancelled: false, finished: new Promise(() => {}), cancel() { this.cancelled = true; } };
    this.animations.push(animation); return animation;
  }
}
function setupExhibit({ reduce = false, unavailable = false, flow = false, observe = true, delayed = false, saveData = false } = {}) {
  const root = new Node(), window = new EventTarget(), document = new EventTarget();
  window.innerHeight = 844;
  document.readyState = 'complete'; document.hidden = false; document.querySelector = selector => selector === '[data-matcher-exhibit]' ? root : null;
  const preparedStills=[];
  document.createElement=()=>{const image=new Node();preparedStills.push(image);return image;};
  const query = new EventTarget(); query.matches = reduce;
  const phone = new EventTarget(); phone.matches = flow;
  const modes = ['machine','inside','tune'].map(id => { const n = new Node(); n.dataset.matcherMode = id; return n; });
  const parts = ['capacitors','motors','control'].map(id => { const n = new Node(); n.dataset.matcherPart = id; return n; });
  const panels = modes.map(mode => { const n = new Node(); n.dataset.matcherPanel = mode.dataset.matcherMode; return n; });
  const details = parts.map(part => { const n = new Node(); n.dataset.matcherDetail = part.dataset.matcherPart; return n; });
  const names = ['visual','model','canvas','render','tuning','callouts','angles','caption','modes','live','c1','c2','inspection','title','replay'];
  const nodes = Object.fromEntries(names.map(name => [name,new Node()]));
  nodes.inspection.insertBefore(nodes.title,null);
  nodes.inspection.insertBefore(nodes.modes,null);
  const toggle = new Node(); toggle.setAttribute('aria-expanded','false');
  toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded') !== 'true')));
  root.querySelector = selector => {
    if (selector === '[data-instrument-toggle]') return toggle;
    if (selector === '.matcher-aperture') return nodes.visual;
    if (selector === '.matcher-inspection') return nodes.inspection;
    if (selector === '.matcher-title') return nodes.title;
    const part = selector.match(/data-matcher-detail="([^"]+)"/);
    if (part) return { textContent: part[1] };
    const name = selector.match(/^\[data-matcher-([^\]]+)\]$/)?.[1];
    return nodes[name] ?? null;
  };
  root.querySelectorAll = selector => ({ '[data-matcher-mode]': modes, '[data-matcher-part]': parts, '[data-matcher-panel]': panels, '[data-matcher-detail]': details })[selector] ?? [];
  const updates = [], pauses = [], returns = [], timers=new Map(); let disposed = 0, observer, reader, nextTimer=0;
  const viewer = { update(state, options) { updates.push({ ...state, ...options }); }, returnToMachine(value) { returns.push(value); }, pause(value) { pauses.push(value); }, dispose() { disposed++; } };
  let loads=0,release,onPose;
  const pending=delayed?new Promise(resolve=>{release=()=>resolve(viewer);}):null;
  const module = { createMatcherModel: async (mount,{onLoading,onPose:report}) => { loads++;onPose=report;if (unavailable) throw new Error('Unavailable');const next=await(pending||viewer);onLoading?.(false);return next; } };
  const code = exhibitCode.replace("await import('./matcher-film.js')", 'await getModelModule()');
  runInNewContext(code, { document, window, matchMedia: media => media.includes('reduce') ? query : phone, setTimeout:(callback,delay)=>{const id=++nextTimer;timers.set(id,{callback,delay});return id;},clearTimeout:id=>timers.delete(id),navigator: {connection:{saveData}}, location: { hash: '' }, AbortController, CustomEvent, Element: Node, URL, requestAnimationFrame: fn => fn(), getModelModule: async () => module, IntersectionObserver: class { constructor(cb, options) { if (options.threshold) reader = cb; else observer = cb; } observe() {} disconnect() {} } });
  if(observe)observer([{isIntersecting:true}]);
  root.isConnected=true;
  return { root, modes, parts, panels, nodes, toggle, updates, pauses, returns, query, phone, window, document, viewer, timers, preparedStills,loads:()=>loads,release, pose: pose=>onPose({ready:true,...pose}), reach: () => reader([{isIntersecting:true}]), observe: onscreen=>observer([{isIntersecting:onscreen}]), tick:()=>{const pending=[...timers.entries()];timers.clear();pending.forEach(([,timer])=>timer.callback());}, disposed: () => disposed, dispose: () => {
    root.isConnected=false;
    document.dispatchEvent(new Event('astro:after-swap'));
    root.isConnected=true;
  } };
}

test('initial Astro page-load keeps the same viewer and its pending download',async()=>{
  const h=setupExhibit({flow:true,delayed:true});await settle();
  h.document.dispatchEvent(new Event('astro:page-load'));await settle();
  assert.equal(h.loads(),1);assert.equal(h.disposed(),0);
  assert.equal(h.preparedStills.length,0,'opening motion does not fetch unused inspection images');
  h.modes[1].click();h.parts[2].click();
  assert.equal(h.preparedStills.length,3,'explicit inspection prepares the component views');
  assert.match(h.nodes.caption.textContent,/Loading animation/);
  assert.equal(h.nodes.model.getAttribute('aria-busy'),'true');
  assert.match(h.nodes.render.src,/machine.webp$/,'keep the opening poster while the film starts');
  h.release();await settle();
  assert.equal(h.updates.at(-1).part,'control');
  assert.equal(h.updates.at(-1).duration,420);
  assert.equal(h.nodes.model.getAttribute('aria-busy'),'false');
  assert.doesNotMatch(h.nodes.caption.textContent,/Loading animation/);
  assert.equal(h.timers.size,0,'the film takes over before the inspection poster deadline');
  h.dispose();h.document.dispatchEvent(new Event('astro:page-load'));h.observe(true);await settle();
  assert.equal(h.loads(),2,'a real navigation cleanup allows a fresh viewer');h.dispose();
});

test('slow inspection shows the latest component and joins its pose when the film is ready',async()=>{
  const h=setupExhibit({delayed:true});await settle();
  h.modes[1].click();
  assert.match(h.nodes.render.src,/machine\.webp$/);
  h.parts[1].click();
  assert.equal(h.timers.size,1,'changing components keeps the original deadline');
  h.tick();
  assert.match(h.nodes.render.src,/motors\.webp$/);
  h.parts[2].click();
  assert.match(h.nodes.render.src,/control\.webp$/);
  h.release();await settle();
  assert.equal(h.updates.at(-1).part,'control');
  assert.equal(h.updates.at(-1).immediate,true);
  h.parts[0].click();
  assert.equal(h.updates.at(-1).immediate,false,'later changes animate on the live film');
  h.dispose();
});

test('the matcher opens once when the reader reaches it, whatever the page does next',async()=>{
  for(const flow of [false,true]){
    const h=setupExhibit({flow});await settle();
    assert.ok(h.updates.every(update=>update.progress===0),'closed until the reader arrives');
    h.reach();
    assert.equal(h.updates.at(-1).progress,0,'it says hi first');assert.equal('greeted' in h.root.dataset,false);
    h.tick();assert.equal('greeted' in h.root.dataset,true,'the words fade');assert.equal(h.updates.at(-1).progress,0,'and are gone before it opens');
    h.tick();assert.equal(h.updates.at(-1).progress,1);
    const count=h.updates.length;
    h.window.dispatchEvent(new Event('scroll'));
    h.observe(false);h.observe(true);
    assert.equal(h.updates.length,count,'scrolling neither moves nor closes it');
    h.dispose();
  }
});

test('a reader who arrives before the film is ready still sees it open',async()=>{
  const h=setupExhibit({delayed:true});await settle();
  h.reach();assert.equal(h.updates.length,0);
  h.release();await settle();h.tick();h.tick();
  assert.equal(h.updates.at(-1).progress,1);h.dispose();
});

test('a click closes an open matcher, which says hi and opens again',async()=>{
  const h=setupExhibit();await settle();h.reach();h.tick();h.tick();
  h.nodes.replay.click();
  assert.equal(h.updates.at(-1).progress,0);assert.equal('greeted' in h.root.dataset,false);assert.equal(h.nodes.replay.hidden,true);
  h.pose({assembly:0});h.tick();h.tick();
  assert.equal(h.updates.at(-1).progress,1);
  h.pose({assembly:1,assemblyComplete:true});assert.equal(h.nodes.replay.hidden,false);
  h.modes[1].click();assert.equal(h.nodes.replay.hidden,true,'only the closed-up view replays');
  h.dispose();
});

test('choosing Inside during the greeting opens it straight away, and leaving stops the clock',async()=>{
  const h=setupExhibit();await settle();h.reach();h.modes[1].click();
  assert.equal(h.updates.at(-1).progress,1);h.dispose();
  const left=setupExhibit();await settle();left.reach();assert.equal(left.timers.size,1);left.dispose();assert.equal(left.timers.size,0);
});

test('the matcher rests while offscreen, hidden or tuning',async()=>{
  const h=setupExhibit();await settle();
  assert.equal(h.pauses.at(-1),false);
  h.observe(false);assert.equal(h.pauses.at(-1),true);
  h.observe(true);assert.equal(h.pauses.at(-1),false);
  h.document.hidden=true;h.document.dispatchEvent(new Event('visibilitychange'));assert.equal(h.pauses.at(-1),true);
  h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'));assert.equal(h.pauses.at(-1),false);
  h.modes[2].click();assert.equal(h.pauses.at(-1),true);
  h.dispose();
});

test('leaving inspection cancels its pending poster',async()=>{
  const h=setupExhibit({delayed:true});await settle();
  h.modes[1].click();
  assert.equal(h.timers.size,1);
  h.modes[0].click();
  assert.equal(h.timers.size,0);
  assert.match(h.nodes.render.src,/machine\.webp$/);
  h.modes[1].click();
  assert.equal(h.timers.size,1);
  h.dispose();
  assert.equal(h.timers.size,0,'navigation removes the pending poster deadline');
  h.release();await settle();
});

test('first-load preparation respects reduced motion and Save-Data until explicit inspection',async()=>{
  for(const option of [{reduce:true},{saveData:true}]){
    const h=setupExhibit({flow:true,observe:false,...option});await settle();assert.equal(h.loads(),0);
    h.modes[1].click();await settle();assert.equal(h.loads(),1);h.dispose();
  }
});

test('the single poster remains visible when the film is unavailable or motion is reduced', async () => {
  for (const option of [{ unavailable: true }, { reduce: true }]) {
    const h = setupExhibit({ flow: true, ...option }); await settle();
    h.reach();
    assert.equal(h.nodes.model.dataset.surface, 'poster');
    assert.equal(h.nodes.render.hidden, false);
    h.dispose();
  }
});

test('matcher modes interrupt the aperture and select the latest mode immediately', async () => {
  const h = setupExhibit(); await settle();
  h.modes[1].click(); h.parts[1].click(); h.parts[2].click();
  assert.equal(h.updates.at(-1).part,'control');
  assert.equal(h.updates.at(-1).duration,300);
  h.modes[2].click();
  const tuneReveal = h.nodes.tuning.animations.at(-1);
  assert.equal(tuneReveal.options.duration,320);
  assert.equal(h.nodes.visual.hidden,true);
  assert.equal(h.pauses.at(-1),true);
  h.modes[0].click();
  assert.equal(tuneReveal.cancelled,true);
  assert.equal(h.root.dataset.mode,'machine');
  assert.equal(h.nodes.tuning.hidden,true);
  assert.equal(h.toggle.getAttribute('aria-expanded'),'false');
  assert.equal(h.panels[0].hidden,false);
  assert.ok(h.panels.slice(1).every(panel=>panel.hidden));
  assert.equal(h.updates.at(-1).duration,420);
  assert.equal(h.pauses.at(-1),false);
  h.dispose(); assert.equal(h.disposed(),1);
});

test('preference and resize cancel motion; cleanup prevents later input', async () => {
  const h = setupExhibit(); await settle();
  h.modes[2].click(); const first = h.nodes.tuning.animations.at(-1);
  h.window.dispatchEvent(new Event('resize'));
  assert.equal(first.cancelled,true); assert.notEqual(h.updates.at(-1).scrub,true);
  h.modes[0].click(); h.modes[2].click(); const second = h.nodes.tuning.animations.at(-1);
  h.query.matches=true; h.query.dispatchEvent(new Event('change'));
  assert.equal(second.cancelled,true); assert.equal(h.updates.at(-1).scrub,true);
  h.modes[0].click(); assert.equal(h.nodes.model.animations.length,1);
  h.dispose(); const count=h.updates.length; h.modes[1].click();
  assert.equal(h.updates.length,count); assert.equal(h.disposed(),1);
});
test('unavailable CAD retains an operable raster exhibit and tuner', async () => {
  const h = setupExhibit({unavailable:true}); await settle();
  assert.equal(h.root.dataset.renderer,'fallback');
  h.modes[1].click(); await settle();
  assert.equal(h.nodes.model.hidden,false); assert.ok(h.nodes.render.src.includes('landscape-capacitors.webp'));
  h.modes[2].click(); assert.equal(h.nodes.tuning.hidden,false);
  h.dispose();
});

// Run the camera controller against vector math and a manual frame clock.
// This verifies actual interruption and time behavior without requiring WebGL.
class Vector {
  constructor(x=0,y=0,z=0) { this.set(x,y,z); }
  set(x,y,z) { Object.assign(this,{x,y,z}); return this; }
  copy(v) { return this.set(v.x,v.y,v.z); }
  clone() { return new Vector(this.x,this.y,this.z); }
  lerpVectors(a,b,t) { return this.set(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t); }
}
function pose() {
  let clock=0,nextId=0; const frames=new Map();
  const camera={position:new Vector(7,-10,7)}, cameraTarget=new Vector(7,-10,7);
  const rotors=[{rotation:{y:0}},{rotation:{y:0}}], rotorTargets=[0,0];
  const scope={camera,cameraTarget,rotors,rotorTargets,state:{mode:'machine',part:'capacitors',m1:72,m2:108,progress:0},tween:null,returnPose:null,projectionMix:0,projectionTarget:0,machinePosition:[7,-10,7],heroLinked:false,raf:0,disposed:false,paused:false,pausedAt:0,assemblyMix:0,assemblyTarget:0,assemblyTween:null,scrollingPose:false,lastFrame:null,stepMechanism,matcherAssemblyPose,motion:{matches:false},parts:[],performance:{now:()=>clock},THREE:{MathUtils:{degToRad:n=>n*Math.PI/180}},draw(){},requestAnimationFrame:cb=>{const id=++nextId;frames.set(id,cb);return id;},cancelAnimationFrame:id=>frames.delete(id)};
  const code=modelCode.slice(modelCode.indexOf('  function frame(now)'),modelCode.indexOf('  const resize=()=>'));
  runInNewContext(code,scope);
  return {scope,update:(state,options)=>scope.update(state,options),at(now){clock=now;const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(now));},pending:()=>frames.size,position:()=>({...camera.position})};
}
test('camera pose depends on elapsed time, across different frame cadences',()=>{
  const a=pose(),b=pose(); a.update({mode:'inside'},{duration:420});b.update({mode:'inside'},{duration:420});
  [16,32,64,128,210].forEach(t=>a.at(t));b.at(210);
  assert.deepEqual(a.position(),b.position());
  a.at(420); assert.deepEqual(a.position(),{x:3,y:-5,z:11});assert.equal(a.pending(),0);
});
test('tuning notifications preserve unfinished assembly and camera transitions',()=>{
  const h=pose();h.update({mode:'inside'},{duration:420});h.at(100);
  const displayed=h.scope.assemblyMix,position=h.position();
  h.update({m1:80,m2:104});h.at(100);
  assert.equal(h.scope.assemblyMix,displayed);assert.deepEqual(h.position(),position);
  h.at(420);assert.equal(h.scope.assemblyMix,1);assert.equal(h.pending(),0);
});
test('reduced-motion inspection opens immediately and Machine keeps its documentary rest pose',()=>{
  const h=pose();h.scope.motion.matches=true;h.update({mode:'inside'},{duration:420});
  assert.equal(h.scope.assemblyMix,1);assert.equal(h.pending(),0);
  h.update({mode:'machine',progress:1},{scroll:true});
  assert.equal(h.scope.assemblyMix,0);assert.equal(h.pending(),0);
});
test('camera interruption begins at the displayed pose; direct scroll cancels its clock',()=>{
  const h=pose();h.update({mode:'inside'},{duration:420});h.at(100);
  const displayed=h.position();h.update({part:'motors'},{duration:300});h.at(100);
  assert.deepEqual(h.position(),displayed);
  h.at(400);assert.deepEqual(h.position(),{x:7,y:-11,z:4});
  h.update({part:'control'},{duration:300});assert.equal(h.pending(),1);
  h.update({mode:'machine',progress:.5},{scrub:true});
  assert.deepEqual(h.position(),{x:7,y:-10,z:7});assert.equal(h.pending(),0);
});
test('parked matcher motion resumes its displayed pose and honors new input while paused',()=>{
  const h=pose();h.update({mode:'machine',progress:.5},{duration:1000});h.at(200);
  const rotation=h.scope.rotors[0].rotation.y;
  h.scope.pause(true);assert.equal(h.pending(),0);
  h.at(10000);h.scope.pause(false);h.at(10000);
  assert.equal(h.scope.rotors[0].rotation.y,rotation);
  h.at(10800);assert.equal(h.scope.tween,null);
  h.scope.pause(true);h.at(20000);
  const position=h.position();h.update({mode:'inside',part:'motors'},{duration:300});
  h.at(25000);h.scope.pause(false);h.at(25000);
  assert.deepEqual(h.position(),position);
  h.at(25300);assert.deepEqual(h.position(),{x:7,y:-11,z:4});assert.equal(h.pending(),0);
});

test('reselecting the current matcher mode preserves its active reveal',async()=>{
  const h=setupExhibit();await settle();h.modes[2].click();
  const animation=h.nodes.tuning.animations.at(-1),count=h.updates.length;
  h.modes[2].click();
  assert.equal(animation.cancelled,false);assert.equal(h.nodes.tuning.animations.length,1);assert.equal(h.updates.length,count);
  h.dispose();assert.equal(animation.cancelled,true);
});

test('phone title precedes the mode controls and both restore their order on resize or teardown', async () => {
  const h=setupExhibit({flow:true}); await settle();
  assert.equal(h.nodes.modes.parentNode,h.nodes.visual);
  assert.equal(h.nodes.title.parentNode,h.nodes.visual);
  assert.deepEqual(h.nodes.visual.children.slice(0,2),[h.nodes.title,h.nodes.modes]);
  h.modes[2].click(); assert.equal(h.nodes.tuning.animations.length,0);
  h.phone.matches=false; h.phone.dispatchEvent(new Event('change'));
  assert.equal(h.nodes.modes.parentNode,h.nodes.inspection);
  assert.deepEqual(h.nodes.inspection.children.slice(0,2),[h.nodes.title,h.nodes.modes]);
  h.phone.matches=true; h.phone.dispatchEvent(new Event('change'));
  h.dispose(); assert.equal(h.nodes.modes.parentNode,h.nodes.inspection);
  assert.deepEqual(h.nodes.inspection.children.slice(0,2),[h.nodes.title,h.nodes.modes]);
});

test('matcher assembly reaches an open hold and reassembles with a planted camera', () => {
  const h=pose(),position=h.position();
  h.update({mode:'machine',progress:1},{scrub:true});
  assert.deepEqual(h.position(),position);assert.equal(h.scope.assemblyMix,1);
  assert.ok(h.scope.rotors[0].rotation.y>0);assert.ok(h.scope.rotors[1].rotation.y<0);
  h.update({mode:'machine',progress:0},{scrub:true});assert.deepEqual(h.position(),position);
  assert.equal(h.scope.assemblyMix,0);assert.equal(h.scope.rotors[0].rotation.y,0);
});

test('large scroll jumps and reversals cap assembly speed and stop requesting frames at rest',()=>{
  const h=pose();h.update({mode:'machine',progress:1},{scroll:true});h.at(0);h.at(1000);
  assert.ok(h.scope.assemblyMix<.1);const displayed=h.scope.assemblyMix;
  h.update({progress:0},{scroll:true});assert.equal(h.scope.assemblyMix,displayed);h.at(1016);
  assert.ok(h.scope.assemblyMix<displayed);for(let i=0;i<120;i++)h.at(1032+i*16);
  assert.equal(h.scope.assemblyMix,0);assert.equal(h.pending(),0);
});

test('cancelled navigation preserves the selected matcher inspection mode and component', async () => {
  const h = setupExhibit({ flow: true }); await settle(); h.modes[1].click(); h.parts[2].click();
  h.dispose(); h.document.dispatchEvent(new Event('astro:page-load')); await settle();
  assert.equal(h.root.dataset.mode, 'inside'); assert.equal(h.updates.at(-1).mode, 'inside');
  assert.equal(h.updates.at(-1).part, 'control');
  h.modes[0].click(); assert.equal(h.root.dataset.mode, 'machine'); h.dispose();
});
