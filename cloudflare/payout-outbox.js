import {toUnits} from './money.js';

// Approve an existing, held withdrawal and create a D1 reservation atomically.
// No private key, network broadcast or balance mutation.
export async function reserveApprovedWithdrawal(DB, row, validateAddress, timestamp=Date.now()) {
  if(!row || typeof row.data_json!=='string')throw Error('WITHDRAWAL_MISSING');
  const w=JSON.parse(row.data_json);
  const units=Number(toUnits(w.amount));
  if(w.id!==row.id || w.userId!==row.user_id || w.status!=='pending' ||
     w.network!=='TRC20' || !Number.isSafeInteger(units) || units<=0 ||
     w.amountUnits!==units || typeof w.address!=='string' ||
     !(await validateAddress(w.address))) throw Error('INVALID_WITHDRAWAL');
  const approved=JSON.stringify({...w,status:'approved',reviewedAt:new Date(timestamp).toISOString()});
  const hold='withdrawal-hold:'+w.id;
  const refund='withdrawal-refund:'+w.id;
  // A missing/stale hold or existing refund makes recipient NULL, which
  // violates the outbox NOT NULL constraint. D1 rolls the whole batch back.
  const eligible=`
    EXISTS(SELECT 1 FROM withdrawals
      WHERE id=? AND user_id=? AND data_json=?)
    AND EXISTS(SELECT 1 FROM users
      WHERE id=? AND kyc_status='verified'
      AND COALESCE(json_extract(extra_json,'$.status'),'active')='active')
    AND EXISTS(SELECT 1 FROM ledger
      WHERE event_id=? AND user_id=?
      AND json_extract(data_json,'$.type')='withdrawal_hold'
      AND json_type(data_json,'$.amountUnits')='integer'
      AND json_extract(data_json,'$.amountUnits')=?)
    AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?)
  `;
  const result=await DB.batch([
    DB.prepare(`
      INSERT INTO blockchain_payout_jobs
      (withdrawal_id,recipient,amount_units,status,txid,created_at,updated_at)
      VALUES (?, CASE WHEN ${eligible} THEN ? ELSE NULL END,
      ?, 'reserved', NULL, ?, ?)
    `).bind(w.id,w.id,w.userId,row.data_json,w.userId,hold,w.userId,-units,refund,
      w.address,units,timestamp,timestamp),
    DB.prepare(`
      UPDATE withdrawals SET data_json=?
      WHERE id=? AND user_id=? AND data_json=?
      AND EXISTS(SELECT 1 FROM blockchain_payout_jobs
        WHERE withdrawal_id=? AND recipient=? AND amount_units=?
        AND status='reserved' AND txid IS NULL AND created_at=?)
    `).bind(approved,w.id,w.userId,row.data_json,w.id,w.address,units,timestamp)
  ]);
  if(result.length!==2 || result.some(x=>Number(x.meta?.changes)!==1))
    throw Error('PAYOUT_RESERVATION_RECONCILIATION_REQUIRED');
  return JSON.parse(approved);
}
