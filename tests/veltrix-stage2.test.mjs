import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {audit,checks,treasuryCoverage,money} from '../scripts/veltrix-stage2.mjs';
import {PAYOUT,CONTRACT} from '../secure-wallet/payout-proof.mjs';

test('read-only financial audit detects inconsistent settlements and open jobs',t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`CREATE TABLE withdrawals(id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
 CREATE TABLE deposits(id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
 CREATE TABLE ledger(event_id TEXT,user_id TEXT,data_json TEXT);
 CREATE TABLE users(id TEXT PRIMARY KEY,balance_units INTEGER);
 CREATE TABLE receive_addresses_v2(network TEXT,wallet_fingerprint TEXT,derivation_index INTEGER);
 CREATE TABLE hd_wallet_state_v2(network TEXT,wallet_fingerprint TEXT,next_index INTEGER);`);
 for(const f of ['blockchain-d1','payout-outbox','payout-settlement'])
   db.exec(readFileSync('migrations/veltrix-'+f+'.sql','utf8'));
 const snapshot=()=>db.prepare(checks).get();
 db.exec(`INSERT INTO users VALUES('legacy',51000000);
 INSERT INTO ledger VALUES('deposit:old','legacy','{"type":"deposit_credit","amount":51,"amountUnits":51000000.0,"currency":"USDT"}');
 INSERT INTO deposits VALUES('old','legacy','{"amount":51,"status":"pending"}');`);
 assert.equal(snapshot().unclassified,1);
 db.exec("UPDATE deposits SET data_json=json_set(data_json,'$.status','approved')");
 assert.equal(snapshot().verified_legacy_manual,1);
 assert.equal(snapshot().manual_total,'51000000');
 assert.equal(snapshot().unmatched_accounts,0);
 assert.equal(treasuryCoverage(snapshot(),'0'),'SHORTFALL');
 db.exec("UPDATE deposits SET user_id='different'");
 assert.equal(snapshot().unclassified,1);
 db.exec("UPDATE deposits SET user_id='legacy'; UPDATE ledger SET data_json=json_set(data_json,'$.amountUnits',51000000.1)");
 assert.equal(snapshot().unclassified,1);
 db.exec('DELETE FROM users; DELETE FROM deposits; DELETE FROM ledger');
 assert.equal(snapshot().payout_guards,5);
 assert.equal(snapshot().bad_holds,0);
 assert.equal(treasuryCoverage(snapshot(),'0'),'NO LIABILITIES');
 db.exec("INSERT INTO users VALUES('u',100)");
 assert.equal(treasuryCoverage(snapshot(),'99'),'SHORTFALL');
 assert.equal(treasuryCoverage(snapshot(),'100'),'COVERED');
 db.exec(`INSERT INTO withdrawals VALUES('a','u','{"status":"approved","amountUnits":10,"address":"test"}');
 INSERT INTO blockchain_payout_jobs VALUES('b','test',10,'confirmed',lower(hex(zeroblob(32))),1,1);
 INSERT INTO receive_addresses_v2 VALUES('TRC20','x',1);`);
 assert.equal(snapshot().bad_holds,1);
 assert.equal(snapshot().held_units,'10');
 assert.equal(treasuryCoverage(snapshot(),'200'),'REVIEW');
 assert.equal(snapshot().approved_to_review,1);
 assert.equal(snapshot().bad_settlements,1);
 assert.equal(snapshot().bad_hd_rows,1);
 db.exec(`INSERT INTO ledger VALUES('withdrawal-hold:a','u','{"amountUnits":-10,"type":"withdrawal_hold"}');
 INSERT INTO blockchain_payout_jobs VALUES('a','test',10,'reserved',NULL,1,1);`);
 assert.equal(snapshot().bad_holds,0);
 assert.equal(snapshot().approved_to_review,0);
 assert.equal(snapshot().open_jobs,1);
});
test('treasury check uses the D1 address, rejects legacy, discloses no credentials',async()=>{
 const legacy=readFileSync('secure-wallet/payout-signer.mjs','utf8').match(/const PAYOUT = '([^']+)'/)[1];
 for(const address of [PAYOUT,legacy]){
   const logs=[];
   const pass=await audit({
     read:name=>name==='.env'?'CLOUDFLARE_API_TOKEN=private-test':JSON.stringify({address,network:'TRON',cipher:'aes-256-gcm',kdf:'scrypt'}),
     stat:()=>({mode:0o600,isFile:()=>true,size:500}),
     log:(...a)=>logs.push(a.join(' ')),
     send:async(url,opts)=>{
       if(url.endsWith('/getnowblock'))return Response.json({block_header:{raw_data:{number:115}}});
       assert.equal(JSON.parse(opts.body).sql,checks);
       return Response.json({success:true,result:[{success:true,results:[{invalid_balances:0,invalid_amounts:0,user_units:"1",held_units:"0",payout_guards:5,deposits_to_review:0,bad_holds:0,
         approved_to_review:0,open_jobs:0,bad_settlements:0,bad_hd_rows:0,cursor:110}]}]});
     },
     load:()=>class {
       trx={getBalance:async a=>{assert.equal(a,PAYOUT);return 100000000}};
       contract(){return {at:async c=>{assert.equal(c,CONTRACT);return {balanceOf:a=>{assert.equal(a,PAYOUT);return {call:async()=>1n}}}}}}
     }
   });
   assert.equal(pass,address===PAYOUT);
   assert.ok(logs.includes('Keystore address target '+(address===PAYOUT?'D1':'LEGACY SQLITE')));
   assert.ok(!logs.join('').includes(address));
   assert.doesNotMatch(logs.join(''),/private-test/);
 }
});
test('payout coverage includes pending holds once and preserves exact units above JS safe integer',()=>{
 const row={invalid_amounts:0,invalid_balances:0,bad_holds:0,approved_to_review:0,
   bad_settlements:0,open_jobs:0,user_units:'9007199254740992',held_units:'1'};
 assert.equal(treasuryCoverage(row,'9007199254740992'),'SHORTFALL');
 assert.equal(treasuryCoverage(row,'9007199254740993'),'COVERED');
 for(const key of ['invalid_amounts','invalid_balances','bad_holds','approved_to_review','bad_settlements','open_jobs']){
   assert.equal(treasuryCoverage({...row,[key]:1},'9007199254740994'),'REVIEW');
 }
 assert.equal(treasuryCoverage({...row,held_units:null},'1'),'REVIEW');
});
test('exact six-decimal display and separation of historical credits from liquid balances',()=>{
 assert.equal(money('9007199254740993'),'9007199254.740993');
 assert.equal(money(-1),'-0.000001');
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE deposits(id TEXT,user_id TEXT,data_json TEXT); CREATE TABLE ledger(user_id TEXT,data_json TEXT,event_id TEXT);
 CREATE TABLE users(id TEXT,balance_units INTEGER);
 INSERT INTO users VALUES('a',9),('b',2);
 INSERT INTO ledger(user_id,data_json) VALUES ('a','{"type":"deposit_credit","amountUnits":12,"currency":"USDT"}'),
 ('a','{"type":"withdrawal_hold","amountUnits":-3,"currency":"USDT"}'),
 ('b','{"type":"mission_reward","amountUnits":2,"currency":"USDT"}');`);
 const report=()=>db.prepare(checks.slice(0,checks.indexOf(' AS net_total,')+13)).get();
 const row=report();
 assert.equal(row.manual_total,'12');
 assert.equal(row.reward_total,'2');
 assert.equal(row.net_total,'11');
 assert.equal(row.unmatched_accounts,0);
 db.exec("UPDATE users SET balance_units=balance_units+1; INSERT INTO ledger(user_id,data_json) VALUES('unknown','{}')");
 assert.equal(report().unclassified,1);
 assert.equal(report().orphan_accounts,1);
 assert.equal(report().unmatched_accounts,2);
 db.close();
});
