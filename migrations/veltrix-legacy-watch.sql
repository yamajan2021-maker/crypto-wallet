CREATE TABLE IF NOT EXISTS blockchain_legacy_events (
 event_id TEXT PRIMARY KEY,
 tx_hash TEXT NOT NULL,
 event_index INTEGER NOT NULL,
 block_number INTEGER NOT NULL,
 block_hash TEXT NOT NULL,
 recipient TEXT NOT NULL,
 amount_raw TEXT NOT NULL,
 observed_at INTEGER NOT NULL
);
