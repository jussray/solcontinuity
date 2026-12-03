import { parseManifest } from '../src/core/manifest.js';
import { auditManifest } from '../src/core/audit.js';
export const sample = JSON.stringify({
 schemaVersion:'1.0',name:'Offline example',description:'Synthetic continuity review',platform:'service',environment:'test',
 sourceRepository:'https://example.org/source',license:'Apache-2.0',
 targets:[{id:'service',kind:'service',url:'https://example.org'}],
 routes:[{id:'one',provider:'operator-a',url:'https://one.example.org'}],
 frontend:{primaryUrl:'https://example.org'},dependencies:[],
 verification:{minimumRouteAgreement:1,publishEvidence:false}
},null,2);
export function reviewManifest(input: string) {
 if(typeof input!=='string'||input.length>32768)return {ok:false as const,message:'Manifest exceeds the 32,768 character limit.'};
 try {
  const report=auditManifest(parseManifest(JSON.parse(input)));
  return {ok:true as const,score:report.score,passedChecks:report.passedChecks,totalChecks:report.totalChecks,
   findings:report.findings.map(({id,severity,title,recommendation})=>({id,severity,title,recommendation})),
   generatedAt:report.generatedAt,scope:'offline_manifest_only' as const};
 }catch{return {ok:false as const,message:'Invalid or unsupported continuity manifest.'};}
}
