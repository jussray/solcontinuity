import test from 'node:test';
import assert from 'node:assert/strict';
import { assess } from './fastlane-continuity-receipt.mjs';
const head = 'a'.repeat(40);
const input = (overrides = {}) => ({expectedHead:head, actualHead:head, runId:'123', attempt:'1', jobs:{verify:{result:'success'},'live-main-audit':{result:'success'}}, ...overrides});
test('both native jobs successful at exact head yields CI evidence only',()=>{
  const r = assess(input());
  assert.equal(r.state,'CI_COMPLETE');
  assert.equal(r.deploymentVerified,false);
  assert.equal(r.grantsExecutionAuthority,false);
  assert.equal(r.runtimeContinuityVerified,false);
});
for (const result of ['failure','cancelled','skipped','timed_out','neutral','unknown']) test(`non-success ${result} blocks continuity evidence`,()=>{
  const r=assess(input({jobs:{verify:{result:'success'},'live-main-audit':{result}}}));
  assert.equal(r.state,'BLOCKED');
  assert.equal(r.jobs[1].result,result);
});
test('missing job and unexpected job fail closed',()=>{
  assert.equal(assess(input({jobs:{verify:{result:'success'}}})).state,'BLOCKED');
  assert.equal(assess(input({jobs:{...input().jobs,extra:{result:'success'}}})).state,'BLOCKED');
});
test('stale checkout or invalid identity blocks',()=>{
  for(const overrides of [{actualHead:'b'.repeat(40)},{expectedHead:'0'.repeat(40)},{attempt:'0'},{runId:'secret'}]) assert.equal(assess(input(overrides)).state,'BLOCKED');
});
test('unknown job result is redacted; no job outputs retained',()=>{
  const r=assess(input({jobs:{verify:{result:'SECRET',outputs:{private:'SECRET'}},'live-main-audit':{result:'success'}}}));
  assert.equal(r.state,'BLOCKED');
  assert.equal(r.jobs[0].result,'unknown');
  assert.doesNotMatch(JSON.stringify(r),/SECRET/);
});
test('invalid jobs shape blocks',()=>{for(const jobs of [null,[],false])assert.equal(assess(input({jobs})).state,'BLOCKED');});
