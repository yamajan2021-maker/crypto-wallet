import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import jwt from 'jsonwebtoken';
import worker from '../cloudflare/worker.js';
import {clearSettledRequest} from '../src/withdrawal-retry.js';

const order={requestId:'offline-test-only-0001',amount:1.25,network:'TRC20',
  address:'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb'};
function setup(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(`
 CREATE TABLE users(id TEXT PRIMARY KEY,kyc_status TEXT,balance_units INTEGER,balance REAL,extra_json TEXT);
 CREATE TABLE withdrawals(id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
 CREATE TABLE ledger(id TEXT PRIMARY KEY,event_id TEXT UNIQUE,user_id TEXT,data_json TEXT);
 CREATE TABLE blockchain_payout_jobs(withdrawal_id TEXT PRIMARY KEY,recipient TEXT NOT NULL,
   amount_units INTEGER,status TEXT,txid TEXT,created_at INTEGER,updated_at INTEGER);
 CREATE TABLE app_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT);
 INSERT INTO users VALUES ('test-user','verified',2000000,2,'{}');
 `);
 function prepare(sql,values=[]){
   const stmt=db.prepare(sql);
   return {bind:(...args)=>prepare(sql,args),first:()=>stmt.get(...values)??null,
     all:()=>({results:stmt.all(...values)}),run:()=>({meta:stmt.run(...values)})};
 }
 const env={JWT_SECRET:crypto.randomUUID(),DB:{prepare,batch:statements=>{
   db.exec('BEGIN IMMEDIATE');
   try{const results=statements.map(s=>s.run());db.exec('COMMIT');return results}
   catch(err){db.exec('ROLLBACK');throw err}
 }},VELTRIX_SCANNER_DRY_RUN:'false',VELTRIX_CHAIN_CREDIT_ENABLED:'true',
 VELTRIX_MAINTENANCE_MODE:'false',VELTRIX_DEPOSITS_ENABLED:'true',VELTRIX_PUBLIC_DEPOSITS_READY:'true'};
 async function call(path,body,role='user'){
   const token=jwt.sign({sub:'test-user',role,av:'initial'},env.JWT_SECRET,
     {issuer:'crypto-wallet-api',expiresIn:90});
   const res=await worker.fetch(new Request('https://local.invalid/api/'+path,{
     method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:body?JSON.stringify(body):undefined}),env,{});
   return {status:res.status,data:await res.json(),headers:res.headers};
 }
 const withdraw=(overrides={})=>call('withdrawals',{...order,...overrides});
 const review=action=>call('admin/withdrawals/'+db.prepare('SELECT id FROM withdrawals').get().id+'/review',{action},'admin');
 const balance=()=>db.prepare('SELECT balance_units FROM users').get().balance_units;
 return {db,env,call,withdraw,review,balance};
}

