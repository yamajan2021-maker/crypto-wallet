export const LEGACY_ADDRESS =
 'TJKio8DGq3akNVXpKLt8Z2titTG17NKaNZ';

export async function recordLegacyTransfers(
 DB,block,address=LEGACY_ADDRESS
){
 const incoming=block.transfers.filter(
  x=>x.transfer.to===address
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
