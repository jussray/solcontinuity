import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('SolContinuity public OS command registrations remain non-authorizing',()=>{
 for(const id of ['superthink','superspeed','makeover']){
  const text=readFileSync(`skills/local-sol-${id}/SKILL.md`,'utf8');
  assert.match(text,/Public command identifier only/);
  assert.match(text,/executionAllowed: false/);
  assert.match(text,/private founder-controlled source/);
  assert.doesNotMatch(text,/## Tiers|## Framework|## Invocation prompt/);
 }
});
