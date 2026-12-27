CREATE TABLE IF NOT EXISTS blockchain_payout_jobs (
 withdrawal_id TEXT PRIMARY KEY,
 recipient TEXT NOT NULL,
 amount_units INTEGER NOT NULL
 CHECK(amount_units>0 AND amount_units<=9007199254740991),
 status TEXT NOT NULL DEFAULT 'reserved'
 CHECK(status IN(
  'reserved',
  'signed',
  'broadcast_unknown',
  'confirmed',
  'review'
 )),
 txid TEXT UNIQUE,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 CHECK(
  txid IS NULL OR
  (length(txid)=64 AND txid NOT GLOB '*[^0-9a-f]*')
 ),
 CHECK(
  status NOT IN('signed','broadcast_unknown','confirmed')
  OR txid IS NOT NULL
 )
);

CREATE TRIGGER IF NOT EXISTS veltrix_payout_immutable
BEFORE UPDATE ON blockchain_payout_jobs
WHEN
 NEW.withdrawal_id IS NOT OLD.withdrawal_id OR
 NEW.recipient IS NOT OLD.recipient OR
 NEW.amount_units IS NOT OLD.amount_units OR
 NEW.created_at IS NOT OLD.created_at OR
 (OLD.txid IS NOT NULL AND NEW.txid IS NOT OLD.txid)
BEGIN
 SELECT RAISE(ABORT,'PAYOUT_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS veltrix_payout_transition
BEFORE UPDATE ON blockchain_payout_jobs
WHEN NOT (
 (OLD.status='reserved' AND NEW.status IN('signed','review'))
 OR
 (OLD.status='signed' AND NEW.status IN('broadcast_unknown','review'))
 OR
 (OLD.status='broadcast_unknown' AND NEW.status IN('confirmed','review'))
)
BEGIN
 SELECT RAISE(ABORT,'INVALID_PAYOUT_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS veltrix_payout_no_delete
BEFORE DELETE ON blockchain_payout_jobs
BEGIN
 SELECT RAISE(ABORT,'PAYOUT_DELETE_FORBIDDEN');
END;
