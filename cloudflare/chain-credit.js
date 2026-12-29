import {extractUsdtTransfers} from './tron-events.js';

const CONTRACT='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

export async function creditConfirmedTransfer(DB,t,receipt,lockOwner){

 const txHash=String(t.txHash||'').toLowerCase();
 const blockHash=String(t.blockHash||'').toLowerCase();
 const raw=String(t.amountRaw||'');
 const index=t.eventIndex;

 if(
  !/^[a-f0-9]{64}$/.test(txHash) ||
  !/^[a-f0-9]{64}$/.test(blockHash) ||
  !Number.isSafeInteger(index) ||
  index<0 ||
  !/^[1-9][0-9]{0,15}$/.test(raw) ||
  BigInt(raw)>9007199254740991n ||
  t.decimals!==6 ||
  t.contract!==CONTRACT ||
  !Number.isSafeInteger(t.blockNumber) ||
  t.blockNumber<=0 ||
  receipt?.receipt?.result!=='SUCCESS' ||
  receipt?.result==='FAILED' ||
  String(receipt?.id||'').toLowerCase()!==txHash ||
  Number(receipt?.blockNumber)!==t.blockNumber
 ){
  throw new Error('INVALID_CONFIRMED_TRANSFER');
 }


 // VELTRIX_RECEIPT_LOG_VERIFICATION
 const verifiedEvents=extractUsdtTransfers(receipt,{
  blockID:blockHash,
  block_header:{raw_data:{number:t.blockNumber}}
 });

 const verified=verifiedEvents.find(
  event=>event.eventIndex===index
 );

 if(
  !verified ||
  verified.txHash!==txHash ||
  verified.amountRaw!==raw ||
  verified.from!==t.from ||
  verified.to!==t.to ||
  verified.contract!==t.contract ||
  verified.decimals!==t.decimals
 ){
  throw new Error('RECEIPT_LOG_MISMATCH');
 }

 const owner=await DB.prepare(`
  SELECT user_id FROM receive_addresses_v2
  WHERE address=? AND asset='USDT'
  AND network='TRC20'
 `).bind(t.to).first();

 if(!owner){
  return {credited:false,reason:'UNKNOWN_ADDRESS'};
 }

 const uid=owner.user_id;

 // VELTRIX_INTEGER_CHAIN_CREDIT
 const account=await DB.prepare(
  'SELECT balance_units FROM users WHERE id=?'
 ).bind(uid).first();

 if(
  !account ||
  !Number.isSafeInteger(account.balance_units) ||
  account.balance_units<0
 ){
  throw new Error('INTEGER_BALANCE_NOT_INITIALIZED');
 }

 const eventId=`TRC20:${txHash}:${index}`;
 const amount=Number(BigInt(raw))/1e6;
 const now=Date.now();

 const existing=async()=>DB.prepare(`
  SELECT * FROM blockchain_deposits WHERE id=?
 `).bind(eventId).first();

 function replay(row){
  if(
   row.user_id!==uid ||
   row.amount_raw!==raw ||
   row.to_address!==t.to ||
   row.from_address!==t.from ||
   row.block_hash!==blockHash ||
   row.block_number!==t.blockNumber ||
   row.status!=='credited'
  ){
   throw new Error('DEPOSIT_RECONCILIATION_REQUIRED');
  }

  return {credited:false,duplicate:true};
 }

 const previous=await existing();

 if(previous)return replay(previous);

 const entry={
  id:'ledger:'+eventId,
  eventId,
  userId:uid,
  type:'blockchain_deposit',
  amount,
  amountUnits:Number(BigInt(raw)),
  amountRaw:raw,
  currency:'USDT',
  network:'TRC20',
  txHash,
  note:'Confirmed USDT deposit',
  createdAt:new Date(now).toISOString()
 };

 try{

  if(!lockOwner)throw new Error('SCANNER_OWNER_REQUIRED');

  await DB.batch([
   DB.prepare(`

SELECT CASE WHEN
  EXISTS(
    SELECT 1 FROM blockchain_scan_locks
    WHERE network='TRC20'
      AND owner=?
      AND expires_at>
        CAST(strftime('%s','now') AS INTEGER)*1000
  )
  AND EXISTS(
    SELECT 1 FROM users
    WHERE id=?
      AND typeof(balance_units)='integer'
      AND balance_units>=0
      AND balance_units<=?
  )
THEN 1
ELSE abs(-9223372036854775808)
END AS financial_guard
`).bind(
  lockOwner,
  uid,
  Number.MAX_SAFE_INTEGER-Number(BigInt(raw))
),

   DB.prepare(`
    INSERT INTO blockchain_deposits (
     id,user_id,asset,network,tx_hash,
     event_index,token_contract,from_address,
     to_address,amount_raw,decimals,
     block_number,block_hash,status,
     detected_at,confirmed_at,credited_at
    )
    VALUES (
     ?,?,'USDT','TRC20',?,?,?,?,?,?,6,
     ?,?,'credited',?,?,?
    )
   `).bind(
    eventId,uid,txHash,index,CONTRACT,
    t.from,t.to,raw,t.blockNumber,
    blockHash,now,now,now
   ),

   DB.prepare(`
    INSERT INTO ledger
    (id,event_id,user_id,data_json)
    VALUES (?,?,?,?)
   `).bind(
    entry.id,eventId,uid,JSON.stringify(entry)
   ),

   DB.prepare(`
    UPDATE users
    SET balance_units=balance_units+?,
        balance=(balance_units+?)/1000000.0
    WHERE id=?
   `).bind(Number(BigInt(raw)),Number(BigInt(raw)),uid)

  ]);

 }catch(error){

  const duplicate=await existing();

  if(duplicate)return replay(duplicate);

  throw error;
 }

 return {
  credited:true,
  userId:uid,
  eventId,
  amount
 };
}
