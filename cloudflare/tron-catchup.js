import {syncTronDeposits} from './tron-sync.js';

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

 const secret=String(
  env.VELTRIX_CATCHUP_SECRET||''
 );

 const expiry=Number(
  env.VELTRIX_CATCHUP_UNTIL||0
 );

 const now=Date.now();

 if(req.method!=='POST' ||
    !Number.isSafeInteger(expiry) ||
    expiry<=now ||
    expiry-now>18000000 ||
    !/^[a-f0-9]{64}$/.test(secret))
  return reply({ok:false},404);

 const supplied=String(
  req.headers.get('Authorization')||''
 ).replace(/^Bearer /,'');

 if(!await verify(supplied,secret))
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

  const r=await scan(env,18);

  return reply({
   ok:true,
   blocks:r.blocks||0,
   lastBlock:r.lastBlock||null,
   more:r.more===true,
   busy:r.skipped===true,
   elapsedMs:r.elapsedMs||0
  });

 }catch(error){

  console.error(
   'VELTRIX_CATCHUP_ERROR',
   error?.message||'UNKNOWN'
  );

  return reply({ok:false},503);
 }
}
