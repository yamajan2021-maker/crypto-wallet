const NETWORK='TRC20';

function validate(height,hash){
 if(!Number.isSafeInteger(height)||height<=0){
  throw new Error('INVALID_CURSOR_HEIGHT');
 }
 if(!/^[a-f0-9]{64}$/.test(String(hash))){
  throw new Error('INVALID_CURSOR_HASH');
 }
}

export async function getCursor(DB){

 const row=await DB.prepare(
  `SELECT last_block,last_block_hash
   FROM blockchain_scan_cursors
   WHERE network=?`
 ).bind(NETWORK).first();

 if(!row)return null;

 const height=Number(row.last_block);
 const hash=row.last_block_hash;

 validate(height,hash);

 return {height,hash};
}

export async function initializeCursor(DB,height,hash){

 validate(height,hash);

 await DB.prepare(
  `INSERT INTO blockchain_scan_cursors
   (network,last_block,last_block_hash,updated_at)
   VALUES (?,?,?,?)
   ON CONFLICT(network) DO NOTHING`
 ).bind(NETWORK,height,hash,Date.now()).run();

 return getCursor(DB);
}

export async function advanceCursor(DB,previous,block,owner,revision){

 if(!Number.isSafeInteger(revision)||revision<0){
    throw new Error('INVALID_ADDRESS_REVISION');
  }
  validate(previous.height,previous.hash);
 validate(block.height,block.hash);

 if(block.height!==previous.height+1 ||
    block.parentHash!==previous.hash){
  throw new Error('CURSOR_CONTINUITY_ERROR');
 }

 const result=await DB.prepare(
  `UPDATE blockchain_scan_cursors
   SET last_block=?,last_block_hash=?,updated_at=?
   WHERE network=? AND last_block=?
   AND last_block_hash=?
     AND EXISTS(
       SELECT 1 FROM blockchain_address_state
       WHERE network='TRC20' AND revision=?
     )
      AND EXISTS(
       SELECT 1 FROM blockchain_scan_locks
       WHERE network='TRC20'
        AND owner=?
        AND expires_at>
         CAST(strftime('%s','now') AS INTEGER)*1000
      )`
 ).bind(
  block.height,block.hash,Date.now(),
  NETWORK,previous.height,previous.hash,revision,owner
 ).run();

 if(Number(result.meta?.changes)!==1){
  throw new Error('CURSOR_CONFLICT');
 }

 return {height:block.height,hash:block.hash};
}
