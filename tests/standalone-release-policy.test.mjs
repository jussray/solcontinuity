import test from 'node:test';
import assert from 'node:assert/strict';
import {validateGitHub,validatePublic,validateDomain,validateVersion,activeVersion,uploadVersion} from '../scripts/release-standalone-sol.mjs';
const sha='b'.repeat(40), id='023e105f-2a42-4f8b-a1c1-73f6a2a30c0f', worker='sol-jussco-site', host='sol.jussco.company';
const gate={repo:'jussray/solcontinuity',ref:'refs/heads/main',expected:sha,runSha:sha,checkedOut:sha,main:sha,ci:{workflow_runs:[{head_sha:sha,head_branch:'main',event:'push',status:'completed',conclusion:'success'}]},environment:{name:'production',protection_rules:[{type:'required_reviewers',prevent_self_review:true,reviewers:[{}]}]}};
gate.proofs=Object.fromEntries(["repo-reality.yml","agent-contract-v1.yml","operational-action-proof.yml","redis-session-revocation-proof.yml","redis-aof-restart-proof.yml"].map(name=>[name,structuredClone(gate.ci)]));
test('exact main and independent environment review are required',()=>{
  assert.equal(validateGitHub(gate).host,host);
  for(const bad of [{repo:'jussray/another'},{ref:'refs/heads/other'},{main:'a'.repeat(40)},{ci:{workflow_runs:[]}},{environment:{name:'production',protection_rules:[]}}])assert.throws(()=>validateGitHub({...gate,...bad}));
  const stale=structuredClone(gate);stale.ci.workflow_runs[0].conclusion='skipped';assert.throws(()=>validateGitHub(stale));
  const unsafe=structuredClone(gate);unsafe.environment.protection_rules[0].prevent_self_review=false;assert.throws(()=>validateGitHub(unsafe));
});
test('only the exact provider version and live commit identity are accepted',()=>{
  const body={service:worker,versionId:id,sourceTag:sha};assert.doesNotThrow(()=>validatePublic(body,worker,id,sha));
  for(const bad of [{sourceTag:'a'.repeat(40)},{versionId:'invalid'},{service:'other'},{extra:true}])assert.throws(()=>validatePublic({...body,...bad},worker,id,sha));
  assert.doesNotThrow(()=>validateVersion({id,annotations:{'workers/tag':sha}},id,sha));
  assert.throws(()=>validateVersion({id,annotations:{}},id,sha));
});
test('provider requires one active version at 100 percent and the intended domain',()=>{
  const result=percentage=>({deployments:[{versions:[{version_id:id,percentage}]}]});
  assert.equal(activeVersion(result(100)),id);assert.throws(()=>activeVersion(result(90)));
  const d={hostname:host,service:worker,environment:'production',enabled:true};
  assert.doesNotThrow(()=>validateDomain([d],host,worker));
  assert.throws(()=>validateDomain([{...d,service:'other'}],host,worker));
  const row=JSON.stringify({type:'version-upload',worker_name:worker,version_id:id});
  assert.equal(uploadVersion(row,worker),id);assert.throws(()=>uploadVersion(row+'\n'+row,worker));
});

const requiredProofs=["repo-reality.yml","agent-contract-v1.yml","operational-action-proof.yml","redis-session-revocation-proof.yml","redis-aof-restart-proof.yml"];
const withProofs={...gate,proofs:Object.fromEntries(requiredProofs.map(name=>[name,structuredClone(gate.ci)]))};
test('every exact-main evidence workflow must pass before release',()=>{
  assert.equal(validateGitHub(withProofs).host,host);
  for(const name of requiredProofs){
    const missing=structuredClone(withProofs);delete missing.proofs[name];assert.throws(()=>validateGitHub(missing),undefined,name+' missing');
    for(const bad of [{conclusion:'failure'},{conclusion:'skipped'},{status:'queued',conclusion:null},{head_sha:'a'.repeat(40)},{event:'pull_request'}]){
      const candidate=structuredClone(withProofs);Object.assign(candidate.proofs[name].workflow_runs[0],bad);assert.throws(()=>validateGitHub(candidate),undefined,name+' invalid');
    }
  }
});
