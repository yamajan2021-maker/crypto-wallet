import {tronRequest,getConfirmedHeight} from './tron-provider.js';
import {extractUsdtTransfers} from './tron-events.js';

export async function scanBlock(env,height,previousHash=null,deferSender=false){

 if(!Number.isSafeInteger(height)||height<=0){
  throw new Error('INVALID_BLOCK_HEIGHT');
 }

 const results=await Promise.allSettled([
  tronRequest(env,'getblockbynum',{num:height}),
  tronRequest(env,'gettransactioninfobyblocknum',{num:height})
 ]);
 for(const result of results)if(result.status==='rejected')throw result.reason;
 const [block,receipts]=results.map(result=>result.value);

 const header=block.block_header?.raw_data;
 const hash=String(block.blockID||'').toLowerCase();

 if(header?.number!==height ||
    !/^[a-f0-9]{64}$/.test(hash)){
  throw new Error('INVALID_BLOCK');
 }

 if(previousHash &&
    String(header.parentHash).toLowerCase()!==
    previousHash.toLowerCase()){
  throw new Error('BLOCK_CONTINUITY_ERROR');
 }



 if(!Array.isArray(receipts)){
  throw new Error('INVALID_RECEIPTS');
 }

 const transactions=block.transactions||[];

 const txids=new Set(
  transactions.map(t=>String(t.txID).toLowerCase())
 );

 if(txids.size!==transactions.length ||
    receipts.length!==txids.size){
  throw new Error('INCOMPLETE_RECEIPTS');
 }

 const received=new Set();
 const events=new Set();
 const transfers=[];

 for(const receipt of receipts){

  const txid=String(receipt.id||'').toLowerCase();

  if(!txids.has(txid) ||
     received.has(txid) ||
     Number(receipt.blockNumber)!==height){
   throw new Error('INVALID_TRANSACTION_RECEIPT');
  }

  received.add(txid);

  for(const transfer of extractUsdtTransfers(receipt,block,deferSender)){

   if(events.has(transfer.eventId)){
    throw new Error('DUPLICATE_EVENT');
   }

   events.add(transfer.eventId);
   transfers.push({transfer,receipt});
  }
 }

 return {
  height,
  hash,
  parentHash:String(header.parentHash).toLowerCase(),
  transactions:transactions.length,
  transfers
 };
}

export async function scanRange(env,start,end,previousHash=null){

 if(!Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start<=0 || end<start || end-start>=20){
  throw new Error('INVALID_SCAN_RANGE');
 }

 const confirmed=await getConfirmedHeight(env);

 if(end>confirmed){
  throw new Error('BLOCK_NOT_CONFIRMED');
 }

 const results=[];

 for(let height=start;height<=end;height++){

  const result=await scanBlock(env,height,previousHash);

  results.push(result);
  previousHash=result.hash;
 }

 return results;
}
