import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createJourneyPacer} from '../src/scripts/journey-transition.js';
const view=(index,x=0)=>({index,layers:[{index,x}]});
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} should equal ${expected}`);

test('a fling admits every model without an extra pause once each is ready',()=>{
  const pacer=createJourneyPacer();pacer.observe(view(0),0);
  const requested=1.7;
  close(pacer.limit(requested,500),1/3+.065);
  pacer.observe(view(1,20),800);
  close(pacer.limit(requested,850),1/3+.065,'a partly visible neighbor is not a completed visit');
  pacer.observe(view(1),900);
  close(pacer.limit(requested,900),2/3+.065);
  close(pacer.limit(requested,1100),2/3+.065);
  pacer.observe(view(2),1700);
  assert.equal(pacer.limit(requested,1700),requested);
  assert.equal(pacer.limit(requested,1900),requested);
});

test('fast reverse scrolling is never held, even past unfinished chapters',()=>{
  const pacer=createJourneyPacer({ready:()=>false});pacer.observe(view(2),0);
  assert.equal(pacer.limit(-.8,500),-.8,'a big upward jump reaches the hero directly');
  pacer.observe(view(1),1000);
  assert.equal(pacer.limit(.1,1000),.1);
  assert.equal(pacer.remaining(1000),0,'going back starts no beat');
});

test('direction reversals and ready chapters respond immediately while in-chapter scrolling stays native',()=>{
  const pacer=createJourneyPacer();pacer.observe(view(0),0);
  assert.equal(pacer.limit(.15,50),.15);
  pacer.limit(.9,500);pacer.observe(view(1),800);
  close(pacer.limit(.9,800),2/3+.065);
  close(pacer.limit(.1,832),.1);
  assert.equal(pacer.limit(.5,900),.5);
});

test('reset releases pacing for resize, hidden pages and navigation',()=>{
  const pacer=createJourneyPacer();pacer.observe(view(0),0);
  assert.ok(pacer.limit(1.5,500)<1.5);
  pacer.reset();assert.equal(pacer.limit(1.5,516),1.5);
});

test('without a beat cap, forward travel waits at each action endpoint until the displayed film is complete',()=>{
  let complete=false;
  const pacer=createJourneyPacer({ready:()=>complete,maxHold:Infinity});pacer.observe(view(1),0);
  close(pacer.limit(.95,500),2/3-.04,'vehicle stays centered while its wheels finish');
  close(pacer.limit(.95,2500),2/3-.04);
  complete=true;close(pacer.limit(.95,2500),2/3+.065,'completion releases at the same timestamp');
  complete=false;pacer.observe(view(2),3100);
  assert.equal(pacer.limit(1.5,3500),1,'robot remains pinned until the grip is decoded');
  complete=true;assert.equal(pacer.limit(1.5,3500),1.5);
});

test('without a beat cap, unfinished films allow reversal but time alone cannot replace completion',()=>{
  let complete=false;
  const pacer=createJourneyPacer({ready:()=>complete,maxHold:Infinity});pacer.observe(view(1),0);
  close(pacer.limit(.95,500),2/3-.04);
  assert.equal(pacer.limit(-.5,516),-.5,'reversal is immediate and unclamped');
  pacer.observe(view(2),1000);
  assert.equal(pacer.limit(1.5,1500),1);
  assert.equal(pacer.limit(1.5,5500),1);
  complete=true;assert.equal(pacer.limit(1.5,5501),1.5);
});

test('a completed action does not hold again while the reader scrolls back and forth at its exit',()=>{
  let complete=false;
  const pacer=createJourneyPacer({ready:()=>complete,maxHold:Infinity});pacer.observe(view(2),0);
  assert.equal(pacer.limit(1.5,500),1,'the first pass still waits for the grip');
  complete=true;pacer.observe(view(2),900);
  assert.equal(pacer.limit(1.5,900),1.5);
  complete=false;pacer.observe(view(2),1000);
  assert.equal(pacer.limit(1.5,1000),1.5,'scrubbing back a little does not re-pin the exit');
  pacer.observe(view(1),1500);pacer.observe(view(2),2500);
  assert.equal(pacer.limit(1.5,2500),1.5,'coming back from the previous chapter does not wait again');
  pacer.reset();pacer.observe(view(2),3100);
  assert.equal(pacer.limit(1.5,3100),1.5,'nor does a resize or another tab');
});

test('a page that has been below the stage is never held inside it again',()=>{
  const pacer=createJourneyPacer({ready:()=>false,maxHold:Infinity});pacer.pass();
  pacer.observe(view(1),0);
  close(pacer.limit(.95,100),2/3+.065,'only the artwork catching up still limits a fling');
  pacer.observe(view(2),600);
  assert.equal(pacer.limit(1.5,600),1.5);
});

test('an unfinished film holds forward travel for one short beat at its exit, never longer',()=>{
  const pacer=createJourneyPacer({ready:()=>false,maxHold:450});pacer.observe(view(1),1000);
  assert.equal(pacer.remaining(1100),0,'reading inside the chapter starts no beat');
  close(pacer.limit(.95,1200),2/3-.04,'a fling still lands on the centered chapter');
  assert.equal(pacer.remaining(1300),350,'the beat starts when the reader reaches the exit');
  close(pacer.limit(.95,1500),2/3-.04);
  close(pacer.limit(.95,1650),2/3+.065,'a stalled decoder releases when the beat ends');
  assert.equal(pacer.remaining(1650),0);
  pacer.observe(view(2),2000);
  assert.equal(pacer.limit(1.5,2100),1,'the last chapter gets its own beat');
  assert.equal(pacer.limit(1.5,2550),1.5,'and then lets the reader leave the stage');
});

test('a finished film releases before its beat ends',()=>{
  let complete=false;
  const pacer=createJourneyPacer({ready:()=>complete,maxHold:450});pacer.observe(view(1),0);
  close(pacer.limit(.95,100),2/3-.04);
  complete=true;close(pacer.limit(.95,120),2/3+.065);
});
