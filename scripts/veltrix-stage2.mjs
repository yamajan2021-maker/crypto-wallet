// Read-only. Run from the wallet project. No signing, decryption or transaction submission.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {readFileSync,lstatSync} from 'node:fs';
const payout='TAqne5TQexcujdfG1dVtwbG1GH4AjCDhhM';
const legacy='TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz';
const contract='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const endpoint='https://api.cloudflare.com/client/v4/accounts/ef97b576b97b01abb514ef3ebd51dc54/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6/query';
export const checks=`WITH source AS (
 SELECT user_id,event_id,json_extract(data_json,'$.type') AS kind,
 json_extract(data_json,'$.currency') AS asset,json_extract(data_json,'$.amount') AS amount,
 json_type(data_json,'$.amountUnits') AS fmt,json_extract(data_json,'$.amountUnits') AS raw
 FROM ledger
), entries AS (
 SELECT user_id,kind,fmt,
 CASE WHEN asset='USDT' AND fmt='integer' THEN raw
 WHEN asset='USDT' AND kind='deposit_credit' AND fmt='real'
 AND raw BETWEEN 1 AND 9007199254740991 AND raw=CAST(raw AS INTEGER)
 AND typeof(amount) IN ('integer','real') AND amount=raw/1000000.0
 AND EXISTS(SELECT 1 FROM deposits d WHERE d.id=substr(s.event_id,9)
   AND s.event_id='deposit:'||d.id AND d.user_id=s.user_id
   AND json_extract(d.data_json,'$.status')='approved'
   AND json_extract(d.data_json,'$.amount')=s.amount)
 THEN CAST(raw AS INTEGER) END AS units FROM source s
), net AS (
 SELECT user_id,SUM(units) AS total FROM entries GROUP BY user_id
)
SELECT
 (SELECT COUNT(*) FROM entries WHERE fmt='real' AND units IS NOT NULL) AS verified_legacy_manual,
 (SELECT COUNT(*) FROM entries WHERE units IS NULL) AS unclassified,
 (SELECT COUNT(*) FROM users u LEFT JOIN net n ON u.id=n.user_id
    WHERE u.balance_units IS NOT COALESCE(n.total,0)) AS unmatched_accounts,
 (SELECT COUNT(*) FROM net n WHERE NOT EXISTS(SELECT 1 FROM users u WHERE u.id=n.user_id)) AS orphan_accounts,
 (SELECT CAST(COALESCE(SUM(units),0) AS TEXT) FROM entries WHERE kind='blockchain_deposit') AS chain_total,
 (SELECT CAST(COALESCE(SUM(units),0) AS TEXT) FROM entries WHERE kind='deposit_credit') AS manual_total,
 (SELECT CAST(COALESCE(SUM(units),0) AS TEXT) FROM entries WHERE kind IN ('mission_reward','referral_reward')) AS reward_total,
 (SELECT CAST(COALESCE(SUM(units),0) AS TEXT) FROM entries) AS net_total,
 (SELECT CAST(COALESCE(SUM(balance_units),0) AS TEXT) FROM users) AS user_units,
 (SELECT COUNT(*) FROM users WHERE typeof(balance_units)!='integer' OR balance_units NOT BETWEEN 0 AND 9007199254740991) AS invalid_balances,
 (SELECT CAST(COALESCE(SUM(json_extract(data_json,'$.amountUnits')),0) AS TEXT)
    FROM withdrawals WHERE json_extract(data_json,'$.status') IN ('pending','approved')) AS held_units,
 (SELECT COUNT(*) FROM withdrawals WHERE json_extract(data_json,'$.status') IN ('pending','approved')
    AND (json_type(data_json,'$.amountUnits') IS NOT 'integer'
      OR json_extract(data_json,'$.amountUnits') NOT BETWEEN 1 AND 9007199254740991)) AS invalid_amounts,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN
 ('veltrix_payout_immutable','veltrix_payout_transition','veltrix_payout_no_delete',
 'veltrix_payout_confirm_guard','veltrix_payout_confirm_withdrawal')) AS payout_guards,
 (SELECT COUNT(*) FROM blockchain_deposits d WHERE d.status!='credited'
   OR NOT EXISTS (SELECT 1 FROM ledger l WHERE l.event_id=d.id AND l.user_id=d.user_id
      AND json_extract(l.data_json,'$.amountUnits')=CAST(d.amount_raw AS INTEGER)
      AND json_extract(l.data_json,'$.type')='blockchain_deposit')) AS deposits_to_review,
 (SELECT COUNT(*) FROM withdrawals w WHERE json_extract(w.data_json,'$.status') IN ('pending','approved')
   AND (NOT EXISTS(SELECT 1 FROM ledger l WHERE l.event_id='withdrawal-hold:'||w.id
     AND l.user_id=w.user_id AND json_extract(l.data_json,'$.type')='withdrawal_hold'
     AND json_extract(l.data_json,'$.amountUnits')=-json_extract(w.data_json,'$.amountUnits'))
     OR EXISTS(SELECT 1 FROM ledger WHERE event_id='withdrawal-refund:'||w.id))) AS bad_holds,
 (SELECT COUNT(*) FROM withdrawals w WHERE json_extract(w.data_json,'$.status')='approved'
   AND NOT EXISTS(SELECT 1 FROM blockchain_payout_jobs j WHERE j.withdrawal_id=w.id
     AND j.status!='confirmed' AND j.recipient=json_extract(w.data_json,'$.address')
     AND j.amount_units=json_extract(w.data_json,'$.amountUnits'))) AS approved_to_review,
 (SELECT COUNT(*) FROM blockchain_payout_jobs WHERE status!='confirmed') AS open_jobs,
 (SELECT COUNT(*) FROM blockchain_payout_jobs j WHERE j.status='confirmed'
   AND NOT EXISTS(SELECT 1 FROM withdrawals w WHERE w.id=j.withdrawal_id
     AND json_extract(w.data_json,'$.status')='completed' AND json_extract(w.data_json,'$.txid')=j.txid
     AND json_extract(w.data_json,'$.address')=j.recipient AND json_extract(w.data_json,'$.amountUnits')=j.amount_units
     AND json_extract(w.data_json,'$.payoutVerified')=1)) AS bad_settlements,
 (SELECT COUNT(*) FROM receive_addresses_v2 a WHERE NOT EXISTS(SELECT 1 FROM hd_wallet_state_v2 h
    WHERE h.network=a.network AND h.wallet_fingerprint=a.wallet_fingerprint
    AND a.derivation_index<h.next_index)) AS bad_hd_rows,
 (SELECT last_block FROM blockchain_scan_cursors WHERE network='TRC20') AS cursor`;