test('pause, missing pause flag, or invalid wallet never advertise a public address',async t=>{
 const {env,call}=setup(t);
 for(const pause of [undefined,'true','false']){
   env.VELTRIX_DEPOSITS_PAUSED=pause;
   const h=await call('health');
   assert.equal(h.status,200);
   assert.equal(h.headers.get('cache-control'),'no-store');
   assert.equal(h.data.financialBatch,12);
   assert.equal(h.data.financialQueueBatch,6);
   assert.equal(h.data.publicDeposits,false);
   assert.equal(h.data.depositsPaused,pause!=='false');
   assert.equal((await call('wallet/receive-address')).status,503);
 }
 env.VELTRIX_MAINTENANCE_MODE='true';
 assert.equal((await call('health')).status,503);
});
test('withdrawal replay, conflict and refund preserve balance',async t=>{
 const {db,withdraw,review,balance}=setup(t);
 assert.equal((await withdraw()).status,201);
 assert.equal((await withdraw()).data.duplicate,true);
 assert.equal((await withdraw({amount:1})).status,409);
 assert.equal(balance(),750000);
 assert.equal((await review('reject')).status,200);
 assert.equal((await review('reject')).status,404);
 assert.equal(balance(),2000000);
 assert.equal(db.prepare('SELECT count(*) n FROM ledger').get().n,2);
});
test('approval reserves once, does not broadcast or refund',async t=>{
 const {db,withdraw,review,balance}=setup(t);
 await withdraw();
 assert.equal((await review('approve')).status,200);
 assert.equal((await review('approve')).status,404);
 assert.equal((await review('reject')).status,404);
 assert.equal(balance(),750000);
 const job=db.prepare('SELECT * FROM blockchain_payout_jobs').get();
 assert.equal(job.status,'reserved');
 assert.equal(job.amount_units,1250000);
 assert.equal(job.txid,null);
});
for(const corruption of ['missing','wrong amount','wrong user','prior refund','outbox','overflow']){
 test('do not refund on '+corruption,async t=>{
   const {db,withdraw,review,balance}=setup(t);
   await withdraw();
   db.exec({
    missing:'DELETE FROM ledger',
    'wrong amount':"UPDATE ledger SET data_json=json_set(data_json,'$.amountUnits',-1)",
    'wrong user':"UPDATE ledger SET user_id='other'",
    'prior refund':"INSERT INTO ledger SELECT 'old','withdrawal-refund:'||id,user_id,'{}' FROM withdrawals",
    outbox:"INSERT INTO blockchain_payout_jobs(withdrawal_id,recipient) SELECT id,'pending' FROM withdrawals",
    overflow:"UPDATE users SET balance_units=9007199254740991"
   }[corruption]);
   const before=balance();
   assert.equal((await review('reject')).status,409);
   assert.equal(balance(),before);
   assert.equal(JSON.parse(db.prepare('SELECT data_json FROM withdrawals').get().data_json).status,'pending');
 });
}
test('block after hold prevents payout reservation',async t=>{
 const {db,withdraw,review}=setup(t);
 await withdraw();
 db.exec(`UPDATE users SET extra_json='{"status":"blocked"}'`);
 assert.equal((await review('approve')).status,409);
 assert.equal(db.prepare('SELECT count(*) n FROM blockchain_payout_jobs').get().n,0);
});
test('invalid amounts, network, address, KYC and insufficient balance',async t=>{
 const {db,withdraw,balance}=setup(t);
 for(const amount of [0,-1,true,[1],'1e0','0.0000001','0x10',0.0000001]){
   assert.equal((await withdraw({amount})).status,400);
 }
 assert.equal((await withdraw({network:'ERC20'})).status,400);
 assert.equal((await withdraw({address:'bad'})).status,400);
 assert.equal((await withdraw({amount:3})).data.code,'WITHDRAWAL_NOT_CREATED');
 db.exec("UPDATE users SET kyc_status='pending'");
 assert.equal((await withdraw()).status,403);
 assert.equal(balance(),2000000);
});
test('ambiguous replies and newer request IDs stay available for reconciliation',()=>{
 let item='{"requestId":"current"}';
 const storage={getItem:()=>item,removeItem:()=>{item=null}};
 for(const error of [{status:409},{status:500},new Error('network'),{status:403}]){
   assert.equal(clearSettledRequest(storage,'key','current',error),false);
 }
 assert.equal(clearSettledRequest(storage,'key','obsolete'),false);
 assert.equal(clearSettledRequest(storage,'key','current',{status:409,code:'WITHDRAWAL_NOT_CREATED'}),true);
 assert.equal(item,null);
});

