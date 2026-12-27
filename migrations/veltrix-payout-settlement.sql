CREATE TRIGGER IF NOT EXISTS veltrix_payout_confirm_guard
BEFORE UPDATE OF status ON blockchain_payout_jobs
WHEN NEW.status='confirmed'
BEGIN
 SELECT CASE WHEN EXISTS(
  SELECT 1 FROM withdrawals w
  WHERE w.id=OLD.withdrawal_id
  AND json_extract(w.data_json,'$.status')='approved'
  AND json_extract(w.data_json,'$.network')='TRC20'
  AND json_extract(w.data_json,'$.address')=OLD.recipient
  AND json_extract(w.data_json,'$.amountUnits')=OLD.amount_units
  AND (json_extract(w.data_json,'$.txid') IS NULL OR json_extract(w.data_json,'$.txid')=NEW.txid)
  AND EXISTS(SELECT 1 FROM ledger l WHERE l.event_id='withdrawal-hold:'||w.id
      AND l.user_id=w.user_id AND json_extract(l.data_json,'$.type')='withdrawal_hold'
      AND json_extract(l.data_json,'$.amountUnits')=-OLD.amount_units)
  AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id='withdrawal-refund:'||w.id)
 ) THEN 1 ELSE RAISE(ABORT,'PAYOUT_SETTLEMENT_MISMATCH') END;
END;

CREATE TRIGGER IF NOT EXISTS veltrix_payout_confirm_withdrawal
AFTER UPDATE OF status ON blockchain_payout_jobs
WHEN NEW.status='confirmed'
BEGIN
 UPDATE withdrawals SET data_json=json_set(data_json,
  '$.status','completed',
  '$.txid',NEW.txid,
  '$.payoutVerified',json('true'),
  '$.completedAt',strftime('%Y-%m-%dT%H:%M:%fZ',NEW.updated_at/1000.0,'unixepoch')
 ) WHERE id=NEW.withdrawal_id;
END;
