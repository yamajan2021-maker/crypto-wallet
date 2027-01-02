import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {HDKey} from '@scure/bip32';
import {createHash,randomBytes} from 'node:crypto';
import {checkedReceiveAddress} from '../cloudflare/receive-guard.js';
import {deriveTronAddress} from '../server/hd-wallet/index.js';

function fixture(t){
 const xpub=HDKey.fromMasterSeed(randomBytes(32)).derive("m/44'/195'/0'/0").publicExtendedKey;
 const fp=createHash('sha256').update(xpub).digest('hex');
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES ('one'),('two')");
 for(const f of ['hd-wallet','address-version','blockchain-d1','hd-v2'])
   db.exec(readFileSync('migrations/veltrix-'+f+'.sql','utf8'));
 db.prepare("INSERT INTO hd_wallet_state_v2 VALUES('TRC20',?,1)").run(fp);
 db.prepare("INSERT INTO blockchain_scan_cursors VALUES('TRC20',100,?,?)").run('a'.repeat(64),Date.now());
 const header={number:140,timestamp:Date.now()};
 t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(url,'https://tron-mainnet.core.chainstack.com/walletsolidity/getnowblock');
   return Response.json({block_header:{raw_data:header}});
 });
 const env={CHAINSTACK_TRON_TOKEN:'local-test',DB:{prepare(sql){
   return {bind:(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>db.prepare(sql).run(...args)})};
 }}};
 return {db,header,xpub,fp,read:(id='one')=>checkedReceiveAddress(env,id,xpub,fp)};
}

test('at lag 40 two users receive distinct, repeatable HD addresses',async t=>{
 const {db,xpub,read}=fixture(t);
 const a=await read();
 assert.equal(a,deriveTronAddress(xpub,1));
 assert.equal(await read(),a);
 assert.equal(await read('two'),deriveTronAddress(xpub,2));
 assert.equal(db.prepare('SELECT next_index FROM hd_wallet_state_v2').get().next_index,3);
});

test('lag 41, future cursor and stale data fail before allocation',async t=>{
 const {db,read,header}=fixture(t);
 for(const number of [141,99,null]){
   header.number=number;
   await assert.rejects(read(),/SCANNER_NOT_CURRENT/);
 }
 header.number=101;
 header.timestamp=Date.now()-121000;
 await assert.rejects(read(),/SCANNER_NOT_CURRENT/);
 header.timestamp=Date.now();
 db.exec('UPDATE blockchain_scan_cursors SET updated_at=1');
 await assert.rejects(read(),/SCANNER_NOT_CURRENT/);
 assert.equal(db.prepare('SELECT next_index FROM hd_wallet_state_v2').get().next_index,1);
});

test('do not return previously issued addresses when scanner falls behind or binding mismatches',async t=>{
 const {db,xpub,read,header,fp}=fixture(t);
 await read();
 header.number=141;
 await assert.rejects(read(),/SCANNER_NOT_CURRENT/);
 header.number=110;
 db.exec('UPDATE hd_wallet_state_v2 SET next_index=3');
 db.prepare("INSERT INTO receive_addresses_v2 VALUES('two','USDT','TRC20',?,2,?,?)").run(deriveTronAddress(xpub,3),fp,Date.now());
 await assert.rejects(read('two'),/Stored HD address mismatch/);
});
