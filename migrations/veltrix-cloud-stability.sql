CREATE TABLE IF NOT EXISTS veltrix_stability_samples (
 scheduled_at INTEGER PRIMARY KEY,
 observed_at INTEGER NOT NULL,
 version_id TEXT,
 network_height INTEGER,
 scanner_height INTEGER,
 lag INTEGER,
 asset_status INTEGER,
 legacy_events INTEGER,
 result TEXT NOT NULL CHECK(result IN('PASS','FAIL')),
 reason TEXT
);
