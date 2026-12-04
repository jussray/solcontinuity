import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REQUIRED = Object.freeze(['verify','live-main-audit']);
const RESULTS = new Set(['success','failure','cancelled','skipped','timed_out','neutral','unknown']);
const validHead = v => typeof v === 'string' && /^[a-f0-9]{40}$/.test(v) && v !== '0'.repeat(40);
const validId = v => typeof v === 'string' && /^[1-9][0-9]{0,19}$/.test(v);

export function assess(input = {}) {
  const {expectedHead, actualHead, runId, attempt, jobs} = input ?? {};
  const identity = validHead(expectedHead) && validHead(actualHead) && expectedHead === actualHead && validId(runId) && validId(attempt);
  const shape = jobs !== null && typeof jobs === 'object' && !Array.isArray(jobs);
  const records = REQUIRED.map(id => {
    if (!shape || !Object.hasOwn(jobs,id)) return {id,result:'missing'};
    const result = jobs[id]?.result;
    return {id,result:RESULTS.has(result)?result:'unknown'};
  });
  const reasons = [];
  if (!identity) reasons.push('INVALID_OR_STALE_RUN_IDENTITY');
  if (!shape || Object.keys(jobs).some(id=>!REQUIRED.includes(id))) reasons.push('JOB_CONTRACT_DRIFT');
  if (records.some(r=>r.result!=='success')) reasons.push('CONTINUITY_CI_INCOMPLETE');
  return {schema:'solcontinuity/fastlane-ci-receipt@1',state:reasons.length?'BLOCKED':'CI_COMPLETE',expectedHead:validHead(expectedHead)?expectedHead:null,actualHead:validHead(actualHead)?actualHead:null,runId:validId(runId)?runId:null,attempt:validId(attempt)?attempt:null,jobs:records,reasons,deploymentVerified:false,runtimeContinuityVerified:false,grantsExecutionAuthority:false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let jobs=null, actualHead=null;
  try { jobs=JSON.parse(process.env.SOL_REQUIRED_JOB_RESULTS ?? 'null'); } catch {}
  try { actualHead=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); } catch {}
  const receipt=assess({expectedHead:process.env.EXPECTED_HEAD_SHA,actualHead,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT,jobs});
  mkdirSync('test-results',{recursive:true});
  writeFileSync('test-results/fastlane-continuity-receipt.json',JSON.stringify(receipt,null,2)+'\n');
  console.log(`Continuity CI receipt: ${receipt.state}`);
  if(receipt.state!=='CI_COMPLETE') process.exitCode=1;
}
