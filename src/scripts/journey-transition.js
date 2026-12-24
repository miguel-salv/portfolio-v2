// Scroll owns the destination; the displayed artwork has a speed limit.
// This catches fast wheels/trackpads made of small events as well as jumps.
export function createJourneyTransition({duration=500,ready=()=>true}={}){
  let shown=null,lastTime=null,running=false;
  const dominant=layers=>layers.reduce((a,b)=>Math.abs(b.x)<=Math.abs(a.x)?b:a).index;
  return {
    get running(){return running;},
    sample(wanted,now){
      // Time spent resting partway is not travel, or the first frame would hop.
      const elapsed=lastTime===null?0:Math.min(running?64:17,Math.max(0,now-lastTime));
      lastTime=now;
      if(!shown){shown=wanted;return shown;}
      if(!wanted.layers.every(layer=>ready(layer.index))){running=false;return shown;}

      const destination=wanted.index;
      const target=wanted.layers.find(layer=>layer.index===destination);
      const outgoing=shown.layers.filter(layer=>!wanted.layers.some(next=>next.index===layer.index)&&Math.abs(layer.x)<100)
        .sort((a,b)=>Math.abs(a.x)-Math.abs(b.x))[0];
      const left=Math.min(...wanted.layers.map(layer=>layer.x)),right=Math.max(...wanted.layers.map(layer=>layer.x));
      const anchor=wanted.layers.find(layer=>shown.layers.some(old=>old.index===layer.index));
      const origin=anchor?shown.layers.find(old=>old.index===anchor.index).x+target.x-anchor.x:
        (outgoing?.x??0)+(destination>shown.index?100+target.x-left:-100+target.x-right);
      const layers=[...(outgoing?[{
        index:outgoing.index,x:outgoing.x,
        target:outgoing.index<destination?left-100:right+100
      }]:[]),...wanted.layers.map(layer=>({
        index:layer.index,
        x:shown.layers.find(old=>old.index===layer.index)?.x??origin+layer.x-target.x,
        target:layer.x
      }))];
      const distance=Math.max(...layers.map(layer=>Math.abs(layer.target-layer.x)));
      const speed=100/duration;
      const limit=speed*elapsed;
      if(distance<=limit+.001){shown=wanted;running=false;return shown;}
      // Decelerate only near rest. A common step keeps neighboring models
      // one aperture apart, rather than letting their speeds overlap them.
      const step=running?Math.min(limit,elapsed*Math.sqrt(2*speed*distance/120)):limit;
      const fraction=step/distance;
      const painted=layers.map(layer=>({index:layer.index,x:layer.x+(layer.target-layer.x)*fraction}));
      const locals=shown.locals.slice();
      wanted.layers.forEach(layer=>{locals[layer.index]=wanted.locals[layer.index];});
      const to=painted.find(layer=>layer.index===(wanted.boundary?.to??destination));
      const eased=Math.min(1,Math.max(0,1-Math.abs(to.x)/100));
      const boundary=wanted.boundary?{...wanted.boundary,progress:eased,eased}:outgoing?{
        from:outgoing.index,to:destination,progress:eased,eased
      }:null;
      shown={...wanted,index:dominant(painted),locals,layers:painted,boundary};
      running=true;
      return shown;
    },
    // A chapter already sliding in or out beside its neighbor, and nothing else.
    sliding(index){
      return Boolean(shown)&&shown.layers.some(layer=>layer.index===index&&Math.abs(layer.x)<100)&&
        shown.layers.every(layer=>layer.index>=index-1);
    },
    reset(){shown=null;lastTime=null;running=false;}
  };
}

// Admit one neighboring chapter at a time while the artwork catches up.
// Progress may extend outside [0,1] so leaving the stage is paced as well.
// Only forward travel is paced. Going back is the reader looking for
// something they have seen, so it stays native; the artwork's own speed
// limit in createJourneyTransition keeps the reverse slide smooth.
export function createJourneyPacer({count=3,half=.04,ready=()=>true,maxHold=450}={}){
  // An unfinished action may hold forward travel for one short beat, timed
  // from when the reader first reaches the chapter's exit, so a fling still
  // lands on it. The beat is capped: a slow decoder or an unfinished film must
  // never leave the page feeling stuck. A chapter holds once per page load:
  // someone scrolling back and forth has seen it, and must not be stopped again.
  let centered=null,heldAt=null;
  const seen=new Set();
  const landing=index=>index/count+(index===0?.025:.065);
  const released=now=>seen.has(centered)||ready(centered)||(heldAt!==null&&now-heldAt>=maxHold);
  return {
    observe(state,now=0){
      const layer=state.layers.find(layer=>layer.index===state.index);
      if(layer&&Math.abs(layer.x)<.001){
        if(centered!==state.index)heldAt=null;
        centered=state.index;
      }
      if(centered!==null&&released(now))seen.add(centered);
    },
    // The page has been below the stage, so no chapter is news any more.
    pass(){for(let index=0;index<count;index++)seen.add(index);},
    get last(){return centered===count-1;},
    // `current` is where the page is now. The beat starts only once the page
    // itself has reached the exit, not when a fling first asks to pass it.
    limit(progress,now=0,current=progress){
      if(centered===null)return progress;
      if(progress>(centered+1)/count-half){
        let free=released(now);
        const edge=centered===count-1?1:(centered+1)/count-half;
        if(!free&&heldAt===null&&current>=edge-.002){heldAt=now;free=maxHold<=0;}
        if(free)seen.add(centered);
        const end=centered===count-1?(free?Infinity:1):free?landing(centered+1):edge;
        return Math.min(progress,end);
      }
      return progress;
    },
    // Time left in the current beat, so a held scroll can wake when it ends.
    remaining(now){
      return centered===null||seen.has(centered)||heldAt===null?0:Math.max(0,maxHold-(now-heldAt));
    },
    reset(){centered=null;heldAt=null;}
  };
}