test('registration, one-use email code, login and private KYC upload with fake email and storage',async t=>{
 const {db,env}=setup(t);
 db.exec(`
 DROP TABLE users;
 CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT UNIQUE,password_hash TEXT,kyc_status TEXT,
 balance REAL,balance_units INTEGER,referral_code TEXT,referred_by TEXT,profile_photo TEXT,mission_starts TEXT,
 created_at TEXT,extra_json TEXT);
 CREATE TABLE pending_registrations(email TEXT PRIMARY KEY,payload_json TEXT,code_hash TEXT,
 expires_at INTEGER,attempts INTEGER,created_at INTEGER);
 CREATE TABLE kyc_submissions(id TEXT PRIMARY KEY,user_id TEXT,data_json TEXT);
 `);
 const inbox=[],objects=new Map(),tasks=[];
 env.AUTH_LIMITER={limit:async()=>({success:true})};
 env.BREVO_API_KEY='offline';
 env.KYC_STORAGE={
   async put(k,stream){objects.set(k,await new Response(stream).arrayBuffer())},
   async get(k){return objects.has(k)?{body:objects.get(k),httpMetadata:{contentType:'image/png'}}:null},
   async delete(k){objects.delete(k)}
 };
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   assert.equal(url,'https://api.brevo.com/v3/smtp/email');
   inbox.push(JSON.parse(options.body));
   return Response.json({messageId:'local'});
 });
 async function post(path,body,token=''){
   const req=new Request('https://local.invalid/api/'+path,{method:'POST',
     headers:{Authorization:'Bearer '+token},body:body instanceof FormData?body:JSON.stringify(body)});
   return worker.fetch(req,env,{waitUntil:task=>tasks.push(task)});
 }
 const email='registration@example.invalid',password=crypto.randomUUID();
 const signup={name:'Test',surname:'Account',country:'US',province:'California',mobile:'+12025550123',email,password};
 assert.equal((await post('register',signup)).status,200);
 assert.equal((await post('register',signup)).status,429);
 assert.equal(inbox.length,1);
 db.exec('UPDATE pending_registrations SET created_at=0,expires_at=0');
 const expired=inbox[0].textContent.match(/Verification code: (\d{6})/)[1];
 assert.equal((await post('register/verify',{email,code:expired})).status,400);
 assert.equal((await post('register',signup)).status,200);
 const code=inbox[1].textContent.match(/Verification code: (\d{6})/)[1];
 const wrong=code==='123456'?'654321':'123456';
 assert.equal((await post('register/verify',{email,code:wrong})).status,400);
 for(let i=1;i<5;i++)
   assert.equal((await post('register/verify',{email,code:wrong})).status,400);
 assert.equal((await post('register/verify',{email,code})).status,400);
 assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
 db.exec('UPDATE pending_registrations SET created_at=0');
 assert.equal((await post('register',signup)).status,200);
 const latest=inbox.at(-1).textContent.match(/Verification code: (\d{6})/)[1];
 const verified=await post('register/verify',{email,code:latest});
 assert.equal(verified.status,201);
 assert.equal((await post('register/verify',{email,code:latest})).status,400);
 const login=await post('login',{email,password});
 assert.equal(login.status,200);
 const {token,user}=await login.json();
 assert.equal(user.passwordHash,undefined);
 assert.equal(user.balance,0);
 assert.equal((await post('kyc',new FormData(),token)).status,400);
 const data=new FormData();
 for(const [k,v] of Object.entries({fullName:'Test Account',country:'US',documentType:'id',documentNumber:'SAMPLE'}))data.set(k,v);
 const sample=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],{type:'image/png'});
 for(const key of ['selfie','documentFront','documentBack'])data.set(key,sample,'test.png');
 const put=env.KYC_STORAGE.put;
 env.KYC_STORAGE.put=async(k,stream)=>{
   if(k.endsWith('/documentFront'))throw Error('simulated storage outage');
   return put(k,stream);
 };
 assert.equal((await post('kyc',data,token)).status,503);
 assert.equal(objects.size,0);
 assert.equal(db.prepare('SELECT kyc_status FROM users').get().kyc_status,'not_verified');
 env.KYC_STORAGE.put=put;
 assert.equal((await post('kyc',data,token)).status,201);
 assert.equal((await post('kyc',data,token)).status,409);
 assert.equal(objects.size,3);
 assert.equal(db.prepare('SELECT kyc_status FROM users').get().kyc_status,'pending');
 const admin=jwt.sign({role:'admin',av:'initial',sub:'admin'},env.JWT_SECRET,{issuer:'crypto-wallet-api',expiresIn:90});
 const get=(path,bearer)=>worker.fetch(new Request('https://local.invalid/api/'+path,{
   headers:{Authorization:'Bearer '+bearer}
 }),env,{waitUntil:task=>tasks.push(task)});
 const profile=async()=> (await (await get('me',token)).json()).user;
 const list=async()=> (await (await get('admin/kyc',admin)).json()).submissions;
 const first=(await list())[0];
 const photo='admin/kyc/'+first.id+'/photo/selfie';
 assert.equal((await get(photo,token)).status,401);
 const image=await get(photo,admin);
 assert.equal(image.status,200);
 assert.match(image.headers.get('cache-control'),/no-store/);
 assert.deepEqual(await image.arrayBuffer(),await sample.arrayBuffer());
 const review='admin/kyc/'+first.id+'/review';
 assert.equal((await post(review,{action:'reject',reason:'x'.repeat(501)},admin)).status,400);
 const reason='Please upload a clearer front image.';
 assert.equal((await post(review,{action:'reject',reason},admin)).status,200);
 assert.equal((await profile()).kycRejectReason,reason);
 assert.equal((await post(review,{action:'approve'},admin)).status,404);
 data.set('documentType','passport');
 data.delete('documentBack');
 assert.equal((await post('kyc',data,token)).status,201);
 const second=(await list()).find(r=>r.status==='pending');
 assert.ok(second&&second.id!==first.id);
 const approval='admin/kyc/'+second.id+'/review';
 assert.equal((await post(approval,{action:'approve'},admin)).status,200);
 const verifiedProfile=await profile();
 assert.equal(verifiedProfile.kycStatus,'verified');
 assert.equal(verifiedProfile.kycRejectReason,'');
 assert.equal(verifiedProfile.verifiedName,'Test Account');
 assert.equal((await post(approval,{action:'reject'},admin)).status,404);
 assert.equal((await post('kyc',data,token)).status,409);
 assert.equal(objects.size,5);
 assert.ok(inbox.some(m=>m.subject.includes('Verification Rejected')));
 assert.ok(inbox.some(m=>m.subject.includes('Verification Approved')));
 assert.ok(inbox.every(m=>!m.textContent.includes('SAMPLE')&&!m.textContent.includes(reason)));
 await Promise.all(tasks);
});

