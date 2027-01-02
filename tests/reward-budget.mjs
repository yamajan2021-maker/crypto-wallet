import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {readRewardBudget,rewardAvailable} from '../cloudflare/reward-budget.js';
import {beginMission,finishMission,readMissionRun} from '../cloudflare/mission-state.js';
const db=new DatabaseSync(':memory:');
const env={VELTRIX_FUNDED_REWARDS_ENABLED:'true'};
let count=0;
const pass=name=>{count++;console.log('PASS:',name);};
function prep(sql,args=[]){return {bind:(...a)=>prep(sql,a),first:async()=>db.prepare(sql).get(...args)??null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}}),execute:()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})}}
const DB={prepare:prep,batch:async list=>{
 db.exec('BEGIN IMMEDIATE');
 try{const result=list.map(s=>s.execute());db.exec('COMMIT');return result;}
 catch(err){db.exec('ROLLBACK');throw err;}
}};
const budget=()=>db.prepare('SELECT available_units FROM company_reward_budget WHERE id=1').get().available_units;
const balance=id=>db.prepare('SELECT balance_units FROM users WHERE id=?').get(id).balance_units;
const ledger=()=>db.prepare('SELECT COUNT(*) n FROM ledger').get().n;
const raw=(type,amountUnits)=>JSON.stringify({type,amountUnits,amount:amountUnits/1000000});
const add=(id,event,type,amountUnits)=>db.prepare('INSERT INTO ledger VALUES(?,?,?,?)').run(id,event,'a',raw(type,amountUnits));
try{
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,balance REAL,balance_units INTEGER,mission_starts TEXT DEFAULT '{}',extra_json TEXT DEFAULT '{}');CREATE TABLE missions(id TEXT PRIMARY KEY,data_json TEXT);CREATE TABLE ledger(id TEXT PRIMARY KEY,event_id TEXT UNIQUE,user_id TEXT,data_json TEXT);INSERT INTO users(id,balance,balance_units) VALUES('a',0,0),('b',0,0)");
 db.exec(readFileSync('migrations/veltrix-units-guard.sql','utf8'));
 assert.equal(await readRewardBudget(DB,env),0);
 pass('Missing migration fails closed');
 db.exec(readFileSync('migrations/veltrix-reward-budget.sql','utf8'));
 assert.equal(await readRewardBudget(DB,env),0);
 assert.equal(budget(),0);
 assert.throws(()=>add('r1','referral:x','referral_reward',1000000),/REWARD_BUDGET_UNAVAILABLE/);
 assert.equal(ledger(),0);
 pass('Default disabled / empty budget blocks direct reward ledger insertion');
 db.exec("UPDATE company_reward_budget SET available_units=3000000,enabled=1,funding_reference='in-memory-test-fixture' WHERE id=1");
 assert.equal(await readRewardBudget(DB,{VELTRIX_FUNDED_REWARDS_ENABLED:'false'}),0);
 assert.equal(await readRewardBudget(DB,env),3000000);
 assert.equal(rewardAvailable(3000000,3),true);
 assert.equal(rewardAvailable(3000000,3.000001),false);
 assert.equal(rewardAvailable(3000000,-1),false);
 pass('Server switch and exact integer budget both required by API');
 const mission={id:'mission_test',title:'Test',durationSeconds:5,reward:2,active:true};
 const rawMission=JSON.stringify(mission);
 db.prepare('INSERT INTO missions VALUES(?,?)').run(mission.id,rawMission);
 for(const id of ['a','b'])await beginMission(DB,id,mission,'start_'+id,100000);
 function ready(id){return readMissionRun(JSON.parse(db.prepare('SELECT mission_starts FROM users WHERE id=?').get(id).mission_starts),mission,105000)}
 const result=await Promise.all(['a','b'].map(id=>finishMission(DB,id,mission,rawMission,ready(id),'start_'+id,'entry_'+id,105000)));
 assert.equal(result.filter(x=>x.paid).length,1);
 assert.equal(balance('a')+balance('b'),2000000);
 assert.equal(budget(),1000000);
 assert.equal(ledger(),1);
 pass('Concurrent distinct claims cannot overspend shared budget');
 assert.throws(()=>add('r2','referral:y','referral_reward',1000001),/REWARD_BUDGET_UNAVAILABLE/);
 assert.equal(budget(),1000000);
 pass('One-unit-over-budget rejected');
 db.exec('BEGIN IMMEDIATE');
 add('r3','referral:z','referral_reward',1000000);
 assert.equal(budget(),0);
 db.exec('ROLLBACK');
 assert.equal(budget(),1000000);
 assert.equal(ledger(),1);
 pass('Transaction rollback restores budget and ledger together');
 assert.throws(()=>db.exec("UPDATE ledger SET data_json='{}' WHERE id LIKE 'entry_%'"),/REWARD_LEDGER_IMMUTABLE/);
 assert.throws(()=>db.exec("DELETE FROM ledger WHERE id LIKE 'entry_%'"),/REWARD_LEDGER_IMMUTABLE/);
 pass('Reward ledger is append-only');
 // Existing withdrawal holds and refunds are independent of reward capacity.
 db.exec("UPDATE company_reward_budget SET enabled=0 WHERE id=1");
 add('w1','withdrawal-hold:test','withdrawal_hold',-1000000);
 add('w2','withdrawal-refund:test','withdrawal_refund',1000000);
 assert.equal(budget(),1000000);
 assert.equal(ledger(),3);
 pass('Paused rewards never block withdrawal hold/refund ledger events');
 console.log('TOTAL PASS:',count,'| DATABASE: IN MEMORY | NO DEPLOY | NO REAL FUNDS');
}finally{db.close()}
