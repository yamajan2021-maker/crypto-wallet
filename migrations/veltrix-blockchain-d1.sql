CREATE TABLE IF NOT EXISTS blockchain_deposits (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 asset TEXT NOT NULL CHECK(asset='USDT'),
 network TEXT NOT NULL CHECK(network='TRC20'),
 tx_hash TEXT NOT NULL,
 event_index INTEGER NOT NULL CHECK(event_index>=0),
 token_contract TEXT NOT NULL,
 from_address TEXT NOT NULL,
 to_address TEXT NOT NULL,
 amount_raw TEXT NOT NULL,
 decimals INTEGER NOT NULL CHECK(decimals=6),
 block_number INTEGER NOT NULL CHECK(block_number>0),
 block_hash TEXT NOT NULL,
 status TEXT NOT NULL CHECK(
  status IN ('confirmed','credited','review')
 ),
 detected_at INTEGER NOT NULL,
 confirmed_at INTEGER NOT NULL,
 credited_at INTEGER,
 UNIQUE(network,tx_hash,event_index),
 FOREIGN KEY(user_id) REFERENCES users(id)
 ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_chain_deposits_user
ON blockchain_deposits(user_id,detected_at);

CREATE INDEX IF NOT EXISTS idx_chain_deposits_block
ON blockchain_deposits(network,block_number);

CREATE INDEX IF NOT EXISTS idx_chain_deposits_status
ON blockchain_deposits(status,detected_at);

CREATE TABLE IF NOT EXISTS blockchain_scan_cursors (
 network TEXT PRIMARY KEY,
 last_block INTEGER NOT NULL CHECK(last_block>=0),
 last_block_hash TEXT,
 updated_at INTEGER NOT NULL
);
