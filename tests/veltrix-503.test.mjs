import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../scripts/veltrix-cloud-night.mjs',import.meta.url),'utf8');
function driver(body,after='0'){
 const logs=[];
 const ctx=vm.createContext({console:{log:(...v)=>logs.push(v.join(' '))},
  AbortSignal,fetch:async()=>new Response(body,{status:503,headers:{'retry-after':after,'cf-ray':'abcdef1234567890-ABC'}})});
 vm.runInContext("const SITE='https://test.invalid';let batch=18,streak=0,probe=false,errors=0;"+
  source.slice(source.indexOf('let gatewayFailures'),source.indexOf('const samples'))+
  source.slice(source.indexOf('async function http('),source.indexOf('async function cf(')),ctx);
 return {logs,ctx,request:(path='/api/internal/tron-catchup')=>ctx.http('https://test.invalid'+path).catch(e=>e)};
}
for(const body of ['{"ok":false}', '{"reason":"SCANNER_FAILED"}','BLOCK_CONTINUITY_ERROR',
 '{"reason":"TRON_CONNECTION_FAILED","retryable":true,"guard":true}',
 '{"reason":"CURSOR_CONFLICT","retryable":true}', 'quota exceeded','503 Service Unavailable forbidden']){
 test('fail closed '+body,async()=>{
  const d=driver(body);const e=await d.request();assert.equal(e.fatal,true);
  assert.throws(()=>d.ctx.recover(e),/HTTP_503/);
 });
}
test('gateway probe and retry cap',async()=>{
 const d=driver('503 Service Unavailable','25');
 const e=await d.request();
 assert.equal(d.ctx.recover(e),25);
 assert.equal(vm.runInContext('batch===1&&probe&&verifyAfter503',d.ctx),true);
 d.ctx.recover(e);d.ctx.recover(e);
 assert.throws(()=>d.ctx.recover(e),/UNRESOLVED_GATEWAY/);
});
test('read-only health gateway',async()=>{
 const d=driver('503 Service Unavailable');assert.equal(d.ctx.recover(await d.request('/api/health')),15);
});
test('known upstream only, no body logging',async()=>{
 const d=driver('{"reason":"TRON_CONNECTION_FAILED","retryable":true,"detail":"private123"}');
 assert.equal(d.ctx.recover(await d.request()),5);
 assert.match(d.logs.join(),/TRON_CONNECTION_FAILED/);
 assert.doesNotMatch(d.logs.join(),/private123/);
});
test('long Retry-After stops',async()=>assert.equal((await driver('503 Service Unavailable','301').request()).fatal,true));
test('no retry for D1 writes',async()=>assert.equal((await driver('503 Service Unavailable').request('/query')).transient,undefined));
test('ambiguous 503 records checkpoint and exits without a second POST',async()=>{
 const start=source.indexOf('while(running()&&calls');
 const end=source.indexOf("console.log('SAFE STOP: DEADLINE",start);
 const events=[];
 const ctx=vm.createContext({performance,Date,console:{log(){}},events});
 await assert.rejects(vm.runInContext(`(async()=>{
 let calls=0,quotaTime=Date.now(),statusTime=Date.now(),verifyAfter503=false,
 expiry=Date.now()+240000,batch=18,secret='',SITE='',authGrace=0;
 const running=()=>calls<2,liveGuards=async()=>events.push('guards'),
 status=async()=>events.push('status'),http=async()=>{events.push('POST');
 throw Object.assign(Error('HTTP_503'),{stage:'CATCHUP',status:503,fatal:true})};
 ${source.slice(start,end)}
 })()`,ctx),/HTTP_503/);
 assert.deepEqual(events,['POST','guards','status']);
});
