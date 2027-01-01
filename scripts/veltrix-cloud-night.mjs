import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const API='https://api.cloudflare.com/client/v4';
const SITE='https://veltrixwallet.net';
const END=Date.now()+120*60000;
const EXPECTED_DEPLOYMENT=process.env.EXPECTED_WORKER_VERSION;
assert(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(EXPECTED_DEPLOYMENT||''),'EXPECTED_VERSION_REQUIRED');
let batch=6,streak=0,highWater=null,probe=false;
let observeUntil=0,observeHeight=0,ambiguousStops=0;
function observeRange(){
 if(!observeHeight)return false;
 if(highWater>=observeHeight){
  observeHeight=0;
  verifyAfter503=true;
  statusTime=0;
  probe=true;batch=1;streak=0;
  console.log('REGULAR SCANNER ADVANCED THROUGH RANGE');
  return true;
 }
 if(Date.now()>=observeUntil)throw Error('RANGE_NOT_CONFIRMED');
 return true;
}
function progress(height){
 assert(Number.isSafeInteger(height)&&height>0,'INVALID_CURSOR');
 if(highWater!==null){
  assert(height>=highWater,'CURSOR_REGRESSION');
  if(height>highWater)errors=0;
 }
 highWater=height;
}
let gatewayFailures=0,verifyAfter503=false;
function classify503(e,body,header){
 let data;
 try{data=JSON.parse(body);}catch{}
 const known=['TRON_CONNECTION_FAILED','TRON_RETRY_LIMIT','TRON_RESPONSE_INVALID'];
 const temporary=data?.retryable===true && known.includes(data.reason) && !data.guard;
 const gateway=data===undefined && (!body.trim() || /^\s*(?:<!doctype html|<html|service unavailable|upstream connect error|error code: 503)/i.test(body)) &&
  !/continuity|conflict|integrity|scanner_failed|quota|forbidden|unauthorized|retryable|guard|exceeded|rate limit|error 1102/i.test(body);
 const seconds=header==null?0:/^\d+$/.test(header)?Number(header):Math.ceil((Date.parse(header)-Date.now())/1000);
 e.retryAfter=Number.isFinite(seconds)?Math.max(0,seconds):0;
 const blocked=/continuity|conflict|integrity|scanner_failed|quota|forbidden|unauthorized|guard|exceeded|rate limit|1102|ledger|credit|receipt|cursor|mismatch|invalid block|denied|captcha/i.test(body);
 const reason=known.includes(data?.reason)?data.reason:
  ['SCANNER_FAILED','BLOCK_CONTINUITY_ERROR','CURSOR_CONFLICT'].includes(data?.reason)?data.reason:
  blocked?'GUARD_OR_RESOURCE':data!==undefined?'OTHER_JSON':gateway?'GATEWAY':'OTHER_TEXT';
 console.log('503 CLASS',reason,'BODY BYTES',Buffer.byteLength(body),'BATCH',batch,'LAST CONFIRMED',highWater);
 e.observeOnly=!blocked&&!gateway&&data===undefined&&!!body.trim()&&e.retryAfter<=300;
 e.gateway=gateway&&!blocked;
 e.transient=(temporary||gateway)&&!blocked&&data?.ok!==true;
 e.fatal=!e.transient||e.retryAfter>300;
 console.log('CATCHUP 503',e.fatal?'STOP':gateway?'UNSTRUCTURED':'UPSTREAM', 'RETRY AFTER SEC',e.retryAfter);
}
function recover(e){
 if(e.fatal || !(e.transport || e.transient || [408,502,504,522,524].includes(e.status)))throw e;
 if(e.status===503){
  if(e.gateway&&++gatewayFailures>3)throw Error('UNRESOLVED_GATEWAY_503');
  verifyAfter503=true;
 }
 if(++errors>=8)throw Error('NO_CONFIRMED_PROGRESS');
 streak=0;
 if(e.stage==='CATCHUP'){
  probe=true;
  batch=1;
 }
 return Math.max(e.retryAfter||0,Math.min(120,(e.gateway?15:e.transient?5:15)*2**(errors-1)));
}
const samples=[];
const targetPerMinute=90;
let windowRate=0;
function nextDelay(blocks,elapsed,rate){
 // Only pace successful batches. Never override busy, quota or error waits.
 if(rate<targetPerMinute)return 150;
 return Math.max(150,Math.min(750,Math.round(blocks*60000/targetPerMinute-elapsed)));
}
function adjustBatch(r){
 if(r.retryable){adapt(true);return;}
 if(r.budgetStopped||r.timeStopped){
  batch=Math.max(6,Math.min(batch,r.blocks||6));
  streak=0;
  return;
 }
 if(r.blocks===batch)adapt(false);
}
function adapt(partial){
 if(partial){batch=Math.max(6,Math.floor(batch/2));streak=0;}
 else if(++streak>=2){batch=Math.min(12,batch+2);streak=0;}
}
function busyDelay(ms){
 return Number.isFinite(ms)&&ms>0?Math.max(5000,Math.min(30000,ms)):10000;
}
const EXPECTED_DB='b8b96f76-adfc-43ee-b00c-6e16230c30e6';

