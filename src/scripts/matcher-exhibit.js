let cleanup=()=>{};
let activeRoot=null;
const inspectionPosterDelay=600;
// The display says hi, then goes dark, then the matcher opens. The display slides
// out as it opens, so the words have to be gone first.
const greetingHold=1000,greetingFade=300; // the fade is also in matcher-exhibit.css
function initMatcherExhibit(){
  const root=document.querySelector('[data-matcher-exhibit]');
  // Initial DOMContentLoaded and Astro page-load refer to the same exhibit.
  // Keep its in-flight media instead of aborting and downloading it twice.
  if(root&&root===activeRoot)return;
  cleanup();if(!root)return;
  activeRoot=root;
  const abort=new AbortController(),{signal}=abort;
  const visual=root.querySelector('[data-matcher-visual]');
  const model=root.querySelector('[data-matcher-model]');
  const mount=root.querySelector('[data-matcher-canvas]');
  const render=root.querySelector('[data-matcher-render]');
  const mobileRender=root.querySelector('[data-matcher-mobile-render]');
  const tuning=root.querySelector('[data-matcher-tuning]');
  const callouts=root.querySelector('[data-matcher-callouts]');
  const angles=root.querySelector('[data-matcher-angles]');
  const caption=root.querySelector('[data-matcher-caption]');
  const modes=[...root.querySelectorAll('[data-matcher-mode]')];
  const buttons=[...root.querySelectorAll('[data-matcher-part]')];
  const panels=[...root.querySelectorAll('[data-matcher-panel]')];
  const toggle=root.querySelector('[data-instrument-toggle]');
  const live=root.querySelector('[data-matcher-live]');
  const again=root.querySelector('[data-matcher-replay]');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let viewer=null,loading=false,visible=false,reached=false,opened=false,greeting=0;
  let mode=['machine','inside','tune'].includes(root.dataset.mode)?root.dataset.mode:'machine';
  let part=buttons.find(button=>button.getAttribute('aria-pressed')==='true')?.dataset.matcherPart||'capacitors';
  let motionLoading=false,stillsPrepared=false;
  let inspectionPosterTimer=0,inspectionTimedOut=false;
  let apertureAnimation=null;
  let values={m1:72,m2:108};
  const modeText={machine:'Showing a render of the matcher.',inside:'Pick a part to see what it does.',tune:'A simplified model of the tuning.'};
  const inspectionStills=[];
  const syncCaption=()=>{caption.textContent=motionLoading&&mode==='inside'?'Loading animation…':'';};
  const setLoading=value=>{
    motionLoading=value;
    root.dataset.motionLoading=String(value);
    model.setAttribute('aria-busy',String(value&&mode!=='tune'));
    syncCaption();syncLiveSurface();syncStill();
  };
  function prepareStills(){
    if(stillsPrepared)return;
    stillsPrepared=true;
    const variant=phone.matches&&mobileRender?'portrait':'landscape';
    for(const name of ['capacitors','motors','control']){
      const image=document.createElement('img');
      image.decoding='async';image.src=`/assets/matcher/film/${variant}-${name}.webp`;
      inspectionStills.push(image);
    }
  }
  const modeGroup=root.querySelector('[data-matcher-modes]');
  modeGroup.hidden=false;
  // Phones keep the name and views with the artwork. CSS places the artwork first.
  const phone=matchMedia('(max-width: 760px)');
  const modeParent=modeGroup.parentNode,modeNext=modeGroup.nextSibling;
  const title=root.querySelector('.matcher-title');
  const titleParent=title?.parentNode,titleNext=title?.nextSibling;
  const restoreTitle=()=>{if(titleParent)titleParent.insertBefore(title,titleNext?.parentNode===titleParent?titleNext:null);};
  const placeModes=()=>{
    const aperture=root.querySelector('.matcher-aperture');
    if(phone.matches&&aperture){
      aperture.insertBefore(modeGroup,aperture.firstChild);
      if(title)aperture.insertBefore(title,modeGroup);
    }else{
      if(modeParent)modeParent.insertBefore(modeGroup,modeNext?.parentNode===modeParent?modeNext:null);
      restoreTitle();
    }
  };
  placeModes();
  phone.addEventListener('change',placeModes,{signal});
  function syncLiveSurface(){
    const ready=Boolean(viewer)&&(!viewer.isReady||viewer.isReady());
    // One owner, with a hard switch after the first complete canvas paint.
    // Loading, reversing or changing cameras never brings the poster back.
    model.dataset.surface=ready?'canvas':'poster';
    render.hidden=ready;
  }
  function syncStill(){
    const inside=mode==='inside';
    if(!inside)inspectionTimedOut=false;
    const waiting=inside&&motionLoading&&!reduced.matches&&!render.hidden&&!inspectionTimedOut;
    if(waiting&&!inspectionPosterTimer){
      inspectionPosterTimer=setTimeout(()=>{
        inspectionPosterTimer=0;
        if(render.hidden)return;
        inspectionTimedOut=true;
        syncStill();
        // Once the component still is visible, join its pose when the film is ready.
        update();
      },inspectionPosterDelay);
    }else if(!waiting&&inspectionPosterTimer){
      clearTimeout(inspectionPosterTimer);
      inspectionPosterTimer=0;
    }
    const view=inside&&(!motionLoading||reduced.matches||inspectionTimedOut)?part:'machine';
    render.src=`/assets/matcher/film/landscape-${view}.webp`;
    if(mobileRender)mobileRender.srcset=`/assets/matcher/film/portrait-${view}.webp`;
  }
  function update(options={}){
    viewer?.update({mode,part,...values,progress:opened?1:0},
      {...options,immediate:Boolean(window.__portfolioSectionNavigation||window.__portfolioRestoringScroll||
        (inspectionTimedOut&&!render.hidden))});
    syncLiveSurface();
  }
  const syncViewer=()=>viewer?.pause(!visible||document.hidden||mode==='tune');
  const syncAgain=()=>{if(again)again.hidden=mode!=='machine'||!opened||reduced.matches||!viewer;};
  function finishOpening(){
    clearTimeout(greeting);greeting=0;opened=true;
    if(!reduced.matches)root.dataset.greeted='';
  }
  // It opens once, on its own clock, when the reader gets to it and its film is ready.
  function open(){
    if(!reached||opened||greeting||!viewer||(viewer.isReady&&!viewer.isReady())||(viewer.isSeated&&!viewer.isSeated()))return;
    if(reduced.matches){finishOpening();update();return;}
    greeting=setTimeout(()=>{
      root.dataset.greeted='';
      greeting=setTimeout(()=>{finishOpening();update();},greetingFade);
    },greetingHold);
  }
  // A click closes it, and closing brings the words back and opens it again.
  function replay(){
    if(!opened||mode!=='machine'||reduced.matches||!viewer)return;
    opened=false;again.hidden=true;delete root.dataset.greeted;update();
  }
  function cancelAperture(){
    if(!apertureAnimation)return;
    const {node,animation}=apertureAnimation;
    apertureAnimation=null;animation.cancel();node.style.willChange='';
  }
  function revealAperture(node){
    cancelAperture();
    if(!node?.animate||reduced.matches||phone.matches||document.hidden)return;
    node.style.willChange='clip-path';
    const animation=node.animate([{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)'}],{duration:320,easing:'cubic-bezier(.16,1,.3,1)'});
    apertureAnimation={node,animation};
    Promise.resolve(animation.finished).catch(()=>{}).finally(()=>{
      if(apertureAnimation?.animation===animation){node.style.willChange='';apertureAnimation=null;}
    });
  }
  function anchorPoints(points){
    if(phone.matches){
      // The labels sit above and below the picture. Each line leaves its label as close
      // to its part as it can, and turns between the two so it never crosses a label.
      const {clientWidth:width,clientHeight:height}=model;if(!width||!height)return;
      for(const button of buttons){
        const name=button.dataset.matcherPart,point=points[name];if(!point)continue;
        const left=(button.offsetLeft+10)/width*100,right=(button.offsetLeft+button.offsetWidth-10)/width*100;
        const from=Math.min(right,Math.max(left,point[0])),above=name==='capacitors';
        const middle=above?-26/height*100:100+26/height*100,edge=above?0:100;
        callouts.querySelector(`[data-leader="${name}"]`)?.setAttribute('d',[[from,middle],[from,edge],[point[0],edge],point].map(([x,y],i)=>`${i?'L':'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(''));
      }
      return;
    }
    const labels={capacitors:[7,19],motors:[73,63],control:[7,85]};
    for(const [name,point] of Object.entries(points)){
      const leader=callouts.querySelector(`[data-leader="${name}"]`);const [x,y]=labels[name];
      leader?.setAttribute('d',`M${x} ${y}L${point[0].toFixed(2)} ${y}L${point[0].toFixed(2)} ${point[1].toFixed(2)}`);
    }
  }
  async function loadViewer(explicit=false){
    if(viewer||loading||(!explicit&&(reduced.matches||navigator.connection?.saveData)))return;
    loading=true;setLoading(true);
    try{
      const {createMatcherModel}=await import('./matcher-film.js');
      if(signal.aborted)return;
      const next=await createMatcherModel(mount,{signal,onAnchors:anchorPoints,onLoading:setLoading,onError:()=>{
        setLoading(false);
        root.dataset.renderer='fallback';delete root.dataset.greeted;if(again)again.hidden=true;syncLiveSurface();
        live.textContent='The rendered inspection view is available. Tuner controls still work.';
      },onPose:pose=>{
        if(pose.ready)root.dataset.renderer=pose.still?'poster':'film';
        model.dataset.assemblyProgress=pose.assembly.toFixed(4);
        if(pose.assemblyComplete)syncAgain();
        syncLiveSurface();requestAnimationFrame(open);
      }});
      if(signal.aborted){next?.dispose();return;}
      viewer=next;update(mode==='inside'?{duration:420}:{});syncViewer();open();
    }catch(error){
      if(!signal.aborted){setLoading(false);root.dataset.renderer='fallback';live.textContent='The rendered inspection view is available. Tuner controls still work.';}
    }finally{loading=false;}
  }
  function selectPart(next){
    if(!['capacitors','motors','control'].includes(next)||next===part)return;
    part=next;
    buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.matcherPart===part)));
    root.querySelectorAll('[data-matcher-detail]').forEach(detail=>detail.hidden=detail.dataset.matcherDetail!==part);
    syncStill();
    update({duration:mode==='inside'?300:0});
    if(mode==='inside')live.textContent=root.querySelector(`[data-matcher-detail="${part}"] h4`)?.textContent||'';
  }
  function showMode(next,{announce=true,duration=420}={}){
    if(!modeText[next])return;
    if(next===mode)return;
    const previous=mode,modesTop=modeGroup.getBoundingClientRect().top;
    cancelAperture();
    if(mode==='tune'&&next!=='tune'&&toggle?.getAttribute('aria-expanded')==='true')toggle.click();
    mode=next;root.dataset.mode=mode;
    if(mode==='inside'&&!opened)finishOpening();
    syncAgain();
    visual.hidden=mode==='tune';
    tuning.hidden=mode!=='tune';
    modes.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.matcherMode===mode)));
    panels.forEach(panel=>panel.hidden=panel.dataset.matcherPanel!==mode);
    model.hidden=false;callouts.hidden=mode!=='inside';angles.hidden=mode!=='tune';
    model.setAttribute('aria-busy',String(motionLoading&&mode!=='tune'));
    syncCaption();
    if(mode==='tune'&&toggle?.getAttribute('aria-expanded')!=='true')toggle.click();
    syncViewer();update({duration});
    // On a phone the model sits above the views, and Tune puts it away. Keep the pressed button where it was.
    if(phone.matches){const shift=modeGroup.getBoundingClientRect().top-modesTop;if(shift)window.scrollBy({top:shift,behavior:'instant'});}
    if(mode==='tune'||previous==='tune')revealAperture(mode==='tune'?tuning:model);
    if(mode==='inside'){prepareStills();loadViewer(true);}
    syncStill();
    if(announce)live.textContent=modeText[mode];
  }
  modes.forEach(button=>button.addEventListener('click',()=>showMode(button.dataset.matcherMode),{signal}));
  buttons.forEach(button=>button.addEventListener('click',()=>selectPart(button.dataset.matcherPart),{signal}));
  again?.addEventListener('click',replay,{signal});
  document.addEventListener('portfolio:matcher-state',event=>{
    values={m1:event.detail.m1,m2:event.detail.m2};
    root.querySelector('[data-matcher-c1]').textContent=`${Math.round(values.m1)}°`;
    root.querySelector('[data-matcher-c2]').textContent=`${Math.round(values.m2)}°`;update();
  },{signal});
  document.addEventListener('portfolio:section-navigation-settle',event=>{
    cancelAperture();update();syncViewer();
    event.detail?.ready?.(()=>!visible||mode==='tune'||root.dataset.renderer==='fallback'||root.dataset.renderer==='poster'||Boolean(viewer?.isSettled()));
  },{signal});
  // Preserve old tuner anchors from the command palette and saved links.
  const openTunerHash=()=>{if(location.hash==='#instrument-bench'){
    if(mode!=='tune')showMode('tune');
    else if(toggle?.getAttribute('aria-expanded')==='false')toggle.click();
    root.scrollIntoView();
  }};
  window.addEventListener('hashchange',openTunerHash,{signal});
  document.addEventListener('click',event=>{
    const a=event.target instanceof Element?event.target.closest('a[href]'):null;
    if(a&&new URL(a.href).hash==='#instrument-bench'&&new URL(a.href).pathname===location.pathname)openTunerHash();
  },{signal});
  const observer=new IntersectionObserver(entries=>{
    visible=entries.some(entry=>entry.isIntersecting);
    syncViewer();
    if(visible&&mode!=='tune')loadViewer();
  },{rootMargin:'120px 0px'});observer.observe(root.querySelector('.matcher-aperture'));
  const middle=new IntersectionObserver(entries=>{
    if(!entries.at(-1).isIntersecting)return;
    middle.disconnect();reached=true;open();
  },{rootMargin:'0px 0px -40% 0px',threshold:.5});middle.observe(model); // its middle is well up the window
  syncLiveSurface();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAperture();syncViewer();},{signal});
  reduced.addEventListener('change',()=>{cancelAperture();if(reduced.matches)delete root.dataset.greeted;update({scrub:true});syncViewer();syncStill();syncAgain();},{signal});
  window.addEventListener('resize',()=>{cancelAperture();syncLiveSurface();syncViewer();},{signal,passive:true});
  if(location.hash==='#instrument-bench')requestAnimationFrame(openTunerHash);
  document.addEventListener('astro:after-swap',()=>{
    if(!root.isConnected)cleanup();
  },{signal});
  cleanup=()=>{
    cleanup=()=>{};
    activeRoot=null;
    if(modeParent)modeParent.insertBefore(modeGroup,modeNext?.parentNode===modeParent?modeNext:null);
    restoreTitle();
    clearTimeout(inspectionPosterTimer);clearTimeout(greeting);
    abort.abort();cancelAperture();observer.disconnect();middle.disconnect();viewer?.dispose();
  };
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initMatcherExhibit,{once:true});else initMatcherExhibit();
document.addEventListener('astro:page-load',initMatcherExhibit);
