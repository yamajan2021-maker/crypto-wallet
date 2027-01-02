import {createHash} from 'node:crypto';

const CONTRACT='a614f803b6fd780986a42c78ec9c7f77e6ded13c';

const CONTRACT_BASE58='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

const TOPIC='ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const clean=v=>String(v||'')
 .replace(/^0x/i,'').toLowerCase();

function addressTopic(value){

 const hex=clean(value);

 if(!/^0{24}[a-f0-9]{40}$/.test(hex)){
  throw new Error('INVALID_ADDRESS_TOPIC');
 }

 return hex;
}

function decodeAddress(hex){
 const bytes=Buffer.from('41'+hex.slice(-40),'hex');

 const checksum=createHash('sha256').update(
  createHash('sha256').update(bytes).digest()
 ).digest().subarray(0,4);

 let n=BigInt('0x'+Buffer.concat(
  [bytes,checksum]
 ).toString('hex'));

 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

 let result='';

 while(n>0n){
  result=alphabet[Number(n%58n)]+result;
  n/=58n;
 }

 return result;
}

export function extractUsdtTransfers(receipt,block,deferSender=false){

 if(receipt?.receipt?.result!=='SUCCESS' ||
    receipt?.result==='FAILED'){
  return [];
 }

 const txHash=clean(receipt.id);
 const blockHash=clean(block.blockID);
 const blockNumber=block.block_header?.raw_data?.number;

 if(!/^[a-f0-9]{64}$/.test(txHash) ||
    !/^[a-f0-9]{64}$/.test(blockHash) ||
    !Number.isSafeInteger(blockNumber) ||
    blockNumber<=0 ||
    Number(receipt.blockNumber)!==blockNumber){
  throw new Error('INVALID_RECEIPT_BLOCK');
 }

 const transfers=[];

 for(const [eventIndex,log] of
     (receipt.log||[]).entries()){

  if(clean(log.address)!==CONTRACT)continue;

  const topics=log.topics||[];

  if(clean(topics[0])!==TOPIC)continue;

  if(topics.length!==3){
   throw new Error('INVALID_TRANSFER_TOPICS');
  }

  const raw=clean(log.data);

  if(!/^[a-f0-9]{64}$/.test(raw)){
   throw new Error('INVALID_TRANSFER_AMOUNT');
  }

  const amount=BigInt('0x'+raw);

  if(amount===0n)continue;

  // Reject malformed topics now, even if the recipient is unknown.
  const senderTopic=addressTopic(topics[1]);
  const to=decodeAddress(addressTopic(topics[2]));
  const transfer={
   eventId:`TRC20:${txHash}:${eventIndex}`,
   txHash,
   eventIndex,
   blockNumber,
   blockHash,
   contract:CONTRACT_BASE58,
   to,
   amountRaw:amount.toString(),
   decimals:6
  };
  if(deferSender){
   let sender;
   Object.defineProperty(transfer,'from',{enumerable:true,get(){
    return sender??=decodeAddress(senderTopic);
   }});
  }else transfer.from=decodeAddress(senderTopic);
  transfers.push(transfer);
 }

 return transfers;
}
