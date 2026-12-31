// Coordination only: the existing TRC20 financial lock is never bypassed.
const KEY='TRC20_CATCHUP_DRIVER';
export const CATCHUP_LEASE_MS=75000;

export async function touchCatchupLease(DB,now=Date.now()){
  await DB.prepare(`INSERT INTO blockchain_scan_locks(network,owner,expires_at)
    VALUES (?, 'authenticated-catchup', ?)
    ON CONFLICT(network) DO UPDATE SET expires_at=excluded.expires_at`)
    .bind(KEY,now+CATCHUP_LEASE_MS).run();
}

export async function catchupDriverActive(env,now=Date.now()){
  if(env.VELTRIX_MAINTENANCE_MODE==='true' ||
     env.VELTRIX_SCANNER_DRY_RUN!=='false' ||
     env.VELTRIX_CHAIN_CREDIT_ENABLED!=='true' ||
     env.VELTRIX_DEPOSITS_ENABLED!=='false' ||
     env.VELTRIX_MANUAL_DEPOSITS_ENABLED!=='false' ||
     env.VELTRIX_PUBLIC_DEPOSITS_READY!=='false' ||
     env.VELTRIX_DEPOSITS_PAUSED!=='true') return false;
  const row=await env.DB.prepare(
    'SELECT expires_at FROM blockchain_scan_locks WHERE network=?'
  ).bind(KEY).first();
  return Number.isSafeInteger(row?.expires_at) && row.expires_at>now &&
    row.expires_at-now<=CATCHUP_LEASE_MS;
}
