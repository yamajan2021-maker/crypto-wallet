import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {run,simulate} from '../scripts/veltrix-reverse-test.mjs';
function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,balance REAL,balance_units INTEGER);
 CREATE TABLE ledger(id TEXT PRIMARY KEY,event_id TEXT UNIQUE,user_id TEXT,data_json TEXT);
 CREATE TABLE deposits(id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
 CREATE TABLE blockchain_deposits(id TEXT);
 CREATE TABLE withdrawals(data_json TEXT);
 CREATE TABLE blockchain_payout_jobs(status TEXT);
 INSERT INTO users VALUES('test',51,51000000),('other',0,0);
 INSERT INTO deposits VALUES('a','test','{"amount":51,"status":"approved"}');
 INSERT INTO ledger VALUES('old','deposit:a','test','{"type":"deposit_credit","amountUnits":51000000.0,"amount":51,"currency":"USDT"}');`);
 db.exec(readFileSync('migrations/veltrix-units-guard.sql','utf8'));
 const api=async(route,{sql,params})=>{
   assert.equal(route,'query');
   return [{success:true,results:db.prepare(sql).all(...params)}];
 };
 return {db,api};
}
test('reverse one test credit, keep original and ignore rerun',async t=>{
 const {api,db}=fixture(t);
 const backup=async()=>simulate(fixture(t).db);
 await run(api,backup,()=>{});
 await run(api,()=>assert.fail(),()=>{});
 assert.equal(db.prepare('SELECT sum(balance_units) n FROM users').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM ledger').get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM ledger WHERE id='old'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'vx_once_%'").get().n,0);
});
for(const change of [
 "UPDATE users SET balance=1,balance_units=1000000 WHERE id='other'",
 "INSERT INTO blockchain_deposits VALUES('new')",
 "UPDATE deposits SET data_json='{}'",
 "INSERT INTO withdrawals VALUES('{\"status\":\"pending\"}')",
 "CREATE TRIGGER rollback_test BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop'); END"
]){
 test('no partial writes on drift or rollback: '+change.slice(0,26),async t=>{
  const {api,db}=fixture(t);
  await assert.rejects(run(api,async()=>{db.exec(change);return simulate(fixture(t).db)},()=>{}));
  assert.equal(db.prepare("SELECT balance_units n FROM users WHERE id='test'").get().n,51000000);
  assert.equal(db.prepare('SELECT count(*) n FROM ledger').get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'vx_once_%'").get().n,0);
 });
}
