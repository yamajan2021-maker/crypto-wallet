// One authorized correction only. No wallet, signer or deployment access.
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
const base='https://api.cloudflare.com/client/v4/accounts/ef97b576b97b01abb514ef3ebd51dc54/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6';
const event='test-reversal:legacy-manual-51-v1';
const guard=`SELECT u.id AS uid,l.id AS lid,l.event_id AS ev,d.id AS did,l.data_json AS entry,d.data_json AS deposit
FROM ledger l JOIN users u ON u.id=l.user_id
JOIN deposits d ON d.id=substr(l.event_id,9) AND d.user_id=u.id
WHERE l.event_id='deposit:'||d.id
 AND u.balance_units=51000000 AND typeof(u.balance_units)='integer' AND u.balance=51
 AND json_extract(l.data_json,'$.type')='deposit_credit'
 AND json_extract(l.data_json,'$.currency')='USDT'
 AND json_extract(l.data_json,'$.amount')=51
 AND json_type(l.data_json,'$.amountUnits')='real'
 AND json_extract(l.data_json,'$.amountUnits')=51000000
 AND json_extract(d.data_json,'$.amount')=51
 AND json_extract(d.data_json,'$.status')='approved'
 AND (SELECT COUNT(*) FROM ledger)=1
 AND NOT EXISTS(SELECT 1 FROM users WHERE id<>u.id AND (balance_units IS NOT 0 OR balance IS NOT 0))
 AND NOT EXISTS(SELECT 1 FROM blockchain_deposits)
 AND NOT EXISTS(SELECT 1 FROM withdrawals WHERE json_extract(data_json,'$.status') IN ('pending','approved'))
 AND NOT EXISTS(SELECT 1 FROM blockchain_payout_jobs WHERE status<>'confirmed')`;
const verify=`SELECT COUNT(*) AS n FROM ledger r JOIN users u ON u.id=r.user_id
 JOIN ledger l ON l.user_id=r.user_id AND l.event_id=json_extract(r.data_json,'$.reverses')
 WHERE r.event_id='test-reversal:legacy-manual-51-v1'
 AND json_extract(r.data_json,'$.amountUnits')=-51000000
 AND json_extract(l.data_json,'$.amountUnits')=51000000
 AND u.balance_units=0 AND u.balance=0
 AND (SELECT COUNT(*) FROM ledger)=2
 AND NOT EXISTS(SELECT 1 FROM users WHERE balance_units IS NOT 0 OR balance IS NOT 0)`;
function requireOK(condition){if(!condition)throw Error('STOP')}
export function plan(row){
 const nonce=randomBytes(16).toString('hex');
 const name='vx_once_'+nonce;
 const id='tx_'+nonce;
 const record=JSON.stringify({id,eventId:event,userId:row.uid,type:'test_credit_reversal',
   amount:-51,amountUnits:-51000000,currency:'USDT',reverses:row.ev,
   note:'اصلاح اعتبار آزمایشی دستی',createdAt:new Date().toISOString()});
 // A trigger restricted to this one random row keeps both writes in a single SQLite statement.
 const create=`CREATE TRIGGER ${name} AFTER INSERT ON ledger
 WHEN NEW.id='${id}' AND NEW.event_id='${event}'
 BEGIN
 UPDATE users SET balance_units=balance_units-51000000,balance=(balance_units-51000000)/1000000.0
 WHERE id=NEW.user_id AND balance_units=51000000 AND balance=51;
 SELECT CASE WHEN changes()!=1 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id AND balance_units=0 AND balance=0)
 THEN RAISE(ABORT,'TEST_REVERSAL_ABORT') END;
 END`;
 const insert=`INSERT INTO ledger(id,event_id,user_id,data_json)
 SELECT ?,?,uid,? FROM (${guard}) AS candidate
 WHERE uid=? AND lid=? AND ev=? AND did=? AND entry=? AND deposit=?
 AND EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name=? AND sql=?)`;
 const params=[id,event,record,row.uid,row.lid,row.ev,row.did,row.entry,row.deposit,name,create];
 return {create,insert,params,drop:'DROP TRIGGER IF EXISTS '+name};
}
export function simulate(db){
 requireOK(db.prepare('PRAGMA quick_check').get().quick_check==='ok');
 const rows=db.prepare(guard).all();
 requireOK(rows.length===1);
 const p=plan(rows[0]);
 db.exec(p.create);
 requireOK(db.prepare(p.insert).run(...p.params).changes===1);
 requireOK(db.prepare(verify).get().n===1);
 requireOK(db.prepare(p.insert).run(...p.params).changes===0);
 db.exec(p.drop);
 return p;
}
export async function run(api,backup,log=console.log){
 const query=async(sql,params=[])=>{
  const rows=await api('query',{sql,params});
  requireOK(rows.length===1&&rows[0].success);
  return rows[0];
 };
 const done=async()=> (await query(verify)).results[0].n===1;
 if(await done()){log('ALREADY REVERSED | ZERO VERIFIED');return}
 requireOK((await query(guard)).results.length===1);
 const p=await backup();
 log('BACKUP AND LOCAL SIMULATION PASS');
 try{
   await query(p.create);
   await query(p.insert,p.params);
 }finally{
   await query(p.drop);
 }
 requireOK(await done());
 log('ZERO VERIFIED | AVAILABLE 0 USDT | ORIGINAL + REVERSAL PRESERVED');
}
async function main(){
 process.umask(0o077);
 const token=process.env.CLOUDFLARE_API_TOKEN?.trim();
 requireOK(token&&process.argv[2]==='--reverse-test-51');
 let phase='PRECHECK';
 async function api(route,body){
  const r=await fetch(base+'/'+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(60000)});
  const j=await r.json();
  if(!r.ok||!j.success)console.log('HTTP',r.status,'CF',Number(j.errors?.[0]?.code)||'UNKNOWN');
  requireOK(r.ok&&j.success);
  return j.result;
 }
 async function backup(){
  phase='EXPORT';
  let bookmark;
  for(let i=0;i<60;i++){
   const v=await api('export',{output_format:'polling',current_bookmark:bookmark});
   requireOK(v.success&&v.status!=='error');
   if(v.status==='complete'){
    const url=new URL(v.result.signed_url);
    requireOK(url.protocol==='https:');
    const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000)});
    requireOK(r.ok);
    const dir=fs.mkdtempSync(process.env.HOME+'/.veltrix-51-');
    const path=dir+'/backup.sql';
    fs.writeFileSync(path,Buffer.from(await r.arrayBuffer()),{mode:0o600,flag:'wx',flush:true});
    console.log('PRIVATE BACKUP',path);
    phase='LOCAL RESTORE AND SIMULATION';
    const db=new DatabaseSync(':memory:');
    try{
      db.exec(fs.readFileSync(path,'utf8'));
      const p=simulate(db);
      phase='LIVE CORRECTION OR VERIFY - CHECK STATUS BEFORE RETRY';
      return p;
    }finally{db.close()}
   }
   bookmark=v.at_bookmark;
   requireOK(bookmark);
   await sleep(2000);
  }
  throw Error();
 }
 try{await run(api,backup)}catch{console.log('STOP',phase);process.exitCode=1}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 main().catch(()=>{console.log('STOP: CHECK PARAMETERS');process.exitCode=1});
