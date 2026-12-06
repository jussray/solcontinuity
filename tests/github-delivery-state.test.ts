import assert from 'node:assert/strict';
import test from 'node:test';
import { DeliveryTracker } from '../src/github-app/delivery-state.js';
const hash='a'.repeat(64), other='b'.repeat(64);
test('only a completed matching delivery is a duplicate',()=>{
  const t=new DeliveryTracker(2,100);
  assert.equal(t.reserve('event-1',hash,0),'reserved');
  assert.equal(t.reserve('event-1',hash,1),'pending');
  assert.equal(t.reserve('event-1',other,1),'conflict');
  t.finish('event-1',hash,'completed',2);
  assert.equal(t.reserve('event-1',hash,3),'duplicate');
  assert.equal(t.reserve('event-1',other,3),'conflict');
  assert.equal(t.reserve('event-1',hash,103),'reserved');
});
test('ambiguous and pending entries cannot expire into blind replay',()=>{
  const t=new DeliveryTracker(2,100);
  assert.equal(t.reserve('event-1',hash,0),'reserved');
  t.finish('event-1',hash,'ambiguous',1);
  assert.equal(t.reserve('event-2',hash,1),'reserved');
  assert.equal(t.reserve('event-1',hash,1000),'ambiguous');
  assert.equal(t.reserve('event-2',hash,1000),'pending');
  assert.equal(t.reserve('event-3',hash,1000),'capacity');
});
test('only the reserved matching identity can be finalized',()=>{
  const t=new DeliveryTracker(1,100);
  assert.equal(t.reserve('event-1',hash,0),'reserved');
  assert.throws(()=>t.finish('event-1',other,'completed',1));
  assert.throws(()=>t.finish('missing',hash,'completed',1));
  t.finish('event-1',hash,'ambiguous',1);
  assert.throws(()=>t.finish('event-1',hash,'completed',2));
});
