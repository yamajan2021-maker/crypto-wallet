import assert from 'node:assert/strict';
import test from 'node:test';
import {usage} from '../scripts/veltrix-usage.mjs';
test('usage limits calls to read-only analytics and keeps API diagnostics private',async()=>{
 for(const mode of ['ok','denied','empty']){
   const lines=[],calls=[];
   const result=await usage({CLOUDFLARE_API_TOKEN:'test-secret'},async(url,opts)=>{
     calls.push(url);
     const {query}=JSON.parse(opts.body);
     assert.match(query,/^\{viewer/);
     assert.doesNotMatch(query,/mutation|test-secret/);
     if(mode==='denied')return Response.json({errors:[{message:'access denied test-secret'}]},{status:403});
     const account={workersInvocationsAdaptive:mode==='empty'?[]:[{dimensions:{status:'ok'},sum:{requests:5,errors:0},quantiles:{cpuTimeP99:102}}],
       d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:101,rowsWritten:2}}]};
     return Response.json({data:{viewer:{accounts:[account]}}});
   },(...args)=>lines.push(args.join(' ')));
   assert.deepEqual(calls,Array(2).fill('https://api.cloudflare.com/client/v4/graphql'));
   assert.equal(result,mode==='ok');
   assert.doesNotMatch(lines.join(' '),/test-secret/);
   if(mode==='ok')assert.match(lines.join(' '),/P99_US 102.*READ 101 WRITTEN 2/);
 }
});
