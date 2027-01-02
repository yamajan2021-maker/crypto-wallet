import 'dotenv/config';
import assert from 'node:assert/strict';
import {appendFileSync,writeFileSync} from 'node:fs';
import {getConfirmedHeight} from '../cloudflare/tron-provider.js';

const BASE='https://api.cloudflare.com/client/v4/accounts/ef97b576b97b01abb514ef3ebd51dc54';

const D1='/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6/query';

const stamp=Date.now();
const report='backups/stability-'+stamp+'.jsonl';

const interval=300000;
const duration=86400000;

const sleep=ms=>new Promise(r=>setTimeout(r,ms));

let pass=0;
let fail=0;
let minLag=Infinity;
let maxLag=0;
let totalLag=0;
let previous=null;
let previousTime=null;
let previousDeployment=null;

const started=Date.now();

async function api(path,token,body){

 const r=await fetch(BASE+path,{
  method:body?'POST':'GET',
  signal:AbortSignal.timeout(25000),
  headers:{
   Authorization:'Bearer '+token,
   'Content-Type':'application/json'
  },
  ...(body?{body:JSON.stringify(body)}:{})
 });

 const j=await r.json();

 assert.ok(r.ok&&j.success,'Cloudflare API failure');

 return j.result;
}

console.log('===== VELTRIX 24-HOUR MONITOR =====');
console.log('START:',new Date(started).toISOString());
console.log('REPORT:',report);
console.log('NO FINANCIAL CHANGES PERMITTED');

for(let i=0;i<=288;i++){

 const now=Date.now();

 const row={
  sample:i,
  time:new Date(now).toISOString()
 };

 try{

  if(previousTime!==null){

   assert.ok(
    now-previousTime<=360000,
    'Monitoring gap exceeded six minutes'
   );
  }

  const token=process.env.CLOUDFLARE_DEPLOY_TOKEN;

  const settings=await api(
   '/workers/scripts/crypto-wallet/settings',
   token
  );

  const flags=Object.fromEntries(
   settings.bindings.map(b=>[b.name,b.text])
  );

  assert.equal(flags.VELTRIX_SCANNER_DRY_RUN,'false');
  assert.equal(flags.VELTRIX_CHAIN_CREDIT_ENABLED,'true');
  assert.equal(flags.VELTRIX_DEPOSITS_ENABLED,'false');
 assert.equal(flags.VELTRIX_MANUAL_DEPOSITS_ENABLED,'false');
 assert.equal(flags.VELTRIX_PUBLIC_DEPOSITS_READY,'false');
 assert.equal(flags.VELTRIX_DEPOSITS_PAUSED,'true');
  assert.equal(flags.VELTRIX_MAINTENANCE_MODE,'false');

  const deployments=await api(
   '/workers/scripts/crypto-wallet/deployments',
   token
  );

  const deployment=deployments.deployments[0].id;

  if(previousDeployment!==null){
   assert.equal(deployment,previousDeployment,
    'Deployment changed during monitoring');
  }

  previousDeployment=deployment;

  const j=await api(
   D1,
   process.env.CLOUDFLARE_API_TOKEN,{
    sql:`SELECT last_block,
    (SELECT COUNT(*) FROM blockchain_deposits) AS deposits,
    (SELECT COUNT(*) FROM blockchain_payout_jobs) AS payouts,
    (SELECT COUNT(*) FROM blockchain_legacy_events) AS legacy_events
    FROM blockchain_scan_cursors
    WHERE network='TRC20'`
   }
  );

  const state=j[0].results[0];

  const network=await getConfirmedHeight(process.env);
  const lag=network-state.last_block;

  assert.ok(lag>=0&&lag<=40,'Scanner lag exceeded limit');

  if(previous!==null){
   assert.ok(state.last_block>previous,
    'Scanner stopped advancing');
  }

  previous=state.last_block;

  assert.equal(state.deposits,0);
  assert.equal(state.payouts,0);

  const website=await fetch(
   'https://veltrixwallet.net',{
    signal:AbortSignal.timeout(20000)
   }
  );

  assert.ok(website.ok,'Website unavailable');

  row.network=network;
  row.scanner=state.last_block;
  row.lag=lag;
  row.legacyEvents=state.legacy_events;
  row.websiteStatus=website.status;
  row.deployment=deployment;
  row.result='PASS';

  minLag=Math.min(minLag,lag);
  maxLag=Math.max(maxLag,lag);
  totalLag+=lag;

  pass++;

 }catch(error){

  fail++;
  row.result='FAIL';
  row.error=String(error.message).slice(0,200);

 }

 previousTime=now;

 appendFileSync(
  report,
  JSON.stringify(row)+'\n',
  {mode:0o600}
 );

 console.log(JSON.stringify(row));

 if(i<288){

  const next=started+(i+1)*interval;

  await sleep(Math.max(0,next-Date.now()));

 }
}

const elapsed=Date.now()-started;

const summary={
 hours:elapsed/3600000,
 samples:pass+fail,
 passed:pass,
 failed:fail,
 minLag:pass?minLag:null,
 maxLag:pass?maxLag:null,
 averageLag:pass?totalLag/pass:null,
 stabilityPassed:fail===0&&
  pass===289&&elapsed>=duration,
 financialActivation:false,
 productionReady:false
};

writeFileSync(
 'backups/stability-final-'+stamp+'.json',
 JSON.stringify(summary,null,2),
 {mode:0o600}
);

console.log('===== FINAL STABILITY REPORT =====');
console.log(JSON.stringify(summary,null,2));
console.log('NO FUNDS MOVED');
console.log('FINANCIAL FEATURES NOT ACTIVATED');
