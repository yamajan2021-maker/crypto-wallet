'use strict';

const API='https://api.trongrid.io';
const CONTRACT='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
let running=false;

async function get(url,options={}) {
  const headers={Accept:'application/json',...(options.headers||{})};
  if(process.env.TRONGRID_API_KEY) headers['TRON-PRO-API-KEY']=process.env.TRONGRID_API_KEY;
  const r=await fetch(url,{...options,headers});
  if(!r.ok) throw new Error('TRON HTTP '+r.status);
  return r.json();
}

async function scan(db) {
  if(running) return [];
  running=true;
  const credited=[];
  try {
    const {creditConfirmedTransfer}=require('./chain-credit.cjs');
    const addresses=db.prepare(
      "SELECT user_id,address FROM receive_addresses WHERE asset='USDT' AND network='TRC20'"
    ).all();

    for(const item of addresses) {
      const url=new URL(`${API}/v1/accounts/${item.address}/transactions/trc20`);
      url.searchParams.set('only_confirmed','true');
      url.searchParams.set('only_to','true');
      url.searchParams.set('limit','200');
      url.searchParams.set('contract_address',CONTRACT);

      const history=await get(url);
      for(const tx of history.data||[]) {
        if(tx.type!=='Transfer'||tx.to!==item.address||
           tx.token_info?.address!==CONTRACT||
           !/^\d+$/.test(String(tx.value))||!tx.transaction_id) continue;

        const events=await get(`${API}/v1/transactions/${tx.transaction_id}/events?only_confirmed=true`);
        const event=(events.data||[]).find(e=>
          e.transaction_id===tx.transaction_id &&
          e.event_name==='Transfer' &&
          e.contract_address===CONTRACT &&
          Number.isInteger(e.event_index) &&
          e.result?.to===item.address &&
          String(e.result?.value)===String(tx.value) &&
          e.result?.from===tx.from &&
          e._unconfirmed!==true
        );
        if(!event) continue;

        const receipt=await get(`${API}/walletsolidity/gettransactioninfobyid`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({value:tx.transaction_id})
        });
        if(receipt.id!==tx.transaction_id||
           receipt.receipt?.result!=='SUCCESS'||
           Number(receipt.blockNumber)!==Number(event.block_number)) continue;

        const block=await get(`${API}/walletsolidity/getblockbynum`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({num:Number(receipt.blockNumber)})
        });
        const blockHash=block.blockID;
        if(!/^[0-9a-f]{64}$/i.test(String(blockHash||''))) continue;

        const result=creditConfirmedTransfer(db,{
          txHash:tx.transaction_id,
          eventIndex:event.event_index,
          from:tx.from,
          to:item.address,
          amountRaw:String(tx.value),
          decimals:6,
          blockNumber:Number(receipt.blockNumber),
          blockHash,
          contract:CONTRACT
        },receipt);

        if(result.credited) {
          credited.push(result);
          console.log('واریز USDT تأیید و ثبت شد:',result.amount);
        }
      }
    }
  } catch(e) {
    console.error('خطای اسکن TRON:',e.message);
  } finally {
    running=false;
  }
  return credited;
}

module.exports={scan};
