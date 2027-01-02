// Read-only diagnostic. Never output identifiers, free text, or full rows.
import {pathToFileURL} from 'node:url';
const endpoint='https://api.cloudflare.com/client/v4/accounts/ef97b576b97b01abb514ef3ebd51dc54/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6/query';
export const sql=`WITH entries AS (
 SELECT user_id, data_json AS j, event_id AS ev,
 json_extract(data_json,'$.type') AS kind,
 json_extract(data_json,'$.currency') AS currency,
 json_extract(data_json,'$.amount') AS amount,
 json_extract(data_json,'$.amountUnits') AS units,
 CASE WHEN json_type(data_json,'$.amountUnits')='integer'
 AND json_extract(data_json,'$.currency')='USDT' THEN 1 ELSE 0 END AS counted
 FROM ledger
), accounts AS (
 SELECT u.id,u.balance_units-COALESCE(SUM(CASE WHEN e.counted=1 THEN e.units END),0) AS gap,
 SUM(CASE WHEN e.counted=0 THEN 1 ELSE 0 END) AS missing
 FROM users u LEFT JOIN entries e ON e.user_id=u.id GROUP BY u.id
)
SELECT
 CASE WHEN kind IN ('deposit_credit','blockchain_deposit','mission_reward','referral_reward',
 'withdrawal_hold','withdrawal_refund','deposit','withdrawal','bonus','adjustment','opening_balance','trade','reward','manual_credit')
 THEN kind ELSE 'OTHER' END AS category,
 CASE WHEN currency IS NULL THEN 'MISSING' WHEN currency IN ('USDT','USD','TRX') THEN currency ELSE 'OTHER' END AS asset,
 COALESCE(json_type(j,'$.amountUnits'),'missing') AS units_format,
 CASE WHEN typeof(units)='integer' THEN CAST(units AS TEXT) END AS raw_units,
 CASE WHEN typeof(amount) IN ('integer','real') THEN amount
 WHEN typeof(amount)='text' AND length(amount) BETWEEN 1 AND 24 AND amount NOT GLOB '*[^0-9.-]*' THEN amount END AS old_amount,
 CAST(a.gap AS TEXT) AS account_difference_units, a.missing AS excluded_rows_for_account,
 EXISTS(SELECT 1 FROM blockchain_deposits b WHERE b.id=e.ev AND b.user_id=e.user_id AND b.status='credited') AS matched_chain_event,
 CASE WHEN e.ev LIKE 'deposit:%' THEN 'deposit' WHEN e.ev LIKE 'mission:%' THEN 'mission'
 WHEN e.ev LIKE 'referral:%' THEN 'referral' WHEN e.ev LIKE 'TRC20:%' THEN 'chain'
 WHEN e.ev LIKE 'withdrawal-%' THEN 'withdrawal' WHEN e.ev IS NULL THEN 'missing' ELSE 'other' END AS event_group
FROM entries e LEFT JOIN accounts a ON a.id=e.user_id WHERE e.counted=0 LIMIT 5`;
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const key=process.env.CLOUDFLARE_API_TOKEN?.trim();
  if(!key)throw Error();
  const r=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({sql})});
  const j=await r.json();
  if(!r.ok||!j.success||!j.result?.[0]?.success)throw Error();
  console.log('READ ONLY',JSON.stringify(j.result[0].results,null,2));
 }catch{console.log('D1 CHECK UNAVAILABLE');process.exitCode=1}
}
