import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eligible, inspectJobs, runLane } from '../scripts/sol-ci-failure-classifier.mjs';

const head='a'.repeat(40);
const repository={full_name:'jussray/solcontinuity'};
const run={
  id:123,workflow_id:7,event:'push',head_branch:'main',
  head_repository:repository,repository,path:'.github/workflows/ci.yml',
  status:'completed',conclusion:'failure',run_attempt:1,head_sha:head,
};
const job={id:1,run_id:123,head_sha:head,status:'completed',conclusion:'failure',steps:[]};
const page=jobs=>({total_count:jobs.length,jobs});
const event={action:'completed',workflow_run:run};

test('accepts only exact current SOL verify main failures',()=>{
  assert.equal(eligible(run,head),true);
  for(const patch of [
    {head_repository:{}},{repository:{}},{event:'pull_request'},{path:'other'},
    {head_sha:'b'.repeat(40)},{status:'queued'},{conclusion:'success'},
  ]) assert.equal(Boolean(eligible({...run,...patch},head)),false);
});

test('classifies startup, security, code and missing evidence without authority',()=>{
  assert.equal(inspectJobs(page([job])),'startup_review');
  assert.equal(inspectJobs(page([{...job,steps:[{name:'Secret authority check',status:'completed',conclusion:'failure'}]}])),'security_review');
  assert.equal(inspectJobs(page([{...job,steps:[{name:'Run tests',status:'completed',conclusion:'failure'}]}])),'code_review');
  assert.equal(inspectJobs(page([])),'evidence_missing');
  assert.equal(inspectJobs({...page([job]),total_count:101}),'evidence_missing');
});

test('only an executed failed step supports routing a failure to scoped review',()=>{
  const withSteps=(...steps)=>({...job,steps});
  for(const step of [
    {name:'Run tests',status:'completed',conclusion:'skipped'},
    {name:'Secret authority check',status:'completed',conclusion:'cancelled'},
    {name:'Run tests',status:'in_progress',conclusion:'failure'},
  ]) assert.equal(inspectJobs(page([withSteps(step)])),'evidence_missing');
  const executed=withSteps({name:'Run tests',status:'completed',conclusion:'failure'});
  assert.equal(inspectJobs(page([executed,{...job,id:2}])),'evidence_missing');
});

function fake({jobs=[job],laterHead=head,latestAttempt=1}={}){
  let branchReads=0; const posts=[];
  return {
    posts,
    api:async(path,method='GET')=>{
      if(method==='POST'){posts.push(path);return;}
      if(path.includes('/jobs?'))return page(jobs);
      if(path.includes('/git/ref/'))return {object:{sha:++branchReads===1?head:laterHead}};
      return {...run,run_attempt:branchReads?latestAttempt:1};
    },
  };
}

test('all classifications remain non-mutating and non-authorizing',async()=>{
  for(const jobs of [
    [job],
    [{...job,steps:[{name:'Run tests',status:'completed',conclusion:'failure'}]}],
    [{...job,steps:[{name:'Secret authority check',status:'completed',conclusion:'failure'}]}],
  ]){
    const {api,posts}=fake({jobs});
    const result=await runLane(event,api);
    assert.equal(result.retryAuthorized,false);
    assert.equal(result.mutationAuthorized,false);
    assert.equal(result.mergeAuthorized,false);
    assert.equal(result.deployAuthorized,false);
    assert.deepEqual(posts,[]);
  }
});

test('recurrence codes group observations, never certify a shared root cause',async()=>{
  for (const name of ['Run tests','Run alternate tests']) {
    const {api}=fake({jobs:[{...job,steps:[{name,status:'completed',conclusion:'failure'}]}]});
    const result=await runLane(event,api);
    assert.deepEqual(result.recurrence,{
      schema:'sol.verify.failure-observation.v1',
      code:'executed_failure',
      rootCauseVerified:false,
    });
    assert.equal(JSON.stringify(result).includes(name),false);
    assert.equal(result.exactHead,head);
  }
  const unknown=fake({jobs:[{...job,steps:[{status:'completed',conclusion:'skipped'}]}]});
  assert.equal((await runLane(event,unknown.api)).recurrence,undefined);
});

test('stale main and superseded attempts never become repair authority',async()=>{
  for(const options of [{laterHead:'b'.repeat(40)},{latestAttempt:2}]){
    const {api,posts}=fake(options);
    assert.equal((await runLane(event,api)).state,'stale_or_superseded');
    assert.deepEqual(posts,[]);
  }
});

test('SOL failure-classifier workflow is read-only and cannot rerun Actions',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/ci-failure-classifier.yml',import.meta.url),'utf8');
  assert.match(workflow,/actions: read/);
  assert.doesNotMatch(workflow,/actions:\s*write|rerun-failed-jobs/);
  assert.match(workflow,/Classify exact failed attempt without mutation/);
});

for(const patch of [{run_attempt:2},{conclusion:'success'},{workflow_id:8}]){
  test('reject superseded metadata after reading jobs: '+JSON.stringify(patch),async()=>{
    let readJobs=false;
    const api=async path=>{
      if(path.includes('/git/ref/'))return {object:{sha:head}};
      if(path.includes('/jobs?')){readJobs=true;return page([{...job,steps:[{name:'Run tests',status:'completed',conclusion:'failure'}]}]);}
      return readJobs?{...run,...patch}:run;
    };
    const result=await runLane(event,api);
    assert.equal(result.state,'stale_or_superseded');
    assert.equal(result.recurrence,undefined);
    assert.equal(result.mutationAuthorized,false);
  });
}