const mainToken=process.env.CLOUDFLARE_API_TOKEN;
const analyticsToken=process.env.CLOUDFLARE_ANALYTICS_TOKEN;
const workerToken=process.env.CLOUDFLARE_WORKER_TOKEN;

let version=null;
let root,account,db,secret='';
let expiry=0,calls=0,total=0,errors=0,authGrace=0;
let quotaTime=0,statusTime=0,initial=null;
let stop=false;

process.on('SIGINT',()=>stop=true);
process.on('SIGTERM',()=>stop=true);

const running=()=>!stop&&Date.now()<END-120000;

const sleep=ms=>new Promise(r=>setTimeout(r,
 Math.max(0,Math.min(ms,END-Date.now()-120000))
));

async function http(url,options={},timeout=20000){
 const stage=url===SITE+'/api/internal/tron-catchup'?'CATCHUP':
  url===SITE+'/api/health'?'HEALTH':url.endsWith('/query')?'D1':
  url.endsWith('/graphql')?'QUOTA':url.includes('getnowblock')?'TRON':'CLOUDFLARE';
 let r;
 try{
  r=await fetch(url,{
   ...options,
   redirect:'error',
   signal:AbortSignal.timeout(timeout)
  });
 }catch(err){
  const code=err?.cause?.code;
  const kind=err?.name==='TimeoutError'?'TIMEOUT':
   ['ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT'].includes(code)?code:'FETCH_FAILED';
  console.log('REQUEST FAILED',stage,kind);
  throw Object.assign(Error(kind),{stage,transport:kind!=='FETCH_FAILED'});
 }

 if(!r.ok){
  const e=Error('HTTP_'+r.status);
  e.status=r.status;
  e.stage=stage;
  console.log('REQUEST FAILED',stage,r.status);
  if(stage==='CATCHUP'&&r.status===503){
   const body=await r.text().catch(()=>{throw Error('UNREADABLE_503');});
   classify503(e,body,r.headers.get('retry-after'));
   const ray=r.headers.get('cf-ray');
   if(/^[a-f0-9]{12,24}(-[A-Z]{3})?$/i.test(ray||''))console.log('CF RAY',ray);
   throw e;
  }
  try{
   const j=await r.json();
   console.log('API ERROR CODES:',
    j.errors?.map(x=>x.code??'UNKNOWN'));
  }catch{}
  throw e;
 }

 try{return await r.json();}catch{throw Error('INVALID_RESPONSE_'+stage);}
}

async function cf(path,method='GET',body,token=mainToken){
 const j=await http(API+path,{
  method,
  headers:{
   Authorization:'Bearer '+token,
   'Content-Type':'application/json'
  },
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 });

 assert(j.success,'CLOUDFLARE_API_FAILED');
 return j.result;
}

async function health(expected){
 const h=await http(SITE+'/api/health');

 assert(
  h.ok===true&&
  h.release==='trc20-hd-v2'&&
  h.scannerCatchupHops===3&&
  h.scannerTurboBuild==='turbo-v2'&&
  h.financialScanner===true&&
  h.hdV2Configured===true&&
  h.publicDeposits===false&&
  h.manualDeposits===false&&
  typeof h.workerVersion==='string',
  'UNSAFE_DEPLOYMENT'
 );

 if(expected)assert.equal(h.workerVersion,expected,
 'WORKER_VERSION_CHANGED');

 assert(Math.abs(Date.now()-Date.parse(h.time))<120000,
 'INVALID_SERVER_TIME');

 return h;
}

