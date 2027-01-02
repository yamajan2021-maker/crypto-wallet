import worker from "../cloudflare/worker.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {touchCatchupLease,catchupDriverActive,CATCHUP_LEASE_MS} from '../cloudflare/tron-catchup-lease.js';
import {acquireTronLock,releaseTronLock} from '../cloudflare/tron-lock.js';
import {handleTronCatchup} from '../cloudflare/tron-catchup.js';
import {syncTronDeposits} from '../cloudflare/tron-sync.js';
import {advanceCursor} from '../cloudflare/tron-cursor.js';
import {extractUsdtTransfers} from '../cloudflare/tron-events.js';
import {tronRequest,TRON_REQUEST_BUDGET} from '../cloudflare/tron-provider.js';
import {busyDelay,adjustBatch,progressStalled,CALL_LIMIT} from '../scripts/tron-runner-policy.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`
 CREATE TABLE blockchain_scan_locks(network TEXT PRIMARY KEY,owner TEXT NOT NULL,expires_at INTEGER NOT NULL);
 CREATE TABLE blockchain_scan_cursors(network TEXT PRIMARY KEY,last_block INTEGER,last_block_hash TEXT,updated_at INTEGER);
 CREATE TABLE blockchain_address_state(network TEXT PRIMARY KEY,revision INTEGER);
 CREATE TABLE receive_addresses(asset TEXT,network TEXT,address TEXT);
 CREATE TABLE receive_addresses_v2(asset TEXT,network TEXT,address TEXT,user_id TEXT);
 CREATE TABLE users(id TEXT PRIMARY KEY,balance_units INTEGER,balance REAL);
 CREATE TABLE ledger(id TEXT PRIMARY KEY,event_id TEXT UNIQUE,user_id TEXT,data_json TEXT);
 CREATE TABLE blockchain_deposits(id TEXT PRIMARY KEY,user_id TEXT,asset TEXT,network TEXT,tx_hash TEXT,event_index INTEGER,token_contract TEXT,from_address TEXT,to_address TEXT,amount_raw TEXT,decimals INTEGER,block_number INTEGER,block_hash TEXT,status TEXT,detected_at INTEGER,confirmed_at INTEGER,credited_at INTEGER);
 CREATE TABLE blockchain_legacy_events(event_id TEXT PRIMARY KEY,tx_hash TEXT,event_index INTEGER,block_number INTEGER,block_hash TEXT,recipient TEXT,amount_raw TEXT,observed_at INTEGER);
 INSERT INTO blockchain_scan_cursors VALUES ('TRC20',100,'${hash(100)}',0);
 INSERT INTO blockchain_address_state VALUES ('TRC20',0);
 `);
 function prepare(sql,args=[]){
  return {bind:(...a)=>prepare(sql,a),
   first:async()=>db.prepare(sql).get(...args)??null,
   all:async()=>({results:db.prepare(sql).all(...args)}),
   run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}}),
   execute:()=>db.prepare(sql).run(...args)};
 }
 const env={DB:{prepare,batch:async statements=>{
   db.exec('BEGIN IMMEDIATE');
   try{const out=statements.map(s=>s.execute());db.exec('COMMIT');return out;}
   catch(e){db.exec('ROLLBACK');throw e;}
 }},CHAINSTACK_TRON_TOKEN:'fake-local-token',
 VELTRIX_MAINTENANCE_MODE:'false',VELTRIX_SCANNER_DRY_RUN:'false',
 VELTRIX_CHAIN_CREDIT_ENABLED:'true',VELTRIX_DEPOSITS_ENABLED:'false',
 VELTRIX_MANUAL_DEPOSITS_ENABLED:'false',VELTRIX_PUBLIC_DEPOSITS_READY:'false',
 VELTRIX_DEPOSITS_PAUSED:'true',VELTRIX_CATCHUP_SECRET:'a'.repeat(64),
 VELTRIX_CATCHUP_UNTIL:String(Date.now()+60000)};
 return {db,env};
}
function hash(n){return n.toString(16).padStart(64,'0')}
function req(body,secret='a'.repeat(64)){
 return new Request('https://local.invalid/api/internal/tron-catchup',
 {method:'POST',headers:{Authorization:'Bearer '+secret},body:JSON.stringify(body)});
}
function mockChain(t,{badHeight=null,failHeight=null,confirmed=118}={}){
 const old=globalThis.fetch;
 t.after(()=>{globalThis.fetch=old});
 globalThis.fetch=async(url,options)=>{
  assert.match(url,/^https:\/\/tron-mainnet\.core\.chainstack\.com\/walletsolidity\//);
  assert.equal(options.headers['x-token'],'fake-local-token');
  const method=url.split('/').at(-1),height=JSON.parse(options.body).num;
  if(method==='getnowblock')return Response.json({block_header:{raw_data:{number:confirmed}}});
  if(height===failHeight)return new Response('',{status:503});
  if(method==='gettransactioninfobyblocknum')return Response.json([]);
  return Response.json({blockID:hash(height),block_header:{raw_data:{number:height,parentHash:hash(height===badHeight?height-2:height-1)}},transactions:[]});
 };
}
test('lease expires automatically; regular financial lock remains separate',async()=>{
 const {env}=fixture(),now=Date.now();
 assert.equal(await catchupDriverActive(env,now),false);
 await touchCatchupLease(env.DB,now);
 assert.equal(await catchupDriverActive(env,now+1),true);
 const owner=await acquireTronLock(env.DB,75000);
 assert.ok(owner);
 assert.equal(await acquireTronLock(env.DB,75000),null);
 await releaseTronLock(env.DB,owner);
 assert.equal(await catchupDriverActive(env,now+CATCHUP_LEASE_MS),false);
});
test('lease cannot suppress dry run or public deposit mode',async()=>{
 const {env}=fixture();await touchCatchupLease(env.DB);
 assert.equal(await catchupDriverActive({...env,VELTRIX_DEPOSITS_ENABLED:'true'}),false);
 assert.equal(await catchupDriverActive({...env,VELTRIX_SCANNER_DRY_RUN:'true'}),false);
});
test('unauthorized requests cannot create lease or call scanner',async()=>{
 const {env,db}=fixture();
 const r=await handleTronCatchup(req({limit:6},'b'.repeat(64)),env,()=>assert.fail('scanner called'));
 assert.equal(r.status,404);
 assert.equal(db.prepare('SELECT count(*) n FROM blockchain_scan_locks').get().n,0);
});
test('invalid batch rejected; public deposit guard preserved',async()=>{
 const {env}=fixture();
 for(const limit of [0,19,2.5,'6']){
  const r=await handleTronCatchup(req({limit}),env,()=>assert.fail('scanner called'));
  assert.equal(r.status,400);
 }
 const r=await handleTronCatchup(req({limit:6}),{...env,VELTRIX_PUBLIC_DEPOSITS_READY:'true'},()=>assert.fail('scanner called'));
 assert.equal(r.status,409);
});
test('authenticated batch limit and busy hint transmitted',async()=>{
 const {env}=fixture();
 const r=await handleTronCatchup(req({limit:6}),env,async(_,limit)=>{
  assert.equal(limit,6);return {skipped:true,retryAfterMs:23000};
 });
 assert.deepEqual((await r.json()).retryAfterMs,23000);
 assert.equal(await catchupDriverActive(env),true);
});
test('generic integrity failure not marked retryable',async()=>{
 const {env}=fixture();
 let r=await handleTronCatchup(req({limit:6}),env,()=>{throw Error('BLOCK_CONTINUITY_ERROR')});
 assert.deepEqual(await r.json(),{ok:false,reason:'SCANNER_FAILED',retryable:false});
});
test('upstream error marked retryable with safe code',async()=>{
 const {env}=fixture();
 let r=await handleTronCatchup(req({limit:6}),env,()=>{throw Error('TRON_CONNECTION_FAILED')});
 assert.deepEqual(await r.json(),{ok:false,reason:'TRON_CONNECTION_FAILED',retryable:true});
});
test('normal scanner processes mock blocks sequentially, releases lock',async t=>{
 const {env,db}=fixture();mockChain(t);
 const r=await syncTronDeposits(env,6);
 assert.equal(r.blocks,6);assert.equal(r.lastBlock,106);
 assert.equal(db.prepare("SELECT last_block FROM blockchain_scan_cursors").get().last_block,106);
 assert.equal(db.prepare("SELECT count(*) n FROM blockchain_scan_locks WHERE network='TRC20'").get().n,0);
});
test('real financial lock prevents another scan and yields retry hint',async()=>{
 const {env}=fixture();const owner=await acquireTronLock(env.DB,75000);
 const r=await syncTronDeposits(env,6);
 assert.equal(r.skipped,true);assert.equal(r.retryAfterMs,30000);
 await releaseTronLock(env.DB,owner);
});
test('invalid parent hash stops cursor before invalid block and releases lock',async t=>{
 const {env,db}=fixture();mockChain(t,{badHeight:103});
 await assert.rejects(syncTronDeposits(env,6),/BLOCK_CONTINUITY_ERROR/);
 assert.equal(db.prepare('SELECT last_block FROM blockchain_scan_cursors').get().last_block,102);
 assert.equal(db.prepare("SELECT count(*) n FROM blockchain_scan_locks").get().n,0);
});
test('transient upstream failure after progress returns safe partial result',async t=>{
 const {env,db}=fixture();mockChain(t,{failHeight:103});
 const r=await syncTronDeposits(env,6);
 assert.equal(r.blocks,2);assert.equal(r.retryable,true);
 assert.equal(r.reason,'TRON_RETRY_LIMIT');
 assert.equal(db.prepare('SELECT last_block FROM blockchain_scan_cursors').get().last_block,102);
 assert.equal(db.prepare('SELECT count(*) n FROM blockchain_scan_locks').get().n,0);
});
test('provider refuses over-budget request before fetch',async()=>{
 const {env}=fixture();env[TRON_REQUEST_BUDGET]={used:46};
 await assert.rejects(tronRequest(env,'getnowblock'),/TRON_REQUEST_BUDGET_EXHAUSTED/);
});
test('runner bounds waits and batch and retains absolute request cap',()=>{
 assert.equal(busyDelay(100000),30000);assert.equal(busyDelay(1),5000);
 assert.equal(adjustBatch(18,{retryable:true}),9);
 assert.equal(adjustBatch(6,{retryable:true}),6);
 assert.equal(adjustBatch(6,{blocks:6,elapsedMs:10000}),8);
 assert.equal(adjustBatch(18,{blocks:18,elapsedMs:10000}),18);
 assert.equal(CALL_LIMIT,1240);
});
test('runner detects 20-minute stall and resets after net progress',()=>{
 const a=progressStalled(null,100,0);assert.equal(a.stalled,false);
 assert.equal(progressStalled(a.sample,101,20*60000).stalled,true);
 assert.equal(progressStalled(a.sample,99,20*60000).stalled,false);
});

test('expired financial-lock owner cannot advance cursor after ownership changes',async()=>{
 const {env,db}=fixture();
 const first=await acquireTronLock(env.DB,75000);
 db.prepare("UPDATE blockchain_scan_locks SET expires_at=1 WHERE network='TRC20'").run();
 const second=await acquireTronLock(env.DB,75000);
 assert.notEqual(first,second);
 await assert.rejects(advanceCursor(env.DB,{height:100,hash:hash(100)},
  {height:101,hash:hash(101),parentHash:hash(100)},first,0),/CURSOR_CONFLICT/);
 await releaseTronLock(env.DB,first);
 assert.equal(db.prepare("SELECT owner FROM blockchain_scan_locks WHERE network='TRC20'").get().owner,second);
});
test('mock confirmed USDT credit is exactly-once when cursor is replayed',async t=>{
 const {env,db}=fixture(),height=101,txid='e'.repeat(64);
 const block={blockID:hash(height),block_header:{raw_data:{number:height,parentHash:hash(100)}},transactions:[{txID:txid}]};
 const receipt={id:txid,blockNumber:height,receipt:{result:'SUCCESS'},log:[{
  address:'a614f803b6fd780986a42c78ec9c7f77e6ded13c',
  topics:['ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef','0'.repeat(24)+'1'.repeat(40),'0'.repeat(24)+'2'.repeat(40)],
  data:(1234567).toString(16).padStart(64,'0')
 }]};
 const [transfer]=extractUsdtTransfers(receipt,block);
 db.prepare("INSERT INTO users VALUES ('mock-user',0,0)").run();
 db.prepare("INSERT INTO receive_addresses_v2 VALUES ('USDT','TRC20',?,'mock-user')").run(transfer.to);
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old});
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.headers['x-token'],'fake-local-token');
  const method=url.split('/').at(-1);
  if(method==='getnowblock')return Response.json({block_header:{raw_data:{number:101}}});
  return Response.json(method==='getblockbynum'?block:[receipt]);
 };
 assert.equal((await syncTronDeposits(env,1)).credited,1);
 assert.equal(db.prepare("SELECT balance_units FROM users").get().balance_units,1234567);
 db.prepare('UPDATE blockchain_scan_cursors SET last_block=100,last_block_hash=?').run(hash(100));
 assert.equal((await syncTronDeposits(env,1)).duplicates,1);
 assert.equal(db.prepare("SELECT balance_units FROM users").get().balance_units,1234567);
 assert.equal(db.prepare("SELECT count(*) n FROM ledger").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM blockchain_deposits").get().n,1);
});

test('provider works with pre-2026-12-22 Worker redirect compatibility',async t=>{
 const {env}=fixture();env[TRON_REQUEST_BUDGET]={used:0};
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old});
 globalThis.fetch=async(url,options)=>{
  if(options.redirect==='error')throw new TypeError('unsupported redirect mode');
  assert.equal(options.redirect,'manual');
  assert.equal(options.headers['x-token'],'fake-local-token');
  return Response.json({ok:true});
 };
 assert.deepEqual(await tronRequest(env,'getnowblock'),{ok:true});
 assert.equal(env[TRON_REQUEST_BUDGET].used,1);
});
test('provider rejects redirect without forwarding credentials or following it',async t=>{
 const {env}=fixture();env[TRON_REQUEST_BUDGET]={used:0};
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old});
 let calls=0;
 globalThis.fetch=async(url,options)=>{
  calls++;
  assert.equal(options.redirect,'manual');
  assert.match(url,/^https:\/\/tron-mainnet\.core\.chainstack\.com\//);
  return new Response(null,{status:307,headers:{Location:'https://other.invalid/'}});
 };
 await assert.rejects(tronRequest(env,'getnowblock'),/TRON_REDIRECT_BLOCKED/);
 assert.equal(calls,1);
 assert.equal(env[TRON_REQUEST_BUDGET].used,1);
});

test('empty blocks never query the retired address list',async t=>{
 const {env,db}=fixture();
 t.after(()=>db.close());
 mockChain(t);
 const original=env.DB.prepare;
 let lookups=0;
 env.DB.prepare=(sql,...args)=>{
   if(/FROM receive_addresses\b/i.test(sql))lookups++;
   return original(sql,...args);
 };
 const result=await syncTronDeposits(env,6);
 assert.equal(result.blocks,6);
 assert.equal(lookups,0);
});

function queueHarness(t){
 const {db,env}=fixture();
 t.after(()=>db.close());
 const pending=[];
 env.TRON_SCAN_QUEUE={async send(body,options){pending.push({body,options})}};
 const cursor=()=>db.prepare("SELECT last_block FROM blockchain_scan_cursors WHERE network='TRC20'").get().last_block;
 const cron=()=>worker.scheduled({cron:'* * * * *'},env);
 async function consume(){
   const {body}=pending.shift();
   let acks=0;
   await worker.queue({messages:[{body,ack(){acks++}}]},env);
   assert.equal(acks,1);
 }
 return {db,env,pending,cursor,cron,consume};
}

test('scheduled scan covers 12 blocks, then at most three queues of six, without gaps',async t=>{
 const {pending,cron,consume,cursor}=queueHarness(t);
 mockChain(t,{confirmed:158});
 await cron();
 assert.equal(cursor(),112);
 for(let i=1;i<=3;i++){
   assert.equal(pending.length,1);
   assert.equal(pending[0].body.hops,i);
   await consume();
   assert.equal(cursor(),112+6*i);
 }
 assert.equal(pending.length,0);
 await cron();
 for(let i=0;i<3;i++)await consume();
 assert.equal(cursor(),158);
 assert.equal(pending.length,0);
});

test('twenty new blocks per scheduled tick clear without another queue chain',async t=>{
 const {pending,cron,consume,cursor}=queueHarness(t);
 for(let n=1;n<=5;n++){
   mockChain(t,{confirmed:100+20*n});
   await cron();
   await consume();
   await consume();
   assert.equal(cursor(),100+20*n);
   assert.equal(pending.length,0);
 }
});

test('lost queue delivery resumes from committed cursor on next scheduled tick',async t=>{
 const {pending,cron,consume,cursor}=queueHarness(t);
 mockChain(t,{confirmed:144});
 await cron();
 pending.shift();
 assert.equal(cursor(),112);
 await cron();
 assert.equal(cursor(),124);
 for(let i=0;i<3;i++)await consume();
 assert.equal(cursor(),142);
 await cron();
 assert.equal(cursor(),144);
 assert.equal(pending.length,0);
});
