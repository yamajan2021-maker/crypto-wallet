import {cachedRecipients} from './recipient-cache.mjs';
import {recordLegacyTransfers} from './tron-legacy-watch.js';
import {createScannerBudget} from './tron-db-budget.js';
import {
 acquireTronLock,
 renewTronLock,
 releaseTronLock
} from './tron-lock.js';
import {findKnownRecipients} from './tron-address-filter.js';
import {getConfirmedHeight,TRON_REQUEST_BUDGET} from './tron-provider.js';
import {scanBlock} from './tron-scanner.js';
import {getCursor,advanceCursor} from './tron-cursor.js';
import {creditConfirmedTransfer} from './chain-credit.js';
import {RETRYABLE_SCAN_REASONS} from './tron-catchup-policy.js';

export async function syncTronDeposits(env,limit=5){
 env=Object.assign(Object.create(env),{
   [TRON_REQUEST_BUDGET]:{used:0}
  });

 const recipientCache={revision:null,addresses:null};


 const dryRun=env.VELTRIX_SCANNER_DRY_RUN==='true';

 if(dryRun && (
  env.VELTRIX_CHAIN_CREDIT_ENABLED==='true' ||
  env.VELTRIX_DEPOSITS_ENABLED==='true'
 )){
  throw new Error('UNSAFE_DRY_RUN_CONFIGURATION');
 }

 if(!dryRun && env.VELTRIX_CHAIN_CREDIT_ENABLED!=='true'){
  return {enabled:false};
 }

 if(!Number.isSafeInteger(limit)||limit<1||limit>20){
  throw new Error('INVALID_SYNC_LIMIT');
 }

 const rawDB=env.DB;
  const budget=createScannerBudget(rawDB,44);
  const DB=budget.DB;

 const lockTTL=dryRun?90000:75000;
    const started=Date.now();
    const owner=await acquireTronLock(DB,lockTTL);

 if(!owner){
  const lock=await rawDB.prepare("SELECT expires_at FROM blockchain_scan_locks WHERE network='TRC20'").first();
  const remaining=Number(lock?.expires_at)-Date.now();
  const retryAfterMs=Number.isFinite(remaining)?Math.max(5000,Math.min(30000,remaining)):5000;
  return {enabled:true,skipped:true,reason:'SCANNER_BUSY',retryAfterMs};
 }

 try{

 let cursor=await getCursor(DB);

 if(!cursor){
  throw new Error('SCAN_CURSOR_NOT_INITIALIZED');
 }

 const confirmed=await getConfirmedHeight(env);

 if(cursor.height>confirmed){
  throw new Error('CURSOR_AHEAD_OF_CHAIN');
 }

 const end=Math.min(confirmed,cursor.height+limit);

 const stats={
  enabled:true,
   dryRun,
   blocks:0,
  transfers:0,
  credited:0,
  duplicates:0,
  unknown:0,
  lastBlock:cursor.height
 };

 let lastRenew=Date.now();
 const prefetched=new Map();
 // Avoid the legacy address lookup for idle runs and empty blocks.
 let retired;
  async function renewIfNeeded(){
   if(Date.now()-lastRenew>=20000){
    await renewTronLock(DB,owner,lockTTL);
    lastRenew=Date.now();
   }
  }

  try{
    while(cursor.height<end){
        if(Date.now()-started>=(dryRun?25000:45000)){
            stats.timeStopped=true;
            break;
        }

await renewIfNeeded();


// VELTRIX_BOUNDED_PREFETCH
let block;

{
 const next=cursor.height+1;

 if(!prefetched.has(next)){
  const heights=[];
  for(let h=next;h<=Math.min(end,next+2);h++){
   heights.push(h);
  }

  const results=await Promise.allSettled(
   heights.map(h=>scanBlock(env,h,null,true))
  );

  for(let i=0;i<heights.length;i++){
   prefetched.set(heights[i],results[i]);
  }
 }

 const item=prefetched.get(next);
 prefetched.delete(next);

 if(item.status!=='fulfilled'){
  throw item.reason;
 }

 block=item.value;

 if(block.height!==next ||
    block.parentHash!==cursor.hash){
  throw new Error('BLOCK_CONTINUITY_ERROR');
 }
}



  const state=await DB.prepare(
      "SELECT revision FROM blockchain_address_state WHERE network='TRC20'"
    ).first();

    const revision=state?.revision;

    if(!Number.isSafeInteger(revision)||revision<0){
      throw new Error('ADDRESS_STATE_UNAVAILABLE');
    }

    if(block.transfers.length && retired===undefined){
      const oldRows=await DB.prepare("SELECT address FROM receive_addresses WHERE asset='USDT' AND network='TRC20' LIMIT 257").all();
      if(!Array.isArray(oldRows.results))throw Error('RETIRED_ADDRESS_STATE_UNAVAILABLE');
      retired=oldRows.results.length<=256?new Set(oldRows.results.map(r=>r.address)):null;
    }
    await recordLegacyTransfers(DB,block,undefined,retired);

      // VELTRIX_BATCH_ADDRESS_FILTER
  const known=await cachedRecipients(DB,block.transfers,revision,recipientCache,findKnownRecipients);

  for(const {transfer,receipt} of block.transfers){

   stats.transfers++;

   if(!known.has(transfer.to)){
    stats.unknown++;
    continue;
   }



   if(dryRun){
    throw new Error('DRY_RUN_KNOWN_DEPOSIT_FOUND');
   }

   const result=await creditConfirmedTransfer(
    DB,transfer,receipt,owner
   );

   if(result.credited){
    stats.credited++;
   }else if(result.duplicate){
    stats.duplicates++;
   }else if(result.reason==='UNKNOWN_ADDRESS'){
    stats.unknown++;
   }else{
    throw new Error('UNEXPECTED_CREDIT_RESULT');
   }
  }

  await renewIfNeeded();
  cursor=await advanceCursor(DB,cursor,block,owner,revision);

  stats.blocks++;
  stats.lastBlock=cursor.height;
 }


    }catch(error){
      if(RETRYABLE_SCAN_REASONS.has(error.message) && stats.blocks>0){
        stats.retryable=true;
        stats.reason=error.message;
      }else{
      if(![
   'SCANNER_DB_BUDGET_EXHAUSTED',
   'TRON_REQUEST_BUDGET_EXHAUSTED'
  ].includes(error.message) ||
         stats.blocks===0){
        throw error;
      }
      stats.budgetStopped=true;
      }
    }

    stats.more=cursor.height<confirmed;
    stats.dbOperations=budget.used();
    stats.elapsedMs=Date.now()-started;

    return stats;


 }catch(error){
        console.error('VELTRIX_SCANNER_ERROR',{
            reason:error?.message||'UNKNOWN',
            elapsedMs:Date.now()-started,
            dryRun
        });
        throw error;
    }finally{
        await releaseTronLock(rawDB,owner);
 }
}
