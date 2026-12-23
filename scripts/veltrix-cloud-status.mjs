import 'dotenv/config';
import assert from 'node:assert/strict';

const r=await fetch(
 'https://api.cloudflare.com/client/v4/accounts/ef97b576b97b01abb514ef3ebd51dc54/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6/query',{
  method:'POST',
  headers:{
   Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,
   'Content-Type':'application/json'
  },
  body:JSON.stringify({
   sql:`WITH recent AS (
 SELECT * FROM veltrix_stability_samples
 ORDER BY scheduled_at DESC LIMIT 289
 )
 SELECT
   COUNT(*) AS samples,
   COALESCE(SUM(result='PASS'),0) AS passed,
   COALESCE(SUM(result='FAIL'),0) AS failed,
   MIN(scheduled_at) AS started,
   MAX(scheduled_at) AS latest,
   MIN(lag) AS min_lag,
   MAX(lag) AS max_lag,
   COUNT(DISTINCT version_id) AS versions
   FROM recent`
  })
 }
);

const j=await r.json();

assert.ok(r.ok&&j.success);

const row=j.result[0].results[0];

console.log(JSON.stringify(row,null,2));

if(row.samples>=289 &&
   row.failed===0 &&
   row.versions===1 &&
   row.latest-row.started>=86400000){
 console.log('===== CLOUD STABILITY PASS =====');
}else if(row.failed>0){
 console.log('===== CLOUD MONITOR RECOVERING AUTOMATICALLY =====');
}else if(row.samples>0){
 console.log('===== CLOUD MONITOR RUNNING =====');
}else{
 console.log('WAITING FOR FIRST CLOUD SAMPLE');
}

console.log('FINANCIAL ACTIVATION NOT AUTHORIZED');
