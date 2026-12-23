export async function findKnownRecipients(DB,transfers){

 const addresses=[...new Set(
  transfers.map(item=>item.transfer.to)
 )];

 const known=new Set();

 const chunkSize=90;

 for(let i=0;i<addresses.length;i+=chunkSize){

  const chunk=addresses.slice(i,i+chunkSize);

  const placeholders=chunk.map(()=>'?').join(',');

  const result=await DB.prepare(
   `SELECT address FROM receive_addresses
    WHERE asset='USDT'
    AND network='TRC20'
    AND address IN (${placeholders})`
  ).bind(...chunk).all();

  if(!Array.isArray(result.results)){
   throw new Error('INVALID_ADDRESS_QUERY');
  }

  for(const row of result.results){
   known.add(row.address);
  }
 }

 return known;
}
