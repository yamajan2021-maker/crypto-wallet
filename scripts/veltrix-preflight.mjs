// Read-only preflight for the installed Worker, never a release authorization.
// No wallet keys, user records, addresses, tokens or raw API errors are printed.
import {pathToFileURL} from 'node:url';
const database='b8b96f76-adfc-43ee-b00c-6e16230c30e6';
const account='ef97b576b97b01abb514ef3ebd51dc54';
const root='https://api.cloudflare.com/client/v4/accounts/'+account;
const health='https://veltrixwallet.net/api/health';
export const auditSQL=`SELECT
 (SELECT COUNT(*) FROM users WHERE typeof(balance_units)!='integer'
   OR balance_units NOT BETWEEN 0 AND 9007199254740991
   OR balance IS NULL OR round(balance*1000000)!=balance_units) AS balance_mismatches,
 (SELECT COUNT(*) FROM blockchain_deposits d WHERE d.status='credited'
    AND NOT EXISTS(SELECT 1 FROM ledger l WHERE l.event_id=d.id AND l.user_id=d.user_id
    AND json_extract(l.data_json,'$.amountUnits')=CAST(d.amount_raw AS INTEGER))) AS unmatched_credits,
 (SELECT COUNT(*) FROM withdrawals w WHERE json_extract(w.data_json,'$.status') IN ('pending','approved')
    AND (NOT EXISTS(SELECT 1 FROM ledger l WHERE l.event_id='withdrawal-hold:'||w.id
     AND l.user_id=w.user_id AND json_extract(l.data_json,'$.type')='withdrawal_hold'
     AND json_extract(l.data_json,'$.amountUnits')=-json_extract(w.data_json,'$.amountUnits'))
     OR EXISTS(SELECT 1 FROM ledger l WHERE l.event_id='withdrawal-refund:'||w.id))) AS invalid_holds,
 (SELECT COUNT(*) FROM blockchain_payout_jobs WHERE status!='confirmed') AS open_payouts,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN
  ('veltrix_units_guard_update','veltrix_units_guard_insert','veltrix_payout_confirm_guard',
   'veltrix_payout_confirm_withdrawal','veltrix_v2_receive_guard','veltrix_v2_receive_immutable')) AS guards,
 EXISTS(SELECT 1 FROM hd_wallet_state_v2 WHERE network='TRC20'
   AND wallet_fingerprint='fa7d1a5c8ab69e512e3e23fdd129cb7efd1ec440d0a82bb60b8dccbdd697b919'
   AND next_index BETWEEN 1 AND 2147483647) AS hd_ready`;

export async function run(env,send=fetch,log=console.log,workerOnly=false){
 let ok=true;
 const check=(label,pass)=>{log(label,pass?'PASS':'CHECK');if(!pass)ok=false};
 async function api(url,key,sql){
   if(!key)throw Error('TOKEN');
   const r=await send(url,{method:sql?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
     body:sql?JSON.stringify({sql}):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});
   const body=await r.json().catch(()=>null);
   if(!r.ok||body?.success!==true){
     log('CF HTTP',r.status,'CODE',Number(body?.errors?.[0]?.code)||'NONE');
     throw Object.assign(Error('API'),{status:r.status});
   }
   return body.result;
 }
 async function version(){
   const r=await send(health,{redirect:'error',signal:AbortSignal.timeout(15000)});
   const h=await r.json();
   if(!r.ok||h.service!=='crypto-wallet-api'||!h.ok||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(h.workerVersion))throw Error('HEALTH');
   check('Health and closed deposits',h.hdV2Configured===true&&h.financialScanner===true&&h.publicDeposits===false&&h.manualDeposits===false);
   return h.workerVersion;
 }
 const key=env.CLOUDFLARE_API_TOKEN?.trim();
 const script=root+'/workers/scripts/crypto-wallet';
 async function readBindings(versionId){
   const tokens=new Set([env.CLOUDFLARE_WORKER_TOKEN?.trim(),key].filter(Boolean));
   const alternate=[];
   for(const token of tokens){
     const label=token===key?'API':'WORKER';
     log('Version lookup',label);
     try{
       const v=await api(script+'/versions/'+versionId,token);
       if(v?.id!==versionId||!Array.isArray(v.resources?.bindings))throw Error('VERSION');
       return v.resources.bindings;
     }catch(err){
       if(![401,403,404].includes(err.status))throw err;
       alternate.push([label,token]);
     }
   }
   for(const [label,token] of alternate){
     log('Deployment and settings lookup',label);
     async function current(){
       const d=(await api(script+'/deployments?max_items=1',token))?.deployments?.[0];
       if(!d?.id||d.versions?.length!==1||d.versions[0].percentage!==100||
          d.versions[0].version_id!==versionId)throw Error('DEPLOYMENT');
       return d.id;
     }
     try{
       const before=await current();
       const settings=await api(script+'/settings',token);
       if(before!==await current()||!Array.isArray(settings?.bindings))throw Error('CHANGED');
       return settings.bindings;
     }catch(err){
       if(![401,403,404].includes(err.status))throw err;
     }
   }
   log('Check wallet token permissions: Workers Scripts Read');
   throw Error('ACCESS');
 }
 let id;
 try{
   id=await version();
   log('Installed Worker',id);
   const bindings=await readBindings(id);
   const get=name=>bindings.find(b=>b.name===name);
   check('Wallet D1',(get('DB')?.id||get('DB')?.database_id)===database);
   for(const k of ['KYC_STORAGE','TRON_SCAN_QUEUE','AUTH_LIMITER','ASSETS','BREVO_API_KEY','JWT_SECRET','ADMIN_GATE_PASSWORD','ADMIN_PASSWORD'])
     check(k,!!get(k));
   for(const [flag,value] of Object.entries({DEPOSITS_ENABLED:false,PUBLIC_DEPOSITS_READY:false,
     MANUAL_DEPOSITS_ENABLED:false,DEPOSITS_PAUSED:true,SCANNER_DRY_RUN:false,
     CHAIN_CREDIT_ENABLED:true,MAINTENANCE_MODE:false}))
     check(flag,get('VELTRIX_'+flag)?.text===String(value));
 }catch{check('Worker configuration unavailable',false)}
 try{
   if(workerOnly)log("D1 audit skipped (--worker-only)");
   else {
   const [res]=await api(root+'/d1/database/'+database+'/query',key,auditSQL);
   if(!res.success||res.results?.length!==1)throw Error('D1');
   const row=res.results[0];
   for(const [name,want] of Object.entries({balance_mismatches:0,unmatched_credits:0,invalid_holds:0,open_payouts:0,guards:6,hd_ready:1})){
     check(name,row[name]===want);
     if(row[name]!==want)log('COUNT',Number(row[name]));
   }
   }
   if(id)check('Same Worker',await version()===id);
 }catch{check('D1 or final health unavailable',false)}
 log('READ ONLY | NO DEPLOY | NO TRANSFER');
 return ok;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!await run(process.env,fetch,console.log,process.argv.includes("--worker-only")))process.exitCode=1;
}
