import assert from "node:assert/strict";
import {test} from "node:test";
import {tokens, sequenceIndex, match, activity, findAnalogs, backtest} from "../js/gridMath.js";
const day=86400000, ids=Array.from({length:30},(_,i)=>i%3);
const cells=[0,1,2,3].map(id=>({id,center:[-122+id,35]}));
const events=ids.map((id,i)=>[day*i,3,...cells[id].center]);
test("encoded contexts prefer three events and back off on unseen tiers",()=>{
  const keys=tokens(events,ids), index=sequenceIndex(keys,ids,15);
  assert.equal(match(index,keys,ids,20).n,3);
  const changed=keys.slice();changed[18]+="!";
  assert.equal(match(index,changed,ids,20).n,2);
  changed[20]+="!";
  assert.equal(match(index,changed,ids,20).n,1);
});
test("excitation is local, increases with magnitude and decays",()=>{
  const rate=(age,m)=>activity([[0,m,-122,35]],[0],cells,age*day);
  assert.ok(rate(0,3)[0]>rate(0,3)[1]);
  assert.ok(rate(0,4)[0]>rate(0,3)[0]);
  assert.ok(Math.abs(rate(2,3)[0]/rate(0,3)[0]-Math.exp(-1))<1e-10);
});
test("analog candidates exclude the query and future, even with constant features",()=>{
  const a=findAnalogs(events,20);
  assert.equal(a.length,15);
  assert.ok(a.every(i=>i<20));
  assert.deepEqual(a,findAnalogs(events.slice(0,21),20));
  assert.deepEqual(findAnalogs([], -1),[]);
});
test("future holdout changes do not affect earlier race scores",()=>{
  const race=(e,states)=>backtest(states,cells.length,e,cells);
  const a=race(events,ids),b=race([...events.slice(0,-1),[day*35,6,-119,35]],[...ids.slice(0,-1),3]);
  assert.deepEqual(a.slice(0,-1),b.slice(0,-1));
  assert.equal(a.at(-1).uniform,.75);
  assert.equal(a.at(-1).patternHits,6);
});
