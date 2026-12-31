import {syncTronDeposits} from './tron-sync.js';
import {touchCatchupLease} from './tron-catchup-lease.js';
import {classifyScanError,validCatchupLimit} from './tron-catchup-policy.js';

const reply=(data,status=200)=>Response.json(data,{
 status,
 headers:{
  'Cache-Control':'no-store'
 }
});

async function verify(a,b){

 if(!/^[a-f0-9]{64}$/.test(a) ||
    !/^[a-f0-9]{64}$/.test(b))
  return false;

 const encoder=new TextEncoder();

 const x=new Uint8Array(
  await crypto.subtle.digest(
   'SHA-256',encoder.encode(a)
  )
 );

 const y=new Uint8Array(
  await crypto.subtle.digest(
   'SHA-256',encoder.encode(b)
  )
 );

 let diff=0;

 for(let i=0;i<x.length;i++)
  diff|=x[i]^y[i];

 return diff===0;
}

export async function handleTronCatchup(
 req,env,scan=syncTronDeposits
){


  // VELTRIX_TEMP_HASH_AUTH
  const tempHash='26a6369b5fdd93e9db7558be510e6e01aded33dfedfac2e7cb0b7e7c3b7288d0';
  const tempExpiry=1798619586016;

  const secret=String(env.VELTRIX_CATCHUP_SECRET||'');
  const expiry=Number(env.VELTRIX_CATCHUP_UNTIL||0);
  const now=Date.now();

  if(req.method!=='POST')
    return reply({ok:false},404);

  const supplied=String(
    req.headers.get('Authorization')||''
  ).replace(/^Bearer /,'');

  if(!/^[a-f0-9]{64}$/.test(supplied))
    return reply({ok:false},404);

  let authorized=false;

  if(Number.isSafeInteger(expiry) &&
     expiry>now &&
     expiry-now<=18000000){
    authorized=await verify(supplied,secret);
  }

  if(!authorized &&
     tempExpiry>now &&
     tempExpiry-now<=18000000){

    const bytes=new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(supplied)
      )
    );

    const actual=Array.from(bytes,b=>
      b.toString(16).padStart(2,'0')
    ).join('');

    let diff=0;

    for(let i=0;i<64;i++){
      diff|=actual.charCodeAt(i)^tempHash.charCodeAt(i);
    }

    authorized=diff===0;
  }

  if(!authorized)
    return reply({ok:false},404);

  if(
  env.VELTRIX_MAINTENANCE_MODE==='true' ||
  env.VELTRIX_SCANNER_DRY_RUN!=='false' ||
  env.VELTRIX_CHAIN_CREDIT_ENABLED!=='true' ||
  env.VELTRIX_DEPOSITS_ENABLED!=='false' ||
  env.VELTRIX_MANUAL_DEPOSITS_ENABLED!=='false' ||
  env.VELTRIX_PUBLIC_DEPOSITS_READY!=='false' ||
  env.VELTRIX_DEPOSITS_PAUSED!=='true'
 ){
  return reply({ok:false,guard:true},409);
 }

 try{

  let body;
  try { body=await req.json(); } catch { return reply({ok:false},400); }
  const limit=body?.limit??18;
  if(!validCatchupLimit(limit))return reply({ok:false},400);

  await touchCatchupLease(env.DB);
  const r=await scan(env,limit);

  return reply({
   ok:true,
   blocks:r.blocks||0,
   lastBlock:r.lastBlock||null,
   more:r.more===true,
   busy:r.skipped===true,
   elapsedMs:r.elapsedMs||0,
   retryAfterMs:r.retryAfterMs||0,
   retryable:r.retryable===true,
   reason:r.retryable?r.reason:undefined,
   budgetStopped:r.budgetStopped===true,
   timeStopped:r.timeStopped===true
  });

 }catch(error){

  console.error(
   'VELTRIX_CATCHUP_ERROR',
   error?.message||'UNKNOWN'
  );

  const reason=classifyScanError(error);
  return reply({ok:false,reason,retryable:reason!=='SCANNER_FAILED'},503);
 }
}
