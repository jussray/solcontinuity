import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareLegalContinuity } from '../src/core/legal-evidence.js';
const now = Date.parse('2026-12-03T19:00:00.000Z');
const receipt = {schema:'juss/legal-evidence-receipt@v1',project:'example',source:'truth-weaver',researchStatus:'VERIFIED_SOURCES',fingerprint:'a'.repeat(64),freshness:'FRESH',observedAt:new Date(now).toISOString(),authorizing:false,complianceVerified:false};
test('legal continuity tracks change without carrying authority',()=>{
 assert.equal(compareLegalContinuity(null,receipt,'example',now).state,'initial');
 assert.equal(compareLegalContinuity(receipt,receipt,'example',now).state,'unchanged');
 const changed=compareLegalContinuity(receipt,{...receipt,fingerprint:'b'.repeat(64)},'example',now);
 assert.equal(changed.state,'changed');
 assert.equal(changed.previousStale,true);
 assert.equal(changed.approvalCarryForward,false);
 assert.equal(changed.complianceVerified,false);
});
test('stale, cross-project and forged receipts fail closed',()=>{
 assert.equal(compareLegalContinuity(null,receipt,'other',now).state,'blocked');
 assert.equal(compareLegalContinuity(null,receipt,'example',now+86400001).state,'blocked');
 assert.equal(compareLegalContinuity(null,{...receipt,authorizing:true},'example',now).state,'blocked');
});
