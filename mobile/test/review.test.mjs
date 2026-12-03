import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewManifest,sample} from '../generated/mobile/core-review.js';
test('canonical audit reports insufficient routes without claiming live proof',()=>{
 const result=reviewManifest(sample);assert.equal(result.ok,true);assert.equal(result.scope,'offline_manifest_only');assert.ok(result.findings.some(f=>f.id==='route-count'));assert.ok(result.score<100);
});
test('duplicate endpoint URLs cannot create independent quorum',()=>{
 const manifest=JSON.parse(sample);manifest.routes=[{id:'a',provider:'a',url:'https://same.example.org'},{id:'b',provider:'b',url:'https://same.example.org'},{id:'c',provider:'c',url:'https://same.example.org'}];manifest.verification.minimumRouteAgreement=3;const result=reviewManifest(JSON.stringify(manifest));assert.equal(result.ok,true);assert.ok(result.findings.some(f=>f.id==='duplicate-route-url'));assert.ok(result.findings.some(f=>f.id==='impossible-unique-route-agreement'));
});
test('invalid and oversized manifests fail closed',()=>{for(const input of ['', '{}','x'.repeat(32769)])assert.equal(reviewManifest(input).ok,false);});
test('output omits raw manifest values and endpoint credentials',()=>{const manifest=JSON.parse(sample);manifest.routes[0].headers={Authorization:'fixture-private-value'};manifest.name='fixture-private-name';const result=JSON.stringify(reviewManifest(JSON.stringify(manifest)));assert.doesNotMatch(result,/fixture-private-value|fixture-private-name/);});