// Holds were already deducted from available balances. Count each once, never add the job again.
export function treasuryCoverage(row,liquid){
 const valid=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x);
 if(!valid(liquid)||!valid(row?.user_units)||!valid(row?.held_units)||
    row.invalid_balances!==0||row.invalid_amounts!==0||row.bad_holds!==0||
    row.approved_to_review!==0||row.bad_settlements!==0||row.open_jobs!==0)return 'REVIEW';
 const owed=BigInt(row.user_units)+BigInt(row.held_units);
 if(owed===0n)return 'NO LIABILITIES';
 return BigInt(liquid)>=owed?'COVERED':'SHORTFALL';
}
export function matchingMetadata(k){
 return k?.address===payout && k.network==='TRON' && k.cipher==='aes-256-gcm' && k.kdf==='scrypt';
}
export function money(n){
 const x=BigInt(n),v=(x<0n?-x:x).toString().padStart(7,'0');
 return (x<0n?'-':'')+v.slice(0,-6)+'.'+v.slice(-6);
}
export async function audit({details=false,read=readFileSync,stat=lstatSync,send=fetch,log=console.log,
 load=()=>createRequire(resolve('package.json'))('tronweb').TronWeb}={}){
 let ok=true;
 function check(label,pass){log(label,pass?'PASS':'CHECK');if(!pass)ok=false}
 let env={};
 try{env=parseEnv(read('.env','utf8'))}catch{check('ENV file',false)}
 for(const name of ['payout','hd-v2']){
   try{
     const file='secure-wallet/'+name+'-keystore.json';
     const info=stat(file);
     const safe=info.isFile() && (info.mode&0o077)===0 && info.size>0;
     check(name+' file permissions',safe);
     if(name==='payout'&&safe){
       const k=JSON.parse(read(file,'utf8'));
       log('Keystore address target',k.address===payout?'D1':k.address===legacy?'LEGACY SQLITE':'OTHER');
       check('Payout metadata matches D1 operator',matchingMetadata(k));
     }
   }catch{check(name+' local keystore',false)}
 }
 let cursor,totals;
 try{
   if(!env.CLOUDFLARE_API_TOKEN)throw Error();
   const r=await send(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({sql:checks})});
   const j=await r.json(),row=j.result?.[0]?.results?.[0];
   if(!r.ok||!j.success||!j.result[0].success||!row)throw Error();
   for(const k of ['invalid_balances','invalid_amounts','payout_guards','deposits_to_review','bad_holds','approved_to_review','open_jobs','bad_settlements','bad_hd_rows']){
     check(k,row[k]===(k==='payout_guards'?5:0));
     if(Number.isSafeInteger(row[k])&&row[k]!==0&&k!=='payout_guards')log('COUNT',row[k]);
   }
   cursor=row.cursor;
   totals=row;
   if(details){
     log('AVAILABLE USDT',money(row.user_units));
     log('HELD USDT',money(row.held_units));
     log('MATCHED LEGACY MANUAL',row.verified_legacy_manual);
     log('LEDGER NET USDT',money(row.net_total));
     log('HISTORICAL CREDITS USDT: CHAIN',money(row.chain_total),'MANUAL',money(row.manual_total),'REWARDS',money(row.reward_total));
     for(const field of ['unclassified','unmatched_accounts','orphan_accounts']){
       log(field,row[field]);
       if(row[field]!==0)ok=false;
     }
   }
 }catch{check('D1 audit unavailable',false)}
 try{
   const r=await send('https://api.trongrid.io/walletsolidity/getnowblock',{redirect:'error',signal:AbortSignal.timeout(15000)});
   const n=(await r.json()).block_header.raw_data.number;
   if(!r.ok||!Number.isSafeInteger(n)||!Number.isSafeInteger(cursor)||cursor<=0)throw Error();
   log('LAG',n-cursor);
   check('Scanner snapshot',n>=cursor&&n-cursor<=40);
 }catch{check('Scanner snapshot unavailable',false)}
 try{
   const TronWeb=load();
   const tron=new TronWeb({fullHost:'https://api.trongrid.io',
     ...(env.TRON_PRO_API_KEY?{headers:{'TRON-PRO-API-KEY':env.TRON_PRO_API_KEY}}:{})});
   const c=await tron.contract().at(contract);
   const value=String(await c.balanceOf(payout).call({from:payout}));
   const trx=await tron.trx.getBalance(payout);
   if(!/^\d+$/.test(value)||!Number.isSafeInteger(trx)||trx<0)throw Error();
   const coverage=treasuryCoverage(totals,value);
   log('D1 PAYOUT WALLET COVERAGE',coverage);
   if(details&&coverage!=='REVIEW'){
     const gap=BigInt(totals.user_units)+BigInt(totals.held_units)-BigInt(value);
     log('PAYOUT USDT',money(value),'PAYOUT TRX',money(trx));
     log('PAYOUT WALLET GAP USDT',money(gap>0n?gap:0n));
   }
   if(coverage==='REVIEW'||coverage==='SHORTFALL')ok=false;
   check('Payout USDT above zero',BigInt(value)>0n);
   check('Operator fee reserve (100 TRX cap)',trx>=100000000);
 }catch{check('Public treasury balance unavailable',false)}
 log('READ ONLY | NO DECRYPT | NO SIGN | NO TRANSFER');
 return ok;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(!await audit({details:process.argv.includes("--details")}))process.exitCode=1;
}