async function quota(){
 const d=new Date().toISOString().slice(0,10);
 const query=`{viewer{
 accounts(filter:{accountTag:"${account}"}){
 d1AnalyticsAdaptiveGroups(limit:10000,
 filter:{date_geq:"${d}",date_leq:"${d}"}){
 sum{rowsRead rowsWritten}
 }}}}`;

 const j=await http(API+'/graphql',{
  method:'POST',
  headers:{
   Authorization:'Bearer '+analyticsToken,
   'Content-Type':'application/json'
  },
  body:JSON.stringify({query})
 });

 const rows=j.data?.viewer?.accounts?.[0]
 ?.d1AnalyticsAdaptiveGroups;

 assert(!j.errors?.length&&Array.isArray(rows),
  'ANALYTICS_FAILED');

 if(!rows.length)return false;

 let read=0,write=0;

 for(const x of rows){
  assert(Number.isFinite(x.sum?.rowsRead));
  assert(Number.isFinite(x.sum?.rowsWritten));
  read+=x.sum.rowsRead;
  write+=x.sum.rowsWritten;
 }

 console.log('D1 READ:',read,'WRITE:',write);

 if(read>=4000000||write>=80000){
  console.log('QUOTA PAUSE');
  return false;
 }

 quotaTime=Date.now();
 return true;
}

async function status(){
 await health(version);

 const rows=await cf(
  root+'/d1/database/'+db+'/query',
  'POST',{
   sql:"SELECT last_block FROM blockchain_scan_cursors WHERE network='TRC20'"
  }
 );

 assert(rows[0]?.success,'D1_QUERY_FAILED');

 const scanner=rows[0]?.results?.[0]?.last_block;
 const t=process.env.CHAINSTACK_TRON_TOKEN;

 const block=t
 ?await http(
 'https://tron-mainnet.core.chainstack.com/walletsolidity/getnowblock',
 {method:'POST',
  headers:{
   'Content-Type':'application/json',
   'x-token':t
  },body:'{}'})
 :await http(
 'https://api.trongrid.io/walletsolidity/getnowblock',
 {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}
 );

 const raw=block.block_header?.raw_data;
 const network=raw?.number;

 assert(
  Number.isSafeInteger(scanner)&&
  Number.isSafeInteger(network)&&
  network>=scanner&&
  Number.isFinite(raw.timestamp)&&
  Date.now()-raw.timestamp<180000&&
  raw.timestamp<=Date.now()+30000,
  'INVALID_NETWORK_HEIGHT'
 );

 progress(scanner);
 const lag=network-scanner;
 const now=Date.now();

 if(!initial)initial={lag,time:now,scanner,network};

 const minutes=(now-initial.time)/60000;
 const rate=minutes>0?(initial.lag-lag)/minutes:0;

 console.log('===== LIVE =====');
 console.log('SCANNER:',scanner,'NETWORK:',network);
 console.log('LAG:',lag,'TURBO TOTAL:',total);
 console.log('CALLS:',calls+'/1240');

 if(minutes>=2){
  console.log('SCANNER BLOCKS/MIN:',((scanner-initial.scanner)/minutes).toFixed(2));
  console.log('NETWORK BLOCKS/MIN:',((network-initial.network)/minutes).toFixed(2));
  console.log('LAG REDUCTION/MIN:',rate.toFixed(2));
  if(rate>0)console.log('ETA HOURS:',(Math.max(0,lag-40)/rate/60).toFixed(2));
 }

 samples.push({now,scanner,lag});
 while(samples.length>2&&samples[1].now<=now-300000)samples.shift();
 const first=samples[0], elapsed=(now-first.now)/60000;
 if(elapsed>=1){
  windowRate=(scanner-first.scanner)/elapsed;
  console.log('TARGET/MIN:',targetPerMinute,'WINDOW RATE:',windowRate.toFixed(2));
  console.log('WINDOW MIN:',elapsed.toFixed(2),'SPEED/MIN:',((scanner-first.scanner)/elapsed).toFixed(2),'NET/MIN:',((first.lag-lag)/elapsed).toFixed(2));
 }
 statusTime=now;
 return lag;
}

