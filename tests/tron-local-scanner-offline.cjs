'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {scan}=require('../server/tron-scanner.cjs');

test('legacy SQLite scanner does nothing by default, independent of Cloudflare', async t=>{
 const previous=process.env.VELTRIX_LOCAL_SCANNER_ENABLED;
 delete process.env.VELTRIX_LOCAL_SCANNER_ENABLED;
 t.after(()=>{if(previous===undefined)delete process.env.VELTRIX_LOCAL_SCANNER_ENABLED;else process.env.VELTRIX_LOCAL_SCANNER_ENABLED=previous;});
 const result=await scan({prepare(){assert.fail('local database accessed')}});
 assert.deepEqual(result,[]);
});
test('explicit local opt-in uses a bounded read request with sanitized diagnostic',async t=>{
 const prev=process.env.VELTRIX_LOCAL_SCANNER_ENABLED;
 const oldFetch=global.fetch,oldError=console.error;
 t.after(()=>{global.fetch=oldFetch;console.error=oldError;if(prev===undefined)delete process.env.VELTRIX_LOCAL_SCANNER_ENABLED;else process.env.VELTRIX_LOCAL_SCANNER_ENABLED=prev;});
 process.env.VELTRIX_LOCAL_SCANNER_ENABLED='true';
 let logs=[],calls=0;
 console.error=(...a)=>logs.push(a.join(' '));
 global.fetch=async(url,opts)=>{
  calls++;
  assert.equal(opts.redirect,'error');
  assert.ok(opts.signal instanceof AbortSignal);
  assert.equal(new URL(url).hostname,'api.trongrid.io');
  throw new TypeError('fetch failed',{cause:Object.assign(new Error('private request information'),{code:'ETIMEDOUT'})});
 };
 const result=await scan({prepare(){return {all(){return [{user_id:'test',address:'mock-address'}]}}}});
 assert.deepEqual(result,[]);
 assert.equal(calls,1);
 assert.match(logs.join(' '),/TRON_NETWORK_ETIMEDOUT/);
 assert.doesNotMatch(logs.join(' '),/private request information/);
});