test('read-only preflight detects unmatched credits and discloses no user data',async t=>{
 const {auditSQL,run}=await import('../scripts/veltrix-preflight.mjs');
 const {db}=setup(t);
 db.exec(`CREATE TABLE blockchain_deposits(id TEXT,user_id TEXT,status TEXT,amount_raw TEXT);
 CREATE TABLE hd_wallet_state_v2(network TEXT,wallet_fingerprint TEXT,next_index INTEGER);
 INSERT INTO blockchain_deposits VALUES ('credit','test-user','credited','123');
 `);
 const result=()=>db.prepare(auditSQL).get();
 assert.equal(result().unmatched_credits,1);
 db.exec(`INSERT INTO ledger VALUES('entry','credit','test-user','{"amountUnits":123}')`);
 assert.equal(result().unmatched_credits,0);
 const printed=[];
 const mock=async(url,opts)=>{
   if(url.endsWith('/api/health'))return Response.json({ok:true,service:'crypto-wallet-api',
     workerVersion:'12345678-1234-1234-1234-123456789012',publicDeposits:false,manualDeposits:false,hdV2Configured:true,financialScanner:true});
   if(url.endsWith('/query')){
     assert.equal(JSON.parse(opts.body).sql,auditSQL);
     return Response.json({success:true,result:[{success:true,results:[result()]}]});
   }
   return Response.json({success:false,errors:[{code:10000,message:'sensitive'}]},{status:403});
 };
 assert.equal(await run({CLOUDFLARE_API_TOKEN:'sensitive'},mock,(...args)=>printed.push(args)),false);
 assert.doesNotMatch(JSON.stringify(printed),/sensitive|test-user/);
 assert.match(JSON.stringify(printed),/unmatched_credits","PASS/);
});

test('history returns only the newest 100 entries for the current account',async t=>{
 const {db,call}=setup(t);
 const insert=db.prepare('INSERT INTO ledger VALUES(?,?,?,?)');
 for(let i=0;i<105;i++)insert.run(String(i),String(i),'test-user',JSON.stringify({i}));
 insert.run('other','other','other','{}');
 const {data}=await call('history');
 assert.equal(data.transactions.length,100);
 assert.equal(data.transactions[0].i,104);
 assert.equal(data.transactions[99].i,5);
});

test('dashboard pending counts exclude completed items',async t=>{
 const {db,call}=setup(t);
 db.exec(`CREATE TABLE kyc_submissions(data_json TEXT);
 CREATE TABLE missions(data_json TEXT);
 INSERT INTO kyc_submissions VALUES ('{"status":"pending"}'),('{"status":"approved"}');
 INSERT INTO missions VALUES ('{"active":true}'),('{"active":false}');
 INSERT INTO withdrawals VALUES ('one','test-user','{"status":"pending"}');`);
 const r=await call('admin/stats',null,'admin');
 assert.deepEqual(r.data,{users:1,pendingKyc:1,pendingWithdrawals:1,activeMissions:1,ledgerEntries:0});
});

