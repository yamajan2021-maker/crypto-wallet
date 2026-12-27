import assert from 'node:assert/strict';
import {runStabilityCheck} from '../cloudflare/veltrix-stability.js';
const time=Math.floor(Date.now()/300000)*300000;
const original=globalThis.fetch;
globalThis.fetch=async()=>Response.json({block_header:{raw_data:{number:105}}});
async function run(opts={}){
 let captured;
 const old={scanner_height:99,version_id:'v',scheduled_at:time-300000,...opts.previous};
 const st={last_block:100,deposits:2,payouts:1,legacy_events:0,...opts.state};
 const DB={prepare(sql){return {bind(...a){return {first:async()=>old,run:async()=>{captured=a}}},first:async()=>st}}};
 const env={DB,CHAINSTACK_TRON_TOKEN:'synthetic',VELTRIX_VERSION_METADATA:{id:'v'},VELTRIX_SCANNER_DRY_RUN:'false',VELTRIX_CHAIN_CREDIT_ENABLED:'true',VELTRIX_DEPOSITS_ENABLED:'false',VELTRIX_PUBLIC_DEPOSITS_READY:'false',VELTRIX_MANUAL_DEPOSITS_ENABLED:'false',VELTRIX_MAINTENANCE_MODE:'false',ASSETS:{fetch:async()=>new Response('ok')},...opts.env};
 await runStabilityCheck({scheduledTime:time},env);
 return captured.slice(-2);
}
try{
 assert.deepEqual(await run(),['PASS',null]);
 assert.deepEqual(await run({env:{VELTRIX_SCANNER_DRY_RUN:'true',VELTRIX_CHAIN_CREDIT_ENABLED:'false'}}),['FAIL','UNEXPECTED_FINANCIAL_ACTIVITY']);
 assert.deepEqual(await run({env:{VELTRIX_PUBLIC_DEPOSITS_READY:'true'}}),['FAIL','UNSAFE_CONFIGURATION']);
 assert.deepEqual(await run({state:{last_block:50}}),['FAIL','SCANNER_LAG']);
 assert.deepEqual(await run({previous:{version_id:'old',scanner_height:999}}),['PASS',null]);
 console.log('PASS: Pilot stability mode, dry-run protections, closed public gate, lag threshold, version baseline');
}finally{globalThis.fetch=original}
