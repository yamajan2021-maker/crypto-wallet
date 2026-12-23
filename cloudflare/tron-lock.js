export async function acquireTronLock(DB){
 const owner=crypto.randomUUID();
 const now=Date.now();
 const expires=now+600000;

 const row=await DB.prepare(`
  INSERT INTO blockchain_scan_locks
   (network,owner,expires_at)
  VALUES ('TRC20',?,?)
  ON CONFLICT(network) DO UPDATE SET
   owner=excluded.owner,
   expires_at=excluded.expires_at
  WHERE blockchain_scan_locks.expires_at<=?
  RETURNING owner
 `).bind(owner,expires,now).first();

 return row?.owner===owner ? owner : null;
}

export async function renewTronLock(DB,owner){
 const now=Date.now();

 const result=await DB.prepare(`
  UPDATE blockchain_scan_locks
  SET expires_at=?
  WHERE network='TRC20'
   AND owner=?
   AND expires_at>?
 `).bind(now+600000,owner,now).run();

 if(result.meta?.changes!==1){
  throw new Error('SCANNER_LOCK_LOST');
 }
}

export async function releaseTronLock(DB,owner){
 await DB.prepare(`
  DELETE FROM blockchain_scan_locks
  WHERE network='TRC20' AND owner=?
 `).bind(owner).run();
}
