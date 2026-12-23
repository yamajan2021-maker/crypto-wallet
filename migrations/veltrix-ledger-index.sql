CREATE INDEX IF NOT EXISTS idx_ledger_user_event
ON ledger(user_id,event_id);
