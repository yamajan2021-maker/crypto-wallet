export async function findKnownRecipients(DB,transfers){

 const addresses=[...new Set(
  transfers.map(item=>item.transfer.to)
 )];

 const known=new Set();
 const chunkSize=2000;

 for(let i=0;i<addresses.length;i+=chunkSize){

  const chunk=addresses.slice(i,i+chunkSize);

  const result=await DB.prepare(`
   SELECT address
   FROM receive_addresses_v2
   WHERE asset='USDT'
   AND network='TRC20'
   AND address IN (
    SELECT value FROM json_each(?)
   )
  `).bind(JSON.stringify(chunk)).all();

  if(!Array.isArray(result.results)){
   throw new Error('INVALID_ADDRESS_QUERY');
  }

  for(const row of result.results){
   known.add(row.address);
  }
 }

 return known;
}
