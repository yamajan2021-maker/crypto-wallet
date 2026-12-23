CREATE TABLE IF NOT EXISTS receive_addresses (
  user_id TEXT NOT NULL,
  asset TEXT NOT NULL CHECK(asset='USDT'),
  network TEXT NOT NULL CHECK(network='TRC20'),
  address TEXT NOT NULL UNIQUE,
  derivation_index INTEGER NOT NULL UNIQUE
    CHECK(derivation_index BETWEEN 0 AND 2147483647),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,asset,network),
  FOREIGN KEY(user_id) REFERENCES users(id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS hd_wallet_state (
  network TEXT PRIMARY KEY,
  next_index INTEGER NOT NULL
    CHECK(next_index BETWEEN 0 AND 2147483648)
);

INSERT INTO hd_wallet_state (network,next_index)
VALUES ('TRC20',1)
ON CONFLICT(network) DO UPDATE SET
next_index=MAX(hd_wallet_state.next_index,excluded.next_index);