async function liveGuards(){
 const settings=await cf(root+'/workers/scripts/crypto-wallet/settings','GET',undefined,workerToken);
 assert(Array.isArray(settings?.bindings),'LIVE_BINDINGS_UNAVAILABLE');
 const b=new Map(settings.bindings.map(v=>[v.name,v]));
 const flags={VELTRIX_CHAIN_CREDIT_ENABLED:'true',VELTRIX_SCANNER_DRY_RUN:'false',VELTRIX_DEPOSITS_ENABLED:'false',VELTRIX_MANUAL_DEPOSITS_ENABLED:'false',VELTRIX_PUBLIC_DEPOSITS_READY:'false',VELTRIX_DEPOSITS_PAUSED:'true',VELTRIX_MAINTENANCE_MODE:'false'};
 for(const [name,value] of Object.entries(flags)){
  assert(b.get(name)?.type==='plain_text' && b.get(name).text===value,'LIVE_FLAG_MISMATCH_'+name);
 }
 assert(settings.bindings.some(v=>v.type==='d1'&&(v.database_id??v.id)===EXPECTED_DB),'LIVE_DB_BINDING_MISMATCH');
 console.log('PASS: LIVE FINANCIAL GUARDS AND DB BINDING');
}

async function renew(){
 await liveGuards();
 await health(version);

 const previous=version;
 secret=randomBytes(32).toString('hex');
 expiry=Math.min(Date.now()+17100000,END);

 const binding=(name,text)=>({
  name,
  type:'secret_text',
  text:String(text)
 });

 try{
  await cf(
   root+'/workers/scripts/crypto-wallet/secrets-bulk',
   'PATCH',{
    secrets:{
     VELTRIX_CATCHUP_SECRET:
      binding('VELTRIX_CATCHUP_SECRET',secret),
     VELTRIX_CATCHUP_UNTIL:
      binding('VELTRIX_CATCHUP_UNTIL',expiry)
    }
   },workerToken
  );
 }catch(e){
  throw Error('SECRET_UPDATE_STOP_'+(e.status||'UNCONFIRMED'));
 }

 for(let i=0;i<18&&running();i++){
  await sleep(10000);
  let h;
  try{h=await health()}catch(e){
   if(e.code==='ERR_ASSERTION')throw e;
   continue;
  }
  if(h.workerVersion!==previous){
   version=h.workerVersion;
   console.log('WAITING FOR SECRET PROPAGATION');
   authGrace=Date.now()+120000;
   await sleep(30000);
   await health(version);
   await liveGuards();
   return;
  }
 }

 throw Error('SECRET_VERSION_UNCONFIRMED');
}

