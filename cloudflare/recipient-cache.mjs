
export async function cachedRecipients(DB,transfers,revision,cache,fallback){
 if(!transfers.length)return new Set();

 if(!Number.isSafeInteger(revision)||revision<0)
 throw new Error('INVALID_ADDRESS_REVISION');

 if(cache.revision!==revision){
  const r=await DB.prepare(
   "SELECT address FROM receive_addresses_v2 WHERE asset='USDT' AND network='TRC20' LIMIT 257"
  ).all();

  if(!Array.isArray(r.results))
   throw new Error('INVALID_ADDRESS_SNAPSHOT');

  if(r.results.some(x=>typeof x.address!=='string'||!x.address))
   throw new Error('INVALID_RECIPIENT');

  const state=await DB.prepare(
   "SELECT revision FROM blockchain_address_state WHERE network='TRC20'"
  ).first();

  if(state?.revision!==revision)
   throw new Error('ADDRESS_STATE_CHANGED');

  cache.addresses=r.results.length<=256
   ?new Set(r.results.map(x=>x.address))
   :null;

  cache.revision=revision;
 }

 if(cache.addresses===null)
  return fallback(DB,transfers);

 return new Set(transfers
  .map(x=>x.transfer.to)
  .filter(address=>cache.addresses.has(address)));
}