test('worker-only check verifies exact version, retries wallet credentials and rejects deployment drift',async()=>{
 const {run}=await import("../scripts/veltrix-preflight.mjs");
 const id='12345678-1234-1234-1234-123456789012';
 const bindings=[{name:'DB',id:'b8b96f76-adfc-43ee-b00c-6e16230c30e6'},
   ...'KYC_STORAGE TRON_SCAN_QUEUE AUTH_LIMITER ASSETS BREVO_API_KEY JWT_SECRET ADMIN_GATE_PASSWORD ADMIN_PASSWORD'.split(' ').map(name=>({name})),
   ...'DEPOSITS_ENABLED PUBLIC_DEPOSITS_READY MANUAL_DEPOSITS_ENABLED DEPOSITS_PAUSED SCANNER_DRY_RUN CHAIN_CREDIT_ENABLED MAINTENANCE_MODE'.split(' ').map(name=>({name:'VELTRIX_'+name,text:String(['DEPOSITS_PAUSED','CHAIN_CREDIT_ENABLED'].includes(name))}))];
 for(const mode of ['direct','settings','changed','wrong','split']){
   const output=[],calls=[];
   let n=0;
   const mock=async(url,opts)=>{
     calls.push(opts.method||'GET');
     const ok=result=>Response.json({success:true,result});
     if(url.endsWith('/api/health'))return Response.json({service:'crypto-wallet-api',ok:true,workerVersion:id,
       hdV2Configured:true,financialScanner:true,publicDeposits:false,manualDeposits:false});
     if(url.endsWith('/versions/'+id)){
       if(opts.headers.Authorization==='Bearer secret-main'&&['direct','wrong'].includes(mode))
         return ok({id:mode==='wrong'?'wrong':id,resources:{bindings}});
       return new Response('private-body',{status:403});
     }
     if(url.endsWith('/settings'))return ok({bindings});
     if(url.includes('/deployments?'))return ok({deployments:[{id:mode==='changed'?String(++n):'one',
       versions:[{percentage:mode==='split'?50:100,version_id:id}]}]});
     throw Error();
   };
   const pass=await run({CLOUDFLARE_WORKER_TOKEN:'secret-worker',CLOUDFLARE_API_TOKEN:' secret-main '},mock,(...args)=>output.push(args),true);
   assert.equal(pass,['direct','settings'].includes(mode),mode);
   assert.ok(calls.every(m=>m==='GET'));
   assert.doesNotMatch(JSON.stringify(output),/secret-worker|secret-main|private-body/);
 }
});

test('registration and recovery accept Persian, Arabic and Latin digits',async()=>{
 const {verificationCode}=await import('../src/verification-code.js');
 assert.equal(verificationCode('۰۱۲۳۴۵'),'012345');
 assert.equal(verificationCode('٦٧٨٩٠١'),'678901');
 assert.equal(verificationCode('1۲٣-4۵۶'),'123456');
});

test('delivery probe requests at most one reset email without changing password or session',async t=>{
 const {db,env}=setup(t);
 const email='owner@example.invalid';
 db.exec(`ALTER TABLE users ADD COLUMN email TEXT;
 ALTER TABLE users ADD COLUMN password_hash TEXT;
 CREATE TABLE password_reset_codes(email TEXT PRIMARY KEY,code_hash TEXT,expires_at INTEGER,attempts INTEGER,created_at INTEGER);`);
 db.prepare("UPDATE users SET email=?,password_hash=?,extra_json=?").run(email,'local-only','{"sessionVersion":7}');
 const snapshot=()=>db.prepare('SELECT * FROM users').get();
 const before=snapshot();
 const mail=[];
 env.AUTH_LIMITER={limit:async()=>({success:true})};
 env.BREVO_API_KEY='offline';
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   mail.push({url,...JSON.parse(init.body)});
   return Response.json({messageId:'local'});
 });
 const probe=async address=>{
   const res=await worker.fetch(new Request('https://local.invalid/api/password/forgot',{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:address})
   }),env,{});
   assert.equal(res.status,200);
   return res.json();
 };
 const generic=await probe('absent@example.invalid');
 assert.equal(mail.length,0);
 assert.deepEqual(await probe(email),generic);
 assert.deepEqual(await probe(email),generic);
 assert.equal(mail.length,1);
 assert.equal(mail[0].url,'https://api.brevo.com/v3/smtp/email');
 assert.deepEqual(mail[0].to,[{email}]);
 assert.equal(mail[0].subject,'VELTRIX WALLET | Password Reset Verification');
 assert.match(mail[0].textContent,/Verification code: \d{6}/);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM password_reset_codes').get().n,1);
 assert.deepEqual(snapshot(),before);
});
