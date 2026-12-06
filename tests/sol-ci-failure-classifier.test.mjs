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
  assert.equal(inspectJobs(page([{...job,steps:[{name:'Secret authority check',conclusion:'failure'}]}])),'security_review');
  assert.equal(inspectJobs(page([{...job,steps:[{name:'Run tests',conclusion:'failure'}]}])),'code_review');
  assert.equal(inspectJobs(page([])),'evidence_missing');
  assert.equal(inspectJobs(page([job,{...job}]),run),'evidence_missing');
  assert.equal(inspectJobs({...page([job]),total_count:101}),'evidence_missing');
});

function fake({jobs=[job],laterHead=head,latestAttempt=1,laterAttempt=latestAttempt}={}){
  let branchReads=0, latestReads=0; const posts=[];
  return {
    posts,
    api:async(path,method='GET')=>{
      if(method==='POST'){posts.push(path);return;}
      if(path.includes('/jobs?'))return page(jobs);
      if(path.includes('/git/ref/'))return {object:{sha:++branchReads===1?head:laterHead}};
      if(path.endsWith('/attempts/1'))return run;
      if(path.endsWith('/runs/123'))return {...run,run_attempt:++latestReads===1?latestAttempt:laterAttempt};
      throw new Error('unexpected request '+path);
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

test('stale main and superseded attempts never become repair authority',async()=>{
  for(const options of [{laterHead:'b'.repeat(40)},{latestAttempt:2},{laterAttempt:2}]){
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