async function run(){
 assert(mainToken,'MAIN_TOKEN_MISSING');

 for(const t of [analyticsToken,workerToken])
  assert(/^[A-Za-z0-9_-]{30,200}$/.test(t||''),
   'TOKEN_FORMAT_INVALID');

 assert(running(),'DEADLINE_REACHED');

 const git=(...args)=>execFileSync('git',args,{
  encoding:'utf8'
 });

 assert(git('diff','--name-only','0283422','HEAD','--','cloudflare','wrangler.jsonc').trim()==='',
 'SOURCE_CHANGED');

 const s=git('show','HEAD:cloudflare/tron-sync.js');
 const c=git('show','HEAD:cloudflare/tron-cursor.js');
 const t=git('show','HEAD:cloudflare/tron-catchup.js');
 const w=git('show','HEAD:wrangler.jsonc');

 assert(
  s.includes('acquireTronLock')&&
  s.includes('releaseTronLock')&&
  s.includes('BLOCK_CONTINUITY_ERROR')&&
  c.includes('CURSOR_CONFLICT')&&
  c.includes('blockchain_scan_locks')&&
  t.includes('await scan(env,18)')&&
  t.includes('VELTRIX_CATCHUP_UNTIL')&&
  t.includes('VELTRIX_DEPOSITS_PAUSED')&&
  w.includes('"VELTRIX_DEPOSITS_ENABLED": "false"')&&
  w.includes('"VELTRIX_PUBLIC_DEPOSITS_READY": "false"')&&
  w.includes('"VELTRIX_MANUAL_DEPOSITS_ENABLED": "false"')&&
  w.includes('"VELTRIX_DEPOSITS_PAUSED": "true"'),
 'SOURCE_GUARD_FAILED');

 version=(await health(EXPECTED_DEPLOYMENT)).workerVersion;

 const a=await cf('/accounts');
 assert(a.length===1,'ACCOUNT_MISMATCH');

 account=a[0].id;
 root='/accounts/'+account;

 const databases=await cf(
  root+'/d1/database?name=crypto-wallet-db'
 );

 db=databases.find(x=>x.name==='crypto-wallet-db')?.uuid;
 assert.equal(db,EXPECTED_DB,'D1_MISMATCH');

 await cf(
  root+'/workers/scripts/crypto-wallet/secrets',
  'GET',undefined,workerToken
 );

 await liveGuards();
 console.log('PASS: WORKER TOKEN');
 console.log('PASS: SOURCE AND DATABASE');

 while(running()&&calls<1240){
  try{
   if(Date.now()-quotaTime>=300000){
    if(!await quota()){
     await sleep(300000);
     continue;
    }
   }

   if(verifyAfter503){
    await liveGuards();
    statusTime=0;
    verifyAfter503=false;
   }
   if(observeHeight||Date.now()-statusTime>=60000){
    const lag=await status();
    if(!observeHeight&&lag<=40){
     console.log('===== CATCHUP TARGET REACHED =====');
     return;
    }
   }

   if(observeRange()){
    if(observeHeight)await sleep(30000);
    continue;
   }
   if(!running())break;
   if(!expiry){try{await renew();}catch{throw Error('SECRET_RENEWAL_UNCONFIRMED');}statusTime=0;continue;}
   if(Date.now()+120000>=expiry)break;
   if(!running())break;

   calls++;
   const callStart=performance.now();

   const r=await http(
    SITE+'/api/internal/tron-catchup',
    {method:'POST',
     headers:{
      Authorization:'Bearer '+secret,
      'Content-Type':'application/json'
     },body:JSON.stringify({limit:batch})},
    90000
   );

   assert(r.ok===true,'TURBO_RESPONSE_INVALID');

   if(calls===1)
    console.log('===== TURBO AUTHENTICATED =====');

   if(r.busy){
    const delay=busyDelay(r.retryAfterMs);
    console.log('BUSY - SAFE WAIT MS',delay);
    await sleep(delay);
    continue;
   }

   assert(
    Number.isInteger(r.blocks)&&
    r.blocks>=0&&r.blocks<=batch,
    'BLOCK_COUNT_INVALID'
   );

   total+=r.blocks;
   if(r.blocks>0){progress(r.lastBlock);gatewayFailures=0;}
   if(probe){
    if(r.blocks>0&&!r.retryable){batch=3;probe=false;}
   }else adjustBatch(r);
   console.log('NEXT LIMIT:',batch,'ELAPSED MS:',Number(r.elapsedMs)||0);

   console.log(
    'BLOCKS:',r.blocks,
    'TOTAL:',total,
    'HEIGHT:',r.lastBlock
   );

   if(r.more===false||r.blocks===0){
    if(await status()<=40){
     console.log('===== CATCHUP TARGET REACHED =====');
     return;
    }
    await sleep(10000);
   }else{
    await sleep(r.retryable?5000:nextDelay(r.blocks,performance.now()-callStart,windowRate));
   }

  }catch(e){
   if(e.stage==='CATCHUP'&&e.status===404&&Date.now()<authGrace&&running()){
    await health(version);
    console.log('WAITING FOR TURBO AUTHENTICATION');
    await sleep(10000);
    continue;
   }
   if(e.observeOnly && e.stage==='CATCHUP' && e.status===503 && highWater!==null && ++ambiguousStops<=2){
    observeHeight=highWater+batch;
    observeUntil=Date.now()+600000;
    console.log('PAUSE TURBO: CHECK D1 ONLY UNTIL HEIGHT',observeHeight);
    await sleep(Math.max(30,e.retryAfter)*1000);
    continue;
   }
   if(
    e.fatal||e.code==='ERR_ASSERTION'||
    [401,403,404,409,429].includes(e.status)||
    /SECRET|QUOTA|ANALYTICS|D1_QUERY/.test(e.message)
   )throw e;

   const wait=recover(e);
   statusTime=0;
   console.log('RETRY STAGE:',e.stage,'NEXT LIMIT:',batch,'NO PROGRESS:',errors);
   console.log('NETWORK RETRY:',wait,'SEC');

   await sleep(wait*1000);
  }
 }

 console.log('SAFE STOP: DEADLINE OR CALL LIMIT');
 console.log('TOTAL TURBO BLOCKS:',total);
 console.log('FULL SYNC NOT VERIFIED');
 process.exitCode=1;
}

run().catch(e=>{
 console.log('SAFE STOP:',e.message);
 process.exitCode=1;
}).finally(()=>{
 secret='';
 console.log('PUBLIC DEPOSITS REMAIN CLOSED');
});
