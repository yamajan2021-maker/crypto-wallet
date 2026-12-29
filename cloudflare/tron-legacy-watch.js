export const LEGACY_ADDRESS =
 'TJKio8DGq3akNVXpKLt8Z2titTG17NKaNZ';

export async function recordLegacyTransfers(
 DB,block,address=LEGACY_ADDRESS,retired=null
){
 if(!block.transfers.length)return 0;
 // Never credit old unrecoverable addresses. Record any incoming transfers separately.
 if(retired===null){
  const recipients=[...new Set(block.transfers.map(x=>x.transfer.to))];
  const rows=await DB.prepare("SELECT address FROM receive_addresses WHERE asset='USDT' AND network='TRC20' AND address IN (SELECT value FROM json_each(?))").bind(JSON.stringify(recipients)).all();
  if(!Array.isArray(rows.results))throw Error('RETIRED_ADDRESS_QUERY_FAILED');
  retired=new Set(rows.results.map(x=>x.address));
 }
 const incoming=block.transfers.filter(
  x=>x.transfer.to===address||retired.has(x.transfer.to)
 );

 if(!incoming.length)return 0;

 const statements=incoming.map(({transfer:t})=>
  DB.prepare(`
   INSERT INTO blockchain_legacy_events
   (
    event_id,tx_hash,event_index,
    block_number,block_hash,
    recipient,amount_raw,observed_at
   )
   VALUES(?,?,?,?,?,?,?,?)
   ON CONFLICT(event_id) DO NOTHING
  `).bind(
   t.eventId,
   t.txHash,
   t.eventIndex,
   block.height,
   block.hash,
   t.to,
   String(t.amountRaw),
   Date.now()
  )
 );

 await DB.batch(statements);

 console.warn(
  'VELTRIX LEGACY TRANSFER DETECTED',
  incoming.length
 );

 return incoming.length;
}
