CREATE TABLE IF NOT EXISTS blockchain_scan_locks (
 network TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 expires_at INTEGER NOT NULL
 CHECK(expires_at > 0)
);
