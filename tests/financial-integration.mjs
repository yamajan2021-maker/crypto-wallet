import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

await build({
  entryPoints: ['cloudflare/worker.js'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  external: ['node:*'],
  outfile: 'backups/financial-test-worker.mjs'
});

const { default: worker } = await import(
  '../backups/financial-test-worker.mjs'
);

const db = new DatabaseSync(':memory:');

db.exec(`
CREATE TABLE users (
 id TEXT PRIMARY KEY,
 name TEXT,
 email TEXT,
 password_hash TEXT,
 kyc_status TEXT,
 balance REAL DEFAULT 0,
 balance_units INTEGER DEFAULT 0,
 referral_code TEXT,
 referred_by TEXT,
 profile_photo TEXT DEFAULT '',
 mission_starts TEXT DEFAULT '{}',
 created_at TEXT,
 extra_json TEXT DEFAULT '{}'
);
CREATE TABLE missions (id TEXT PRIMARY KEY,data_json TEXT);
CREATE TABLE kyc_submissions (id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
CREATE TABLE app_settings (
 setting_key TEXT PRIMARY KEY,
 setting_value TEXT
);
CREATE TABLE deposits (
 id TEXT PRIMARY KEY,
 user_id TEXT,
 data_json TEXT
);
CREATE TABLE withdrawals (
 id TEXT PRIMARY KEY,
 user_id TEXT,
 data_json TEXT
);
CREATE TABLE ledger (
 id TEXT PRIMARY KEY,
 event_id TEXT UNIQUE,
 user_id TEXT,
 data_json TEXT
);
`);

db.exec(readFileSync(
 'migrations/veltrix-units-guard.sql','utf8'
));

db.exec(readFileSync('migrations/veltrix-payout-outbox.sql','utf8'));
db.exec(readFileSync('migrations/veltrix-blockchain-d1.sql','utf8'));
db.exec(readFileSync('migrations/veltrix-reward-budget.sql','utf8'));

db.exec(`
INSERT INTO users
(id,name,email,password_hash,kyc_status,balance,balance_units)
VALUES
('test-user','Test User','test@example.invalid',
'fake','verified',0,0);
`);

function prepare(sql,args=[]) {
 return {
  bind: (...values) => prepare(sql,values),
  first: async () => db.prepare(sql).get(...args) ?? null,
  all: async () => ({
   results: db.prepare(sql).all(...args)
  }),
  run: async () => ({
   success:true,
   meta:{changes:Number(db.prepare(sql).run(...args).changes)}
  }),
  execute: () => ({
   success:true,
   meta:{changes:Number(db.prepare(sql).run(...args).changes)}
  })
 };
}

const DB = {
 prepare,
 batch: async statements => {
  db.exec('BEGIN IMMEDIATE');
  try {
   const results=statements.map(s=>s.execute());
   db.exec('COMMIT');
   return results;
  } catch(e) {
   db.exec('ROLLBACK');
   throw e;
  }
 }
};

const secret='local-financial-test-only-secret';

function token(payload) {
 const encode=x=>Buffer.from(JSON.stringify(x))
  .toString('base64url');

 const data=encode({alg:'HS256',typ:'JWT'})+'.'+
 encode({
  ...payload,
  iss:'crypto-wallet-api',
  iat:Math.floor(Date.now()/1000),
  exp:Math.floor(Date.now()/1000)+3600
 });

 return data+'.'+createHmac('sha256',secret)
  .update(data).digest('base64url');
}

const user=token({
 sub:'test-user',role:'user',sv:0
});

const admin=token({
 sub:'admin',role:'admin',av:'initial'
});

const env={
 DB,
 JWT_SECRET:secret,
 VELTRIX_MAINTENANCE_MODE:'false',
 VELTRIX_CHAIN_CREDIT_ENABLED:'false',
 VELTRIX_DEPOSITS_ENABLED:'false',
 VELTRIX_MANUAL_DEPOSITS_ENABLED:'true', // isolated legacy-flow test only
 AUTH_LIMITER:{
  limit:async()=>({success:true})
 }
};

async function post(path,body,auth=user) {
 const response=await worker.fetch(
  new Request('https://test.invalid'+path,{
   method:'POST',
   headers:{
    'Content-Type':'application/json',
    Authorization:'Bearer '+auth
   },
   body:JSON.stringify(body)
  }),
  env,
  {waitUntil:()=>{}}
 );

 return {
  status:response.status,
  data:await response.json()
 };
}

const balance=()=>db.prepare(
 "SELECT balance_units FROM users WHERE id='test-user'"
).get().balance_units;

let passed=0;

function check(name,condition) {
 assert.ok(condition,name);
 passed++;
 console.log('PASS:',name);
}

env.VELTRIX_MANUAL_DEPOSITS_ENABLED='false';
const manualBlocked=await post('/api/deposits',{amount:'100',method:'Test',network:'TRC20',reference:'TEST-BLOCK'});
check('Production manual deposits fail closed',manualBlocked.status===503);
env.VELTRIX_MANUAL_DEPOSITS_ENABLED='true';

const d=await post('/api/deposits',{
 amount:'100.123456',
 method:'Test',
 network:'TRC20',
 reference:'TEST-001'
});

console.log('Deposit response:',d.status);
check('Deposit request',d.status===201);

const dp=d.data.deposit.id;

const approval=await post(
 '/api/admin/deposits/'+dp+'/review',
 {action:'approve'},admin
);

check('Deposit approval',approval.status===200);
check('Exact deposit balance',balance()===100123456);

await post('/api/admin/deposits/'+dp+'/review',
 {action:'approve'},admin);

check('No duplicate deposit credit',balance()===100123456);

const request={
 amount:'25.123456',
 network:'TRC20',
 address:'TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz',
 requestId:'test-withdrawal-0001'
};

const w=await post('/api/withdrawals',request);

check('Withdrawal created',w.status===201);
check('Exact withdrawal balance',balance()===75000000);

const repeated=await post('/api/withdrawals',request);

check('Duplicate withdrawal safe',
 repeated.status===200 && balance()===75000000);

const excessive=await post('/api/withdrawals',{
 ...request,
 amount:'1000',
 requestId:'test-withdrawal-0002'
});

check('Insufficient balance blocked',
 excessive.status===409 && balance()===75000000);

const wd=w.data.withdrawal.id;

const refund=await post(
 '/api/admin/withdrawals/'+wd+'/review',
 {action:'reject'},admin
);

check('Withdrawal rejected',refund.status===200);
check('Exact refund',balance()===100123456);

await post('/api/admin/withdrawals/'+wd+'/review',
 {action:'reject'},admin);

check('No duplicate refund',balance()===100123456);

const ledger=db.prepare(`
 SELECT COUNT(*) AS n,
 SUM(json_extract(data_json,'$.amountUnits')) AS total
 FROM ledger
`).get();

check('Ledger records',ledger.n===3);
check('Ledger reconciliation',ledger.total===balance());

check('Database integrity',
 db.prepare('PRAGMA integrity_check').get().integrity_check==='ok');

const ready=await post('/api/withdrawals',{
 ...request,amount:'1.123456',requestId:'test-payout-0003'
});
check('Payout withdrawal created',ready.status===201);
const readyId=ready.data.withdrawal.id;
const held=balance();
const accepted=await post('/api/admin/withdrawals/'+readyId+'/review',{action:'approve'},admin);
check('D1 payout approval',accepted.status===200);
const job=db.prepare('SELECT * FROM blockchain_payout_jobs WHERE withdrawal_id=?').get(readyId);
check('Reserved exact amount and recipient',job.status==='reserved'&&job.amount_units===1123456&&job.recipient===request.address&&job.txid===null);
check('Approval does not debit twice',balance()===held);
await post('/api/admin/withdrawals/'+readyId+'/review',{action:'approve'},admin);
await post('/api/admin/withdrawals/'+readyId+'/review',{action:'reject'},admin);
check('Approved payout cannot be duplicated or refunded',balance()===held&&db.prepare('SELECT COUNT(*) n FROM blockchain_payout_jobs').get().n===1);
const pendingManual=await post('/api/deposits',{amount:'2',method:'Test',network:'TRC20',reference:'BLOCK-APPROVAL'});
check('Manual test request created',pendingManual.status===201);
env.VELTRIX_MANUAL_DEPOSITS_ENABLED='false';
const blockedApproval=await post('/api/admin/deposits/'+pendingManual.data.deposit.id+'/review',{action:'approve'},admin);
check('Manual approval blocked in pilot mode',blockedApproval.status===409&&balance()===held);
const syntheticTx='a'.repeat(64);
db.prepare("INSERT INTO blockchain_deposits (id,user_id,asset,network,tx_hash,event_index,token_contract,from_address,to_address,amount_raw,decimals,block_number,block_hash,status,detected_at,confirmed_at,credited_at) VALUES (?,?,'USDT','TRC20',?,0,?,?,?,'1234567',6,1,?,'credited',?,?,?)")
 .run('synthetic-history','test-user',syntheticTx,'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',request.address,request.address,'b'.repeat(64),Date.now(),Date.now(),Date.now());
const historyResponse=await worker.fetch(new Request('https://test.invalid/api/deposits',{headers:{Authorization:'Bearer '+user}}),env,{waitUntil:()=>{}});
const history=await historyResponse.json();
check('Confirmed blockchain deposit appears in user history',historyResponse.status===200&&history.deposits.some(x=>x.id==='synthetic-history'&&x.amount===1.234567&&x.status==='completed'&&x.txid===syntheticTx));
check('History is read only',balance()===held);

const missionCreate=await post('/api/admin/missions',{title:'Test mission',videoUrl:'https://example.invalid/video',reward:2.000001,durationSeconds:5,active:true},admin);
check('Admin mission creation',missionCreate.status===201);
const mid=missionCreate.data.mission.id;
const pausedMission=await post('/api/missions/'+mid+'/start',{});
check('Unfunded mission cannot start',pausedMission.status===503&&balance()===held);
db.exec("UPDATE company_reward_budget SET available_units=3000000,enabled=1,funding_reference='mock-test-only' WHERE id=1");
env.VELTRIX_FUNDED_REWARDS_ENABLED='true';
const run=await post('/api/missions/'+mid+'/start',{});
check('Mission started',run.status===200&&!!run.data.startId);
const early=await post('/api/missions/'+mid+'/complete',{startId:run.data.startId});
check('Early mission claim blocked',early.status===400&&balance()===held);
const again=await post('/api/missions/'+mid+'/start',{});
check('Repeated start preserves progress',again.status===200&&again.data.startId===run.data.startId);
const listed=await worker.fetch(new Request('https://test.invalid/api/missions',{headers:{Authorization:'Bearer '+user}}),env,{waitUntil(){}});
check('Mission progress survives refresh',(await listed.json()).missions.some(m=>m.id===mid&&m.startId===run.data.startId));
const starts=JSON.parse(db.prepare("SELECT mission_starts FROM users WHERE id='test-user'").get().mission_starts);
starts[mid].startedAt=Date.now()-6000;
db.prepare("UPDATE users SET mission_starts=? WHERE id='test-user'").run(JSON.stringify(starts));
const missionPaid=await post('/api/missions/'+mid+'/complete',{startId:run.data.startId});
check('Mission pays exact units once',missionPaid.status===200&&balance()===held+2000001);
check('Company allocation consumed exactly once',db.prepare('SELECT available_units FROM company_reward_budget').get().available_units===999999);
const dupMission=await post('/api/missions/'+mid+'/complete',{startId:run.data.startId});
check('Duplicate mission payout blocked',dupMission.status===409&&balance()===held+2000001);
const edit=await worker.fetch(new Request('https://test.invalid/api/admin/missions/'+mid,{method:'PATCH',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({active:false})}),env,{waitUntil(){}});
check('Admin mission deactivation',edit.status===200);
const invalidLink=await post('/api/admin/missions',{title:'bad',videoUrl:'javascript:alert(1)',reward:1,durationSeconds:5},admin);
check('Unsafe mission URL blocked',invalidLink.status===400);


// Direct, company-funded referral reward. All balances and funding below are
// strictly in-memory fixtures. No deposits, real identity documents, or RPC calls.
const referralBalanceBefore=balance();
const getReferral=async()=>worker.fetch(new Request('https://test.invalid/api/referral',{headers:{Authorization:'Bearer '+user}}),env,{waitUntil(){}}).then(x=>x.json());
const addInvited=(id,referrer)=>{
 db.prepare("INSERT INTO users(id,name,email,password_hash,kyc_status,balance,balance_units,referred_by) VALUES(?,?,?,'fake','pending',0,0,?)").run(id,id,id+'@example.invalid',referrer);
 db.prepare("INSERT INTO kyc_submissions VALUES(?,?,?)").run('kyc_'+id,id,JSON.stringify({id:'kyc_'+id,userId:id,status:'pending'}));
};
db.prepare("INSERT INTO users(id,name,email,password_hash,kyc_status,balance,balance_units) VALUES('grandparent','Grandparent','grandparent@example.invalid','fake','verified',0,0)").run();
db.prepare("UPDATE users SET referred_by='grandparent' WHERE id='test-user'").run();
addInvited('invitee_a','test-user');
addInvited('invitee_b','test-user');
db.exec("UPDATE company_reward_budget SET available_units=50000000,enabled=1,funding_reference='mock-referral-budget-only' WHERE id=1");
const fundedReferral=await getReferral();
check('Direct reward proposal is exactly 50 USDT',fundedReferral.reward===50&&fundedReferral.rewardAvailable===true);
const referralApproval=await post('/api/admin/kyc/kyc_invitee_a/review',{action:'approve'},admin);
check('Funded direct referral paid once after KYC without deposit',referralApproval.status===200&&balance()===referralBalanceBefore+50000000);
check('Exactly 50 USDT debited from company allocation',db.prepare('SELECT available_units FROM company_reward_budget').get().available_units===0);
check('No deposit gate or second-tier referral reward',db.prepare("SELECT balance_units FROM users WHERE id='invitee_a'").get().balance_units===0&&db.prepare("SELECT balance_units FROM users WHERE id='grandparent'").get().balance_units===0);
const referralDup=await post('/api/admin/kyc/kyc_invitee_a/review',{action:'approve'},admin);
check('Duplicate KYC cannot create second referral reward',referralDup.status===404&&db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE event_id='referral:invitee_a'").get().n===1&&balance()===referralBalanceBefore+50000000);
const emptyBudgetApproval=await post('/api/admin/kyc/kyc_invitee_b/review',{action:'approve'},admin);
check('Identity verification still works with empty reward budget',emptyBudgetApproval.status===200&&db.prepare("SELECT kyc_status FROM users WHERE id='invitee_b'").get().kyc_status==='verified'&&balance()===referralBalanceBefore+50000000);
const unavailableReferral=await getReferral();
check('Empty budget hides reward promise and shows verified referral count',unavailableReferral.reward===null&&unavailableReferral.rewardAvailable===false&&unavailableReferral.verifiedInvited===2);

db.close();

console.log('========================');
console.log('TOTAL PASS:',passed);
console.log('REAL FUNDS USED: ZERO');
console.log('LIVE DATABASE UNCHANGED');
