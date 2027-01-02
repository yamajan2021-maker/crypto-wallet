// VELTRIX: local scanner regression checks. Run from project root with Node 24:
// node /path/to/veltrix-scanner-offline-check.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const realFetch=globalThis.fetch;
let confirmed=112, breakAt=null, missingReceiptsAt=null, requests=0, passed=0;
const hash=n=>n.toString(16).padStart(64,'0');
const db=new DatabaseSync(':memory:');
const migrations=['veltrix-hd-wallet','veltrix-address-version','veltrix-blockchain-d1','veltrix-scanner-lock','veltrix-legacy-watch','veltrix-hd-v2'];
function statement(sql,args=[]){
 return {
  bind:(...params)=>statement(sql,params),
  first:async()=>db.prepare(sql).get(...args)??null,
  all:async()=>({results:db.prepare(sql).all(...args)}),
  run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})
 };
}
const DB={prepare:statement,batch:async items=>{
 db.exec('BEGIN IMMEDIATE');
 try{const out=[];for(const item of items)out.push(await item.run());db.exec('COMMIT');return out;}
 catch(err){db.exec('ROLLBACK');throw err;}
}};
const env=Object.freeze({DB,CHAINSTACK_TRON_TOKEN:'synthetic-only',VELTRIX_SCANNER_DRY_RUN:'true',VELTRIX_CHAIN_CREDIT_ENABLED:'false',VELTRIX_DEPOSITS_ENABLED:'false'});
const height=()=>db.prepare("SELECT last_block FROM blockchain_scan_cursors WHERE network='TRC20'").get().last_block;
const reset=(n=100)=>{
 db.prepare("UPDATE blockchain_scan_cursors SET last_block=?, last_block_hash=? WHERE network='TRC20'").run(n,hash(n));
 db.exec('DELETE FROM blockchain_scan_locks');
 confirmed=112;breakAt=null;missingReceiptsAt=null;requests=0;
};
const unlocked=()=>assert.equal(db.prepare('SELECT COUNT(*) AS count FROM blockchain_scan_locks').get().count,0);
const noFunds=()=>{
 assert.equal(db.prepare('SELECT COUNT(*) AS count FROM blockchain_deposits').get().count,0);
 assert.equal(db.prepare('SELECT COUNT(*) AS count FROM ledger').get().count,0);
 assert.equal(db.prepare('SELECT balance_units FROM users').get().balance_units,0);
};
const pass=name=>{passed++;console.log('PASS:',name);};
try{
 // Intercept ALL fetch calls before importing scanner. Nothing reaches the network.
 globalThis.fetch=async (url,options)=>{
  assert.equal(new URL(url).hostname,'tron-mainnet.core.chainstack.com');
  assert.equal(options.headers['x-token'],'synthetic-only');
  requests++;
  const method=new URL(url).pathname.split('/').pop();
  const n=JSON.parse(options.body).num;
  if(method==='getnowblock')return Response.json({block_header:{raw_data:{number:confirmed}}});
  if(method==='getblockbynum')return Response.json({
   blockID:hash(n),block_header:{raw_data:{number:n,parentHash:hash(n===breakAt?n-2:n-1)}},
   transactions:n===missingReceiptsAt?[{txID:'a'.repeat(64)}]:[]
  });
  if(method==='gettransactioninfobyblocknum')return Response.json([]);
  throw Error('UNEXPECTED_NETWORK_REQUEST');
 };
 const {syncTronDeposits}=await import(pathToFileURL(resolve('cloudflare/tron-sync.js')).href);
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,balance REAL,balance_units INTEGER);CREATE TABLE ledger(id TEXT PRIMARY KEY,event_id TEXT UNIQUE,user_id TEXT,data_json TEXT);INSERT INTO users VALUES('synthetic',0,0)");
 for(const name of migrations) db.exec(readFileSync(resolve('migrations/'+name+'.sql'),'utf8'));
 db.prepare('INSERT INTO blockchain_scan_cursors VALUES(?,?,?,?)').run('TRC20',100,hash(100),Date.now());
 reset();
 let result=await syncTronDeposits(env,12);
 assert.equal(result.blocks,12);assert.equal(height(),112);assert.equal(result.more,false);assert.ok(result.dbOperations<=44);unlocked();noFunds();
 pass('12 confirmed empty blocks / cursor / DB budget / lock release');
 reset();confirmed=104;
 result=await syncTronDeposits(env,12);
 assert.equal(result.blocks,4);assert.equal(height(),104);assert.equal(result.more,false);unlocked();
 pass('Stops at confirmed chain height');
 reset();db.prepare('INSERT INTO blockchain_scan_locks VALUES(?,?,?)').run('TRC20','other-owner',Date.now()+60000);
 result=await syncTronDeposits(env,12);
 assert.equal(result.reason,'SCANNER_BUSY');assert.equal(height(),100);assert.equal(requests,0);
 assert.equal(db.prepare('SELECT owner FROM blockchain_scan_locks').get().owner,'other-owner');
 pass('Live scanner lock prevents a second scanner');
 reset();breakAt=103;
 await assert.rejects(syncTronDeposits(env,12),/BLOCK_CONTINUITY_ERROR/);
 assert.equal(height(),102);unlocked();
 breakAt=null;
 result=await syncTronDeposits(env,12);assert.equal(height(),112);assert.equal(result.blocks,10);unlocked();
 pass('Stops before broken parent and resumes from last valid block');
 reset();missingReceiptsAt=102;
 await assert.rejects(syncTronDeposits(env,12),/INCOMPLETE_RECEIPTS/);
 assert.equal(height(),101);unlocked();
 pass('Incomplete transaction receipts do not advance the cursor');
 reset();confirmed=99;
 await assert.rejects(syncTronDeposits(env,12),/CURSOR_AHEAD_OF_CHAIN/);assert.equal(height(),100);unlocked();
 pass('Cursor ahead of confirmed height is rejected');
 reset();await assert.rejects(syncTronDeposits({...env,VELTRIX_CHAIN_CREDIT_ENABLED:'true'},12),/UNSAFE_DRY_RUN_CONFIGURATION/);
 assert.equal(requests,0);unlocked();
 pass('Unsafe dry-run flags stop before any request');
 reset();await assert.rejects(syncTronDeposits(env,21),/INVALID_SYNC_LIMIT/);
 assert.equal(requests,0);unlocked();noFunds();
 pass('Out-of-range batch rejected and no real balance changed');
 console.log('TOTAL PASS:',passed,'| LIVE NETWORK CALLS: 0 | REAL FUNDS: 0 | NO DEPLOY');
}finally{
 globalThis.fetch=realFetch;
 db.close();
}
